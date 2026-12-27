// The words at the top of the home page, and the sign-in settings.
const { cleanText } = require('../platform/helpers');
const { SiteSetting } = require('../../database/app-models');
const { getConfiguredAdminEmail } = require('../accounts/admin-session');
const { requireLiveDatabase } = require('../platform/live-database');
const { site } = require('../platform/site-state');

function registerSiteSettings(app) {
  app.get('/api/site/homepage', (req, res) => {
    res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    res.json({
      title: site.homepageSettings.title,
      subtitle: site.homepageSettings.subtitle
    });
  });

  app.get('/api/admin/login-settings', (req, res) => {
    res.json({
      email: getConfiguredAdminEmail() || '',
      environmentManaged: Boolean(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD)
    });
  });

  app.get('/api/admin/homepage', async (req, res) => {
    try {
      if (!requireLiveDatabase(res)) return;
      const settings = await SiteSetting.findOne({ key: 'homepage' }).lean();
      res.json(
        settings
          ? { title: settings.title, subtitle: settings.subtitle }
          : { title: 'University Clubs', subtitle: 'Explore all clubs and apply to the ones that match your interests.' }
      );
    } catch (error) {
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'The data store is temporarily unavailable.' });
    }
  });

  app.put('/api/admin/homepage', async (req, res) => {
    const title = cleanText(req.body.title, 100);
    const subtitle = cleanText(req.body.subtitle, 240);

    if (!title || !subtitle) {
      return res.status(400).json({ message: 'A home page title and subtitle are required.' });
    }

    try {
      if (!requireLiveDatabase(res)) return;
      const savedSettings = await SiteSetting.findOneAndUpdate(
        { key: 'homepage' },
        { $set: { title, subtitle } },
        { upsert: true, new: true, runValidators: true }
      );
      if (!savedSettings) throw new Error('Home page settings were not saved. Try again.');
      site.homepageSettings = { title: savedSettings.title, subtitle: savedSettings.subtitle };
      res.json({ ...site.homepageSettings, saved: true });
    } catch (error) {
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'The data store is temporarily unavailable.' });
    }
  });
}

module.exports = { registerSiteSettings };
