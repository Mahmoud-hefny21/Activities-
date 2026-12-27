// Adding, editing, ordering, archiving and restoring clubs.
const persistence = require('../../database');
const { topOfHomePage } = require('../clubs/home-order');
const { Club, ClubAccount } = require('../../database/app-models');
const { Graduate } = require('../graduates/graduate-models');
const { refuseGraduates } = require('../graduates/graduate-check');
const { emailMatches } = require('../accounts/admin-session');
const { requireClubAuth } = require('../accounts/club-session');
const { syncPersonToClubs } = require('../accounts/profile-sync');
const { makeClub } = require('../clubs/club-records');
const { removeClubImage } = require('../platform/images');
const { requireLiveDatabase, toApiRecord } = require('../platform/live-database');
const { notifyClubOpening } = require('../platform/notifications');
const { isSameOriginRequest } = require('../platform/request');
const { site, writePrivateClubAccountsFile } = require('../platform/site-state');

async function createClub(req, res) {
  let nextId;
  const { validateNewClubEmails, assignNewClubRole } = require('../clubs/new-club-accounts');
  const validatedEmails = validateNewClubEmails(req.body, emailMatches);
  if (validatedEmails.error) return res.status(400).json({ message: validatedEmails.error });
  const { presidentEmail, supervisorEmail } = validatedEmails;

  if (!requireLiveDatabase(res)) return;
  let club;
  try {
    const normalizeClubName = value =>
      String(value || '')
        .normalize('NFKC')
        .trim()
        .replace(/\s+/g, ' ')
        .toLocaleLowerCase('en-US');
    const requestedName = normalizeClubName(req.body?.name);
    if (requestedName) {
      const existingClubs = await Club.find().select('id name archivedAt').lean();
      const duplicate = existingClubs.find(item => normalizeClubName(item.name) === requestedName);
      if (duplicate) {
        const archived = Boolean(duplicate.archivedAt);
        return res.status(409).json({
          code: 'CLUB_ALREADY_EXISTS',
          existingClubId: duplicate.id,
          archived,
          message: archived
            ? `A club named “${String(duplicate.name).trim()}” already exists in Archived clubs. Restore or edit it instead of creating a duplicate.`
            : `A club named “${String(duplicate.name).trim()}” already exists. Open it from Club management to edit it instead of creating a duplicate.`
        });
      }
    }
    const lastClub = await Club.findOne().sort({ id: -1 }).select('id').lean();
    nextId = (Number(lastClub?.id) || 0) + 1;
    club = await makeClub(req.body, null, nextId);
    if (!club) {
      return res.status(400).json({ message: 'Complete the required fields and upload a valid image.' });
    }
    if (club.status === 'open') Object.assign(club, { applicationCycleStartedAt: new Date(), sortOrder: await topOfHomePage(Club) });
    const savedAccounts = [];
    const session = await persistence.startSession();
    try {
      session.startTransaction();
      await refuseGraduates(Graduate, [presidentEmail], session);
      await Club.create([club], { session });
      if (presidentEmail)
        savedAccounts.push(await assignNewClubRole({ ClubAccount, session, email: presidentEmail, clubId: nextId, role: 'president' }));
      if (supervisorEmail)
        savedAccounts.push(await assignNewClubRole({ ClubAccount, session, email: supervisorEmail, clubId: nextId, role: 'supervisor' }));
      await session.commitTransaction();
    } catch (error) {
      await session.abortTransaction().catch(() => {});
      throw error;
    } finally {
      await session.endSession();
    }
    site.clubs.push(club);
    for (const account of savedAccounts) {
      const index = site.clubAccounts.findIndex(item => item.email === account.email);
      if (index >= 0) site.clubAccounts[index] = account;
      else site.clubAccounts.push(account);
    }
    try {
      writePrivateClubAccountsFile();
    } catch (error) {
      console.error('Club credential cache update failed:', error.name);
    }
    for (const account of savedAccounts) await syncPersonToClubs(account.email, { staff: account });
    await notifyClubOpening(null, club);
    res.status(201).json(club);
  } catch (error) {
    if (club) await removeClubImage(club);
    console.error('Database operation failed:', error.name);
    if (error.status === 409) return res.status(409).json({ message: error.message });
    if (error.code === 11000) {
      return res.status(409).json({ message: 'This email is already associated with an account.' });
    }
    res.status(503).json({ message: 'The data store is temporarily unavailable.' });
  }
}

