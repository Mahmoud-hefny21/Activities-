// Counts visitors and shows the administrator who is on the site.
const persistence = require('../../database');
const crypto = require('crypto');
const { describeVisitorDevice } = require('../security/visitor-device');
const { getVisitorIpAddress } = require('../security/visitor-network');
const ROLE_NAMES = require('../staff/role-names.json');
const { SiteVisitor, SiteNetwork, SiteVisitorPresence } = require('../../database/app-models');
const { isAdminSessionValid } = require('../accounts/admin-guards');
const { getConfiguredAdminEmail } = require('../accounts/admin-session');
const { getClubAccountFromRequest } = require('../accounts/club-session');
const { getStudentAccountFromRequest } = require('../accounts/student-session');
const { recoverSqlConnection, isTransientDatabaseConnectivityError, databaseErrorReason } = require('../platform/live-database');
const { secureCookieSuffix } = require('../platform/request');
const { site, sessionSecret } = require('../platform/site-state');

function getVisitorToken(req) {
  const cookie = String(req.headers.cookie || '').match(/(?:^|;\s*)miu_visitor=([a-f0-9-]{36})(?:;|$)/i);
  return cookie?.[1] || crypto.randomUUID();
}

function getVisitorTrackingSecret() {
  return process.env.VISITOR_TRACKING_SECRET || process.env.ADMIN_SESSION_SECRET || sessionSecret;
}

async function identifySiteVisitor(req, res = null) {
  try {
    if (await isAdminSessionValid(req, res)) {
      return {
        accountType: 'admin',
        accountEmail: getConfiguredAdminEmail() || '',
        accountName: 'Global Admin',
        accountLabel: 'Administrator'
      };
    }
    const clubAccount = await getClubAccountFromRequest(req, res);
    if (clubAccount) {
      const club = site.clubs.find(item => Number(item.id) === Number(clubAccount.clubId));
      const role = ROLE_NAMES[clubAccount.role] || 'Club account';
      return {
        accountType: 'club',
        accountEmail: clubAccount.email,
        accountName: club?.name || 'Club account',
        accountLabel: clubAccount.committee ? `${role} · ${clubAccount.committee}` : role
      };
    }
    const student = await getStudentAccountFromRequest(req, res);
    if (student) {
      return {
        accountType: 'student',
        accountEmail: student.email,
        accountName: student.name || 'Student',
        accountLabel: 'Student account'
      };
    }
  } catch (error) {
    console.error('Visitor identity check failed:', error.name);
  }
  return { accountType: 'guest', accountEmail: '', accountName: '', accountLabel: 'Not signed in' };
}

function getVisitorIpHash(ipAddress) {
  if (!ipAddress) return '';
  return crypto.createHmac('sha256', getVisitorTrackingSecret()).update(`visitor-ip:${ipAddress}`).digest('hex');
}

let visitorAnalyticsConnectivityFailureLogged = false;

function registerSiteVisitors(app) {
  app.post('/api/site/visitor-ping', async (req, res) => {
    if (!site.dbReady || persistence.connection.readyState !== 1) {
      void recoverSqlConnection();
      return res.status(503).json({ message: 'Visitor analytics are temporarily unavailable.' });
    }
    const visitorToken = getVisitorToken(req);
    const visitorId = crypto.createHmac('sha256', getVisitorTrackingSecret()).update(`visitor-token:${visitorToken}`).digest('hex');
    const ipAddress = getVisitorIpAddress(req);
    const ipHash = getVisitorIpHash(ipAddress);
    const device = describeVisitorDevice(req.headers['user-agent']);
    const identity = await identifySiteVisitor(req, res);
    const now = new Date();
    try {
      const visitorUpdate = {
        $setOnInsert: { firstSeenAt: now },
        $set: { lastSeenAt: now, ...device, ...identity }
      };
      const networkUpdate = { $setOnInsert: { firstSeenAt: now }, $set: { lastSeenAt: now } };
      const presenceUpdate = { $set: { ipAddress, expiresAt: new Date(now.getTime() + 6 * 60 * 1000) } };
      // SQL writes share the application write lock. Keep this ping's three
      // records in one transaction instead of racing three independent locks.
      const session = await persistence.startSession();
      try {
        await session.withTransaction(async () => {
          const saved = await SiteVisitor.updateOne({ visitorId }, visitorUpdate, { upsert: true, session });
          if (ipHash) await SiteNetwork.updateOne({ ipHash }, networkUpdate, { upsert: true, session });
          await SiteVisitorPresence.updateOne({ visitorId }, presenceUpdate, { upsert: true, session });
          // Merge records created before visitor tokens were hashed so one
          // browser does not appear twice after the tracking format changed: only its first visit can still have one.
          if (saved.upsertedCount && visitorToken !== visitorId) await SiteVisitor.deleteOne({ visitorId: visitorToken }, { session });
        });
      } finally {
        await session.endSession();
      }
      visitorAnalyticsConnectivityFailureLogged = false;
      const secure = secureCookieSuffix(req);
      res.setHeader('Set-Cookie', `miu_visitor=${visitorToken}; Max-Age=31536000; HttpOnly; SameSite=Lax; Path=/;${secure}`);
      res.setHeader('Cache-Control', 'no-store');
      res.status(204).end();
    } catch (error) {
      if (!isTransientDatabaseConnectivityError(error) || !visitorAnalyticsConnectivityFailureLogged) {
        console.error('Visitor analytics update failed:', databaseErrorReason(error));
      }
      visitorAnalyticsConnectivityFailureLogged = isTransientDatabaseConnectivityError(error);
      if (visitorAnalyticsConnectivityFailureLogged) void recoverSqlConnection();
      res.status(503).json({ message: 'Visitor analytics are temporarily unavailable.' });
    }
  });
}

module.exports = { registerSiteVisitors };
