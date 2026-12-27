// What the browser needs to receive pushes.
const crypto = require('crypto');
const { clubExternalId } = require('../workflow/content-request-notifications');
const { isAdminSessionValid } = require('../accounts/admin-guards');
const { getConfiguredAdminEmail } = require('../accounts/admin-session');
const { getClubAccountFromRequest } = require('../accounts/club-session');
const { getStudentAccountFromRequest } = require('../accounts/student-session');

function registerNotificationRoutes(app) {
  app.get('/api/notifications/config', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const appId = String(process.env.ONESIGNAL_APP_ID || '').trim();
    const validAppId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(appId);
    const origin = URL.parse(String(process.env.ONESIGNAL_SITE_URL || '').trim())?.origin;
    res.json(validAppId && /^https?:\/\//.test(origin || '') ? { enabled: true, appId, origin } : { enabled: false });
  });

  app.get('/api/notifications/identity', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (await isAdminSessionValid(req, res)) {
        const staff = await getClubAccountFromRequest(req, res);
        if (staff?.role === 'software_development') return res.json({ externalId: clubExternalId(staff) });
        const email = getConfiguredAdminEmail();
        if (!email) return res.status(503).json({ message: 'Admin notification identity is temporarily unavailable.' });
        return res.json({ externalId: `admin-account:${crypto.createHash('sha256').update(email.toLowerCase()).digest('hex')}` });
      }
      const club = await getClubAccountFromRequest(req, res);
      if (club?._id) return res.json({ externalId: clubExternalId(club) });
      const student = await getStudentAccountFromRequest(req, res);
      if (!student) return res.status(401).json({ message: 'Sign in to enable notifications.' });
      return res.json({ externalId: String(student._id) });
    } catch (error) {
      return res.status(503).json({ message: 'Notification settings are temporarily unavailable.' });
    }
  });
}

module.exports = { registerNotificationRoutes };
