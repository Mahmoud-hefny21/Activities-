// Heads, committees and vice presidents, for the president.
const persistence = require('../../database');
const { cleanText } = require('../platform/helpers');
const { Club, Application, ClubAccount } = require('../../database/app-models');
const headPermissions = require('./head-permissions');
const committeeHeads = require('./committee-heads');
const memberBadges = require('./member-badges');
const clubCommittees = require('./club-committees');
const { requireClubAuth } = require('../accounts/club-session');
const { recordClosedStaffAccount } = require('../accounts/student-session');
const { requireClubPresident, requirePresidentOnly } = require('./club-access');
const {
  committeeAlready,
  refreshClubCommittees,
  clubCommitteeNames,
  getManagedCommittees,
  getCommitteeAvailability,
  refreshCachedClubAccounts
} = require('./club-committee-list');
const { buildClubMemberListing } = require('./club-member-list');
const { changeCommitteeHead, changeVicePresident } = require('./club-roles');
const { requireLiveDatabase, inTransaction } = require('../platform/live-database');
const { site } = require('../platform/site-state');

// The club's committees: the president and vice president see them all, add one, or take one away.
async function readClubCommittees(clubId) {
  await refreshClubCommittees(clubId);
  const [club, accepted, heads, badges] = await Promise.all([
    Club.findOne({ id: clubId }).select('id name memberRoster committeeAvailability applicationFields').lean(),
    Application.find({ clubId, status: 'accepted' }).select('id email studentName committee memberPosition unassignedFrom').lean(),
    committeeHeads.listHeads(ClubAccount, clubId),
    memberBadges.openBadges({ Club, Application, clubId, session: null })
  ]);
  if (!club) throw Object.assign(new Error('Club not found.'), { status: 404 });
  return {
    known: clubCommitteeNames(clubId, club.memberRoster || [], accepted, club),
    offered: getManagedCommittees(clubId),
    availability: getCommitteeAvailability(clubId) || [],
    members: buildClubMemberListing(club, accepted).members,
    heads: heads.map(head => ({ ...head, title: memberBadges.headTitle(badges.get(head.email)) }))
  };
}

const committeeRoute = (failure, work) => async (req, res) => {
  if (!requireLiveDatabase(res)) return;
  const clubId = Number(req.clubAccount.clubId);
  try {
    await work(req, res, clubId, await readClubCommittees(clubId));
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    console.error('Club committees failed:', error.name);
    res
      .status(error.code === 'VERSION_CONFLICT' ? 409 : 503)
      .json({ message: error.code === 'VERSION_CONFLICT' ? 'The club changed at the same time. Try again.' : failure });
  }
};

