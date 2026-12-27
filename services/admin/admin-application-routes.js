// Applications in Admin.
const { Application } = require('../../database/app-models');
const { Graduate } = require('../graduates/graduate-models');
const { refuseGraduates } = require('../graduates/graduate-check');
const { removeApplicantPhoto } = require('../platform/images');
const { requireLiveDatabase, toApiRecord } = require('../platform/live-database');
const { dispatchAcceptedApplicationPush } = require('../platform/notifications');
const { site } = require('../platform/site-state');

function registerAdminApplications(app) {
  app.get('/api/admin/applications', async (req, res) => {
    try {
      if (!requireLiveDatabase(res)) return;
      const records = (await Application.find().sort({ id: -1 }).lean())
        .map(toApiRecord);
      res.setHeader('Cache-Control', 'no-store');
      res.json(records);
    } catch (error) {
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'The data store is temporarily unavailable.' });
    }
  });

  app.patch('/api/admin/applications/:id/status', async (req, res) => {
    const appId = Number(req.params.id);
    const { status, notes, rating } = req.body;
    const updates = {};
    if (['pending', 'accepted', 'rejected'].includes(status)) updates.status = status;
    if (notes !== undefined) updates.notes = String(notes).slice(0, 2000);
    if (rating !== undefined) updates.rating = Math.max(0, Math.min(5, Number(rating) || 0));
    if (notes !== undefined || rating !== undefined || status === 'accepted' || status === 'rejected') {
      updates.interviewed = true;
    }
    if (!Object.keys(updates).length) return res.status(400).json({ message: 'Provide a valid application update.' });

    try {
      if (!requireLiveDatabase(res)) return;
      const previousApplication = await Application.findOne({ id: appId }).select('status email').lean();
      if (!previousApplication) return res.status(404).json({ message: 'Application not found.' });
      if (['pending', 'accepted'].includes(status) && previousApplication.status !== status) await refuseGraduates(Graduate, [previousApplication.email]);
      const updated = await Application.findOneAndUpdate({ id: appId }, { $set: updates }, { new: true }).lean();
      if (!updated) return res.status(404).json({ message: 'Application not found.' });
      const cached = site.applications.find((item) => item.id === appId);
      if (cached) Object.assign(cached, updates);
      if (status === 'accepted' && previousApplication.status !== 'accepted') {
        await dispatchAcceptedApplicationPush(updated);
      }
      return res.json(toApiRecord(updated));
    } catch (error) {
      if (error.status) return res.status(error.status).json({ message: error.message });
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'The data store is temporarily unavailable.' });
    }
  });

  app.delete('/api/admin/applications/:id', async (req, res) => {
    const appId = Number(req.params.id);
    const applicationIndex = site.applications.findIndex((item) => item.id === appId);
    if (applicationIndex < 0) return res.status(404).json({ message: 'Application not found.' });
    try {
      if (!requireLiveDatabase(res)) return;
      const result = await Application.deleteOne({ id: appId });
      if (!result.deletedCount) return res.status(404).json({ message: 'Application not found.' });
      await removeApplicantPhoto(site.applications[applicationIndex].photoPublicId);
      site.applications.splice(applicationIndex, 1);
      res.status(204).end();
    } catch (error) {
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'The data store is temporarily unavailable.' });
    }
  });
}

module.exports = { registerAdminApplications };