function registerAdminClubs(app) {
  app.get('/api/admin/clubs/archived', async (req, res) => {
    try {
      if (!requireLiveDatabase(res)) return;
      res.setHeader('Cache-Control', 'no-store');
      const records = (
        await Club.find({ archivedAt: { $ne: null } })
          .sort({ archivedAt: -1, name: 1 })
          .lean()
      ).map(toApiRecord);
      res.json(records);
    } catch (error) {
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'Could not load archived clubs right now.' });
    }
  });

  app.post('/api/admin/clubs', createClub);

  // The Dean and Public Relations add clubs exactly like the administrator; everything else about clubs stays in /api/admin.
  app.post(
    '/api/committee/clubs',
    requireClubAuth,
    (req, res, next) => {
      if (!['dean', 'pr'].includes(req.clubAccount.role))
        return res.status(403).json({ message: 'Only the Dean of Student Life, Public Relations and the administrator can add clubs.' });
      if (!isSameOriginRequest(req)) return res.status(403).json({ message: 'Reload and try again.' });
      next();
    },
    createClub
  );

  app.put('/api/admin/clubs/order', async (req, res) => {
    const orderedIds = Array.isArray(req.body.ids) ? req.body.ids.map(Number) : [];
    const activeClubs = site.clubs.filter(club => !club.archivedAt);
    const currentIds = activeClubs.map(club => club.id);

    if (
      !Array.isArray(orderedIds) ||
      orderedIds.length !== currentIds.length ||
      new Set(orderedIds).size !== currentIds.length ||
      orderedIds.some(id => !currentIds.includes(id))
    ) {
      return res.status(400).json({ message: 'Provide every club ID exactly once.' });
    }

    const orderedClubs = orderedIds.map((id, index) => ({
      ...activeClubs.find(club => club.id === id),
      sortOrder: index + 1
    }));

    try {
      if (!requireLiveDatabase(res)) return;
      await Club.bulkWrite(
        orderedClubs.map(club => ({
          updateOne: {
            filter: { id: club.id },
            update: { $set: { sortOrder: club.sortOrder } }
          }
        }))
      );
      const orderedById = new Map(orderedClubs.map(club => [club.id, club]));
      site.clubs = site.clubs.map(club => orderedById.get(club.id) || club);
      res.json(orderedClubs);
    } catch (error) {
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'The data store is temporarily unavailable.' });
    }
  });

  app.patch('/api/admin/clubs/:id', async (req, res) => {
    const clubId = Number(req.params.id);
    const clubIndex = site.clubs.findIndex(item => item.id === clubId);

    if (clubIndex < 0) {
      return res.status(404).json({ message: 'Club not found.' });
    }

    let previousClub = site.clubs[clubIndex];
    let updatedClub;
    try {
      if (!requireLiveDatabase(res)) return;
      previousClub = await Club.findOne({ id: clubId }).lean();
      if (!previousClub) return res.status(404).json({ message: 'Club not found.' });
      updatedClub = await makeClub(req.body, previousClub, clubId);
      if (!updatedClub) {
        return res.status(400).json({ message: 'Complete the required fields and upload a valid image.' });
      }
      updatedClub.applicationCycleStartedAt =
        updatedClub.status === 'open' && previousClub.status !== 'open' ? new Date() : previousClub.applicationCycleStartedAt || null;
      if (updatedClub.status === 'open' && previousClub.status !== 'open') updatedClub.sortOrder = await topOfHomePage(Club);
      // This form does not edit these. Writing back what was read would lose a member added meanwhile.
      const { memberRoster, members, applicants, committeeAvailability, ...edited } = updatedClub;
      const savedClub = await Club.findOneAndUpdate({ id: clubId, status: previousClub.status }, { $set: edited }, { new: true });
      if (!savedClub) return res.status(409).json({ message: 'Club status changed. Refresh and try again.' });
      site.clubs[clubIndex] = updatedClub;
      if (previousClub.image !== updatedClub.image) await removeClubImage(previousClub);
      await notifyClubOpening(previousClub.status, updatedClub);
      res.json(updatedClub);
    } catch (error) {
      if (updatedClub && updatedClub.image !== previousClub.image) await removeClubImage(updatedClub);
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'The data store is temporarily unavailable.' });
    }
  });

  app.post('/api/admin/clubs/:id/archive', async (req, res) => {
    const clubId = Number(req.params.id);
    const clubIndex = site.clubs.findIndex(item => item.id === clubId);

    if (clubIndex < 0) {
      return res.status(404).json({ message: 'Club not found.' });
    }

    try {
      if (!requireLiveDatabase(res)) return;
      if (site.clubs[clubIndex].archivedAt) return res.status(409).json({ message: 'This club is already archived.' });
      const archivedAt = new Date();
      const updated = await Club.findOneAndUpdate({ id: clubId, archivedAt: null }, { $set: { archivedAt } }, { new: true }).lean();
      if (!updated) return res.status(404).json({ message: 'Club not found or already archived.' });
      site.clubs[clubIndex] = { ...site.clubs[clubIndex], archivedAt };
      res.json(toApiRecord(updated));
    } catch (error) {
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'The data store is temporarily unavailable.' });
    }
  });

  app.post('/api/admin/clubs/:id/restore', async (req, res) => {
    const clubId = Number(req.params.id);
    const clubIndex = site.clubs.findIndex(item => item.id === clubId);
    if (clubIndex < 0) return res.status(404).json({ message: 'Club not found.' });

    try {
      if (!requireLiveDatabase(res)) return;
      if (!site.clubs[clubIndex].archivedAt) return res.status(409).json({ message: 'This club is already active.' });
      const updated = await Club.findOneAndUpdate(
        { id: clubId, archivedAt: { $ne: null } },
        { $set: { archivedAt: null } },
        { new: true }
      ).lean();
      if (!updated) return res.status(404).json({ message: 'Archived club not found.' });
      site.clubs[clubIndex] = { ...site.clubs[clubIndex], archivedAt: null };
      res.json(toApiRecord(updated));
    } catch (error) {
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'The data store is temporarily unavailable.' });
    }
  });
}

module.exports = { registerAdminClubs };