function registerClubRoles(app) {
  app.get('/api/club/heads', requireClubAuth, requireClubPresident, async (req, res) => {
    if (!site.dbReady) return res.status(503).json({ message: 'Committee head records are temporarily unavailable. Please try again.' });
    try {
      const clubId = Number(req.clubAccount.clubId);
      const [heads, badges] = await Promise.all([
        committeeHeads.listHeads(ClubAccount, clubId),
        memberBadges.openBadges({ Club, Application, clubId, session: null })
      ]);
      res.json(
        heads.map(({ email, committee, permissions = [] }) => ({
          email,
          committee,
          permissions,
          already: committeeAlready(committee),
          title: memberBadges.headTitle(badges.get(email))
        }))
      );
    } catch (error) {
      console.error('Committee head lookup failed:', error.name);
      res.status(503).json({ message: 'Could not load this club’s committee heads.' });
    }
  });

  app.post('/api/club/heads', requireClubAuth, requireClubPresident, (req, res) =>
    changeCommitteeHead(req, res, { clubId: req.clubAccount.clubId, mode: 'add' })
  );

  app.patch('/api/club/heads/:email', requireClubAuth, requireClubPresident, (req, res) =>
    changeCommitteeHead(req, res, { clubId: req.clubAccount.clubId, mode: 'update' })
  );

  app.delete('/api/club/heads/:email', requireClubAuth, requireClubPresident, (req, res) =>
    changeCommitteeHead(req, res, { clubId: req.clubAccount.clubId, mode: 'remove' })
  );

  app.get(
    '/api/club/committees',
    requireClubAuth,
    requireClubPresident,
    committeeRoute('Could not load the committees.', async (req, res, clubId, now) => {
      res.setHeader('Cache-Control', 'no-store');
      res.json(clubCommittees.committeeOverview(now));
    })
  );

  app.post(
    '/api/club/committees',
    requireClubAuth,
    requireClubPresident,
    committeeRoute('Could not add this committee.', async (req, res, clubId, { known, offered }) => {
      const saved = await inTransaction(session =>
        clubCommittees.createCommittee({ Club, session, clubId, committee: cleanText(req.body?.committee, 100), known, offered })
      );
      Object.assign(site.clubs.find(item => item.id === clubId) || {}, { committeeAvailability: saved.committeeAvailability });
      res.status(201).json({ committee: saved.committee });
    })
  );

  app.delete(
    '/api/club/committees/:committee',
    requireClubAuth,
    requireClubPresident,
    committeeRoute('Could not remove this committee.', async (req, res, clubId, { known }) => {
      const removed = await inTransaction(session =>
        clubCommittees.removeCommittee({
          Club,
          ClubAccount,
          Application,
          session,
          clubId,
          committee: cleanText(req.params.committee, 100),
          known,
          onHeadRemoved: recordClosedStaffAccount
        })
      );
      Object.assign(site.clubs.find(item => item.id === clubId) || {}, removed.club);
      for (const change of removed.applications) {
        const cached = site.applications.find(item => item.id === change.id);
        if (cached)
          Object.assign(cached, {
            committee: change.committee,
            unassignedFrom: change.unassignedFrom,
            memberPosition: change.memberPosition
          });
      }
      await refreshCachedClubAccounts(removed.heads);
      res.json({ committee: removed.committee, moved: removed.moved, heads: removed.heads.length });
    })
  );

  // The extra permissions of one head in this club. The list replaces the earlier one, so an empty list takes them all away.
  app.put('/api/club/heads/:email/permissions', requireClubAuth, requireClubPresident, async (req, res) => {
    const { value: permissions, error: invalid } = headPermissions.validatePermissions(req.body?.permissions);
    if (invalid) return res.status(400).json({ message: invalid });
    if (!requireLiveDatabase(res)) return;
    const email = String(req.params.email || '')
      .trim()
      .toLowerCase();
    try {
      const session = await persistence.startSession();
      try {
        session.startTransaction();
        await session.pending;
        await committeeHeads.setHeadPermissions({ ClubAccount, session, email, clubId: Number(req.clubAccount.clubId), permissions });
        await session.commitTransaction();
      } catch (error) {
        await session.abortTransaction().catch(() => {});
        throw error;
      } finally {
        await session.endSession();
      }
    } catch (error) {
      if (error.status) return res.status(error.status).json({ message: error.message });
      console.error('Head permissions change failed:', error.name);
      return res.status(503).json({ message: 'Could not save these permissions.' });
    }
    await refreshCachedClubAccounts([email]);
    res.json({ email, permissions });
  });

  app.get('/api/club/vice-presidents', requireClubAuth, requirePresidentOnly, async (req, res) => {
    if (!requireLiveDatabase(res)) return;
    try {
      res.json(await committeeHeads.listLeaders(ClubAccount, Number(req.clubAccount.clubId), 'vice_president'));
    } catch (error) {
      console.error('Vice president lookup failed:', error.name);
      res.status(503).json({ message: 'Could not load this club’s vice presidents.' });
    }
  });

  app.post('/api/club/vice-presidents', requireClubAuth, requirePresidentOnly, (req, res) => changeVicePresident(req, res, 'add'));

  app.delete('/api/club/vice-presidents/:email', requireClubAuth, requirePresidentOnly, (req, res) =>
    changeVicePresident(req, res, 'remove')
  );
}

module.exports = { registerClubRoles };
