// The public lists: clubs, the MIU hub, university posts, and counting views.
const { publicClubProjection } = require('../clubs/public-club-media');
const httpSecurity = require('../security/http-security');
const persistence = require('../../database');
const crypto = require('crypto');
const { cairoDay, cleanText } = require('./helpers');
const { Club, Application, SiteSetting, UniversityContent, ClubAccount, StudentInterest } = require('../../database/app-models');
const collaboration = require('../content/collaboration');
const { getStudentAccountFromRequest } = require('../accounts/student-session');
const { toPublicClubRecord } = require('../clubs/club-records');
const {
  ensureReady,
  requireLiveDatabase,
  databaseErrorReason,
  isTransientDatabaseConnectivityError,
  recoverSqlConnection
} = require('./live-database');
const { site, sessionSecret } = require('./site-state');

function sendRevalidatedPublicJson(req, res, payload) {
  const body = JSON.stringify(payload);
  const etag = `"${crypto.createHash('sha256').update(body).digest('base64url')}"`;
  // Public lists are the same for everyone: Vercel's edge serves them for 20s and refreshes in the background,
  // so visitors do not wait on the database. Browsers still revalidate with the ETag.
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=20, stale-while-revalidate=300');
  res.setHeader('ETag', etag);
  if (req.get('If-None-Match') === etag) return res.status(304).end();
  res.type('application/json').send(body);
}

// Public lists are identical for every visitor. Concurrent readers share one database read, and the
// result is reused for 10s or until this instance records a successful write. Never use for private data.
function sharedPublicRead(key, load) {
  const cache = (globalThis.miuPublicReadCache ||= new Map());
  let entry = cache.get(key);
  if (!entry || entry.expires < Date.now() || entry.version !== globalThis.miuDataVersion) {
    entry = { expires: Date.now() + 10000, version: globalThis.miuDataVersion, records: load() };
    cache.set(key, entry);
    entry.records.catch(() => {
      if (cache.get(key) === entry) cache.delete(key);
    });
  }
  return entry.records;
}
const viewCounts = require('../content/view-counts').createViewCounts({ SiteSetting });

async function readPublicClubList() {
  const [clubsFromDatabase, acceptedMemberGroups, staffAccounts] = await Promise.all([
    Club.aggregate([{ $match: { archivedAt: null } }, { $sort: { sortOrder: 1, id: 1 } }, { $project: publicClubProjection() }]),
    Application.aggregate([
      { $match: { status: 'accepted' } },
      { $project: { clubId: 1, email: { $toLower: { $trim: { input: { $ifNull: ['$email', ''] } } } } } },
      {
        $group: {
          _id: '$clubId',
          emails: { $addToSet: '$email' },
          blankEmailCount: { $sum: { $cond: [{ $eq: ['$email', ''] }, 1, 0] } }
        }
      }
    ]),
    ClubAccount.find({}).select('email role clubId committee assignedClubIds roleAssignments').lean()
  ]);
  const applicationWindows = clubsFromDatabase.map(club => ({
    clubId: club.id,
    ...(club.applicationCycleStartedAt ? { createdAt: { $gte: club.applicationCycleStartedAt } } : {})
  }));
  const { StudentFeedback: feedbackModel } = require('../content/student-feedback');
  const [applicationTotals, ratings] = await Promise.all([
    applicationWindows.length
      ? Application.aggregate([{ $match: { $or: applicationWindows } }, { $group: { _id: '$clubId', count: { $sum: 1 } } }])
      : Promise.resolve([]),
    feedbackModel.aggregate([
      { $match: { kind: 'club' } },
      { $group: { _id: '$targetKey', average: { $avg: '$value' }, count: { $sum: 1 } } }
    ])
  ]);
  const acceptedMembersByClub = new Map(acceptedMemberGroups.map(group => [Number(group._id), group]));
  const { leadersByClub, countMembers } = require('../clubs/club-member-count');
  const leaders = leadersByClub(staffAccounts);
  const membersByClub = new Map(
    clubsFromDatabase.map(club => {
      const accepted = acceptedMembersByClub.get(Number(club.id));
      return [
        club.id,
        countMembers({
          roster: Array.isArray(club.memberRoster) ? club.memberRoster : [],
          acceptedEmails: accepted?.emails,
          blankEmailCount: Number(accepted?.blankEmailCount) || 0,
          leaders: leaders.get(Number(club.id))
        })
      ];
    })
  );
  const applicantsByClub = new Map(applicationTotals.map(club => [Number(club._id), club.count]));
  const ratingByClub = new Map(ratings.map(row => [row._id, row]));
  const { feedEntryKey } = require('../content/feed-entry');
  const withFeedKeys = record => {
    // Each post/event carries the key the Feed page uses for ?entry= links.
    for (const collection of ['posts', 'events']) {
      if (Array.isArray(record[collection]))
        record[collection] = record[collection].map(item => ({ ...item, feedKey: feedEntryKey(record.id, collection, item) }));
    }
    return record;
  };
  const records = clubsFromDatabase.map(club => ({
    ...withFeedKeys(toPublicClubRecord(club)),
    members: membersByClub.get(club.id) ?? (Number(club.members) || 0),
    applicants: applicantsByClub.get(club.id) || 0,
    ratingAverage: ratingByClub.get(String(club._id))?.average || 0,
    ratingCount: ratingByClub.get(String(club._id))?.count || 0
  }));
  // Items other clubs published together with a club are listed on its page too (the same item, owned by its publisher).
  const byId = new Map(records.map(record => [record.id, record]));
  const own = new Map(records.map(record => [record.id, collaboration.collaborationsFor(record, records)]));
  for (const record of records) {
    record.collaborations = own.get(record.id);
    for (const collection of ['events', 'posts']) {
      record[collection] = collaboration.decorateItems(record[collection], byId);
      record.collaborations[collection] = collaboration.decorateItems(record.collaborations[collection], byId);
    }
  }
  return records;
}

