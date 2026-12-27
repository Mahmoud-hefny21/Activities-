// The club dashboard's first data, and opening or closing the club.
const { topOfHomePage } = require('./home-order');
const { Club, Application } = require('../../database/app-models');
const headPermissions = require('./head-permissions');
const { requireClubAuth } = require('../accounts/club-session');
const { isClubOwner } = require('./club-access');
const { requireLiveDatabase } = require('../platform/live-database');
const { notifyClubOpening } = require('../platform/notifications');
const { site } = require('../platform/site-state');

function registerClubStatus(app) {
  app.get('/api/club/dashboard', requireClubAuth, (req, res) => {
    const club = site.clubs.find(item => item.id === req.clubAccount.clubId);
    if (!club) return res.status(404).json({ message: 'Club not found.' });
    res.json({
      id: club.id,
      name: club.name,
      committee: req.clubAccount.committee || club.committee,
      role: req.clubAccount.role,
      image: club.image,
      status: club.status
    });
  });

  // Public event registration — saved to the database, one registration per email per event.
  app.patch('/api/club/status', requireClubAuth, async (req, res) => {
    if (!isClubOwner(req.clubAccount) && !headPermissions.headCan(req.clubAccount, 'recruitment')) {
      return res.status(403).json({ message: 'Only the club president or vice president can change club status.' });
    }
    const clubId = Number(req.clubAccount.clubId);
    const status = typeof req.body.status === 'string' ? req.body.status : '';
    if (!Number.isSafeInteger(clubId) || clubId < 1 || !['open', 'opening-soon', 'full', 'closed'].includes(status)) {
      return res.status(400).json({ message: 'Choose Open, Opening soon, Full, or Closed.' });
    }
    try {
      if (!requireLiveDatabase(res)) return;
      const currentClub = await Club.findOne({ id: clubId, archivedAt: null }).select('id name status applicationCycleStartedAt').lean();
      if (!currentClub) return res.status(404).json({ message: 'Your club could not be found.' });
      const statusUpdate = { status };
      if (status === 'open' && currentClub.status !== 'open') {
        statusUpdate.applicationCycleStartedAt = new Date();
        statusUpdate.sortOrder = await topOfHomePage(Club);
      }
      const saved = await Club.findOneAndUpdate(
        { id: clubId, archivedAt: null, status: currentClub.status },
        { $set: statusUpdate },
        { new: true, runValidators: true }
      )
        .select('id name status applicationCycleStartedAt')
        .lean();
      if (!saved) return res.status(409).json({ message: 'The club status changed. Refresh and try again.' });
      const applicationQuery = { clubId };
      if (saved.applicationCycleStartedAt) applicationQuery.createdAt = { $gte: saved.applicationCycleStartedAt };
      const applicantCount = await Application.countDocuments(applicationQuery);
      const clubIndex = site.clubs.findIndex(item => Number(item.id) === clubId);
      if (clubIndex >= 0)
        site.clubs[clubIndex] = {
          ...site.clubs[clubIndex],
          status: saved.status,
          ...(statusUpdate.sortOrder ? { sortOrder: statusUpdate.sortOrder } : {}),
          applicationCycleStartedAt: saved.applicationCycleStartedAt
        };
      res.setHeader('Cache-Control', 'no-store');
      await notifyClubOpening(currentClub.status, saved);
      res.json({ savedToDatabase: true, clubId, status: saved.status, applicants: applicantCount });
    } catch (error) {
      console.error('Club president status update failed:', error.name);
      res.status(503).json({ message: 'Could not save your club status. Please try again.' });
    }
  });
}

module.exports = { registerClubStatus };
