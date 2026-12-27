// Reading and changing which committees accept applications.
const { requireClubAuth } = require('../accounts/club-session');
const { requireClubPresident } = require('./club-access');
const {
  getManagedCommittees,
  withFreshCommittees,
  getCommitteeAvailability,
  updateCommitteeAvailability
} = require('./club-committee-list');
const { site } = require('../platform/site-state');

function registerCommitteeAvailability(app) {
  app.get('/api/clubs/:id/committees', (req, res) => {
    const clubId = Number(req.params.id);
    if (!site.clubs.some(club => club.id === clubId)) return res.status(404).json({ message: 'Club not found.' });
    res.json(getManagedCommittees(clubId));
  });

  app.get('/api/clubs/:id/application-committees', withFreshCommittees, (req, res) => {
    const clubId = Number(req.params.id);
    const availability = getCommitteeAvailability(clubId);
    if (!availability) return res.status(404).json({ message: 'Club not found.' });
    res.setHeader('Cache-Control', 'no-store');
    res.json(
      availability.map(item => ({
        ...item,
        selectable: item.status === 'open',
        label:
          item.status === 'full' ? `${item.committee} (Full)` : item.status === 'closed' ? `${item.committee} (Closed)` : item.committee
      }))
    );
  });

  app.get('/api/club/committee-availability', requireClubAuth, requireClubPresident, withFreshCommittees, (req, res) => {
    const availability = getCommitteeAvailability(req.clubAccount.clubId);
    if (!availability) return res.status(404).json({ message: 'Club not found.' });
    res.setHeader('Cache-Control', 'no-store');
    res.json(availability);
  });

  app.put('/api/club/committee-availability', requireClubAuth, requireClubPresident, withFreshCommittees, async (req, res) => {
    await updateCommitteeAvailability(req.clubAccount.clubId, req.body.committees, res);
  });
}

module.exports = { registerCommitteeAvailability };