// Track a club view (called when a user opens a club's detail view).
// Views count once per visitor per club or event every 30 minutes (services/content/view-dedupe.js).
const isFirstView = require('../content/view-dedupe').createViewDeduper({ secret: sessionSecret });
const firstViewOf = (req, target) => isFirstView(target, httpSecurity.trustedClientIp(req), req.get('user-agent'));

function registerPublicReads(app) {
  app.get('/api/clubs', async (req, res) => {
    try {
      if (!site.dbReady) await ensureReady();
      if (!requireLiveDatabase(res)) return;
      sendRevalidatedPublicJson(req, res, await sharedPublicRead('clubs:links', readPublicClubList));
    } catch (error) {
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'The data store is temporarily unavailable.' });
    }
  });

  // MIU Hub: all official MIU and faculty events and announcements, for every visitor.
  // Upcoming events first (soonest first), then everything else newest first.
  app.get('/api/miu-hub', async (req, res) => {
    if (req.query.type !== undefined && !['', 'event', 'announcement'].includes(req.query.type))
      return res.status(400).json({ message: 'type must be event or announcement.' });
    if (req.query.page !== undefined && !/^[1-9]\d{0,4}$/.test(String(req.query.page)))
      return res.status(400).json({ message: 'page must be a positive whole number.' });
    try {
      if (!site.dbReady || persistence.connection.readyState !== 1) await ensureReady();
      if (!site.dbReady || persistence.connection.readyState !== 1)
        return res.status(503).json({ message: 'MIU Hub is temporarily unavailable.' });
      const { queryFields: fields, toPublicUniversityContent } = require('../content/university-content');
      const type = ['event', 'announcement'].includes(req.query.type) ? req.query.type : '';
      // Every word must appear in any searchable field (partial, case- and Arabic-variant-insensitive).
      const { searchTerms, matchesSearch } = require('../../public/assets/js/search-text');
      const terms = searchTerms(typeof req.query.q === 'string' ? req.query.q.slice(0, 200) : '');
      const kindLabel = item =>
        item.type === 'event' ? 'event' : { poll: 'poll', evaluation: 'evaluation' }[item.interaction] || 'announcement';
      const records = (
        await UniversityContent.find({ ...(type ? { type } : {}), publishAt: null })
          .select(fields)
          .lean()
      )
        .map(toPublicUniversityContent)
        .filter(
          item =>
            !terms.length ||
            matchesSearch(
              terms,
              item.title,
              item.description,
              item.location,
              item.organization?.name,
              item.question,
              item.date,
              kindLabel(item)
            )
        );
      const today = cairoDay();
      // Same rule as the homepage: a real date from today up to one year ahead. Undated items and
      // far-future placeholder dates (e.g. 2099) are listed but never promoted as upcoming.
      const horizonDate = new Date(`${today}T12:00:00Z`);
      horizonDate.setUTCDate(horizonDate.getUTCDate() + 366);
      const horizon = horizonDate.toISOString().slice(0, 10);
      const upcoming = item =>
        item.type === 'event' && /^\d{4}-\d{2}-\d{2}$/.test(item.date || '') && item.date >= today && item.date <= horizon;
      const stamp = item => new Date(item.publishedAt || item.createdAt || 0).getTime();
      records.sort(
        (a, b) =>
          upcoming(b) - upcoming(a) ||
          (upcoming(a) ? a.date.localeCompare(b.date) || String(a.time).localeCompare(String(b.time)) : stamp(b) - stamp(a))
      );
      const pageSize = 12,
        total = records.length,
        totalPages = Math.max(1, Math.ceil(total / pageSize));
      const page = Math.min(totalPages, Math.max(1, Number.parseInt(req.query.page, 10) || 1));
      sendRevalidatedPublicJson(req, res, {
        items: records.slice((page - 1) * pageSize, page * pageSize).map(item => ({ ...item, upcoming: upcoming(item) })),
        pagination: { page, pageSize, totalItems: total, totalPages }
      });
    } catch (error) {
      console.error('MIU Hub read failed:', error.name);
      res.status(503).json({ message: 'MIU Hub is temporarily unavailable.' });
    }
  });

  app.get('/api/university-content', async (req, res) => {
    try {
      if (!site.dbReady || persistence.connection.readyState !== 1) await ensureReady();
      if (!site.dbReady || persistence.connection.readyState !== 1)
        return res.status(503).json({ message: 'University updates are temporarily unavailable.' });
      const { queryFields, toPublicUniversityContent } = require('../content/university-content');
      const load = async () =>
        (await UniversityContent.find({ publishAt: null }).select(queryFields).sort({ createdAt: -1, id: -1 }).lean()).map(
          toPublicUniversityContent
        );
      // A ?fresh= request follows a change notification, so it always reads the database.
      sendRevalidatedPublicJson(req, res, await (req.query.fresh ? load() : sharedPublicRead('university-content', load)));
    } catch (error) {
      console.error('University content read failed:', databaseErrorReason(error));
      if (isTransientDatabaseConnectivityError(error)) void recoverSqlConnection();
      res.status(503).json({ message: 'University updates are temporarily unavailable.' });
    }
  });

  app.post('/api/clubs/:id/view', async (req, res) => {
    const clubId = Number(req.params.id);
    const club = site.clubs.find(item => Number(item.id) === clubId);
    if (!club) return res.status(404).json({ message: 'Club not found.' });
    if (!requireLiveDatabase(res)) return;
    try {
      if (!firstViewOf(req, `club:${clubId}`))
        return res.json({ clubId, views: (await viewCounts.read())('clubs', clubId), counted: false });
      res.json({ clubId, views: await viewCounts.add('clubs', clubId) });
    } catch (error) {
      console.error('Could not count a club view:', error.name);
      res.status(503).json({ message: 'Could not record this club view.' });
    }
  });

  // Count an event detail open as an interest signal (not a unique visitor count).
  app.post('/api/events/:clubId/:eventIndex/view', async (req, res) => {
    const clubId = Number(req.params.clubId);
    const eventIndex = Number(req.params.eventIndex);
    if (!Number.isInteger(clubId) || !Number.isInteger(eventIndex) || clubId < 1 || eventIndex < 0) {
      return res.status(400).json({ message: 'This event could not be found.' });
    }
    try {
      if (!requireLiveDatabase(res)) return;
      const club = await Club.findOne({ id: clubId, archivedAt: null }).select('events').lean();
      if (!club?.events?.[eventIndex]) return res.status(404).json({ message: 'This event could not be found.' });
      const eventRequestId = Number(club.events[eventIndex]?.requestId);
      const key = eventRequestId > 0 ? `${clubId}:request:${eventRequestId}` : `${clubId}:${eventIndex}`;
      res.setHeader('Cache-Control', 'no-store');
      // A repeat view within the window changes neither the counter nor the student's interest score.
      if (!firstViewOf(req, `event:${key}`)) return res.json({ views: (await viewCounts.read())('events', key), counted: false });
      const views = await viewCounts.add('events', key);
      const student = await getStudentAccountFromRequest(req, res);
      if (student) {
        const interestKey = { studentEmail: student.email, clubId, eventIndex };
        try {
          await StudentInterest.updateOne(
            interestKey,
            {
              $setOnInsert: interestKey,
              $set: { eventTitle: cleanText(club.events[eventIndex].title, 140), lastViewedAt: new Date() },
              $inc: { detailViews: 1 }
            },
            { upsert: true }
          );
        } catch (error) {
          if (error.code !== 11000) throw error;
          await StudentInterest.updateOne(interestKey, {
            $set: { eventTitle: cleanText(club.events[eventIndex].title, 140), lastViewedAt: new Date() },
            $inc: { detailViews: 1 }
          });
        }
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({ views });
    } catch (error) {
      console.error('Could not track event view:', error.name);
      res.status(503).json({ message: 'Could not record this event view.' });
    }
  });
}

module.exports = { viewCounts, registerPublicReads };
