// Committees, members and heads of every club, for the administrator.
const { ClubAccount } = require('../../database/app-models');
const committeeHeads = require('../clubs/committee-heads');
const { withFreshCommittees, getCommitteeAvailability, updateCommitteeAvailability } = require('../clubs/club-committee-list');
const { sendAllClubMembersWorkbook, getClubMemberDirectory } = require('../clubs/club-member-list');
const { changeCommitteeHead } = require('../clubs/club-roles');
const { site } = require('../platform/site-state');

function registerAdminClubPeople(app) {
  app.get('/api/admin/clubs/:id/committee-availability', withFreshCommittees, (req, res) => {
    const clubId = Number(req.params.id);
    const availability = getCommitteeAvailability(clubId);
    if (!availability) return res.status(404).json({ message: 'Club not found.' });
    res.setHeader('Cache-Control', 'no-store');
    res.json(availability);
  });

  app.put('/api/admin/clubs/:id/committee-availability', withFreshCommittees, async (req, res) => {
    const clubId = Number(req.params.id);
    if (!site.clubs.some((club) => club.id === clubId)) return res.status(404).json({ message: 'Club not found.' });
    await updateCommitteeAvailability(clubId, req.body.committees, res);
  });

  // Protected by app.use('/api/admin', requireAdmin) registered above.
  app.get('/api/admin/club-members.xlsx', sendAllClubMembersWorkbook);

  app.get('/api/admin/club-members', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      res.json(await getClubMemberDirectory());
    } catch (error) {
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'Could not load club member rosters right now.' });
    }
  });

  app.get('/api/admin/club-heads', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const heads = site.dbReady ? await committeeHeads.listHeads(ClubAccount) : committeeHeads.headsOf(site.clubAccounts);
      res.json(heads.map((head) => ({ ...head, clubName: site.clubs.find((club) => club.id === head.clubId)?.name || `Club ${head.clubId}` })));
    } catch (error) {
      console.error('Committee head lookup failed:', error.name);
      res.status(503).json({ message: 'Could not load committee heads.' });
    }
  });

  app.post('/api/admin/club-heads', async (req, res) => {
    const club = site.clubs.find((item) => item.id === Number(req.body.clubId));
    if (!club) return res.status(404).json({ message: 'Club not found.' });
    await changeCommitteeHead(req, res, { clubId: club.id, mode: 'add', clubName: club.name });
  });

  app.patch('/api/admin/club-heads/:email', async (req, res) => {
    const clubId = Number(req.body.clubId);
    if (!site.clubs.some((club) => club.id === clubId)) return res.status(404).json({ message: 'Club not found.' });
    await changeCommitteeHead(req, res, { clubId, mode: 'update' });
  });

  app.delete('/api/admin/club-heads/:email', async (req, res) => {
    const clubId = Number(req.query.clubId);
    if (!site.clubs.some((club) => club.id === clubId)) return res.status(404).json({ message: 'Club not found.' });
    await changeCommitteeHead(req, res, { clubId, mode: 'remove' });
  });
}

module.exports = { registerAdminClubPeople };
