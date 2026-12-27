// The checks for admin routes and pages.
const persistence = require('../../database');
const { readAdminSessionData } = require('../admin/admin-session-read');
const { isMiuAdminCookieValid, hasAdminPassword } = require('./admin-session');
const { getClubAccountFromRequest } = require('./club-session');
const { sendHttpErrorPage } = require('../platform/error-pages');
const { ensureReady } = require('../platform/live-database');
const { site } = require('../platform/site-state');

async function isSoftwareDevelopmentSession(req, res = null) {
  const staffCookie = String(req.headers.cookie || '')
    .split(';')
    .map(value => value.trim())
    .find(value => value.startsWith('miu_club='));
  if (!staffCookie) return false;
  if (!site.dbReady) {
    await ensureReady();
    if (!site.dbReady) throw Object.assign(new Error('Session storage is temporarily unavailable.'), { code: 'DATABASE_UNAVAILABLE' });
  }
  const parts = staffCookie.slice('miu_club='.length).split('.');
  if (![5, 6].includes(parts[0] === 'c2' ? parts.length - 1 : parts.length)) return false;
  // A Software Development assignment makes the account an administrator whichever dashboard is selected.
  const staff = await readAdminSessionData(() => getClubAccountFromRequest(req, res), persistence);
  const delegated =
    staff?.role === 'software_development' ||
    staff?.adminIdentity?.kind === 'staff' ||
    (Array.isArray(staff?.roleAssignments) && staff.roleAssignments.some(item => item?.role === 'software_development'));
  if (delegated && !staff.adminActing) req.securityActor = { email: staff.email, role: 'software_development' };
  return delegated;
}

async function isAdminSessionValid(req, res = null) {
  // Delegated administrators use a live, signed and revocable staff identity.
  if (await isSoftwareDevelopmentSession(req, res)) return true;
  return isMiuAdminCookieValid(req, res);
}

async function requireAdmin(req, res, next) {
  try {
    if (await isSoftwareDevelopmentSession(req, res)) return next();
    if (!hasAdminPassword()) {
      return res.status(503).json({ message: 'Admin password setup is required.' });
    }
    if (!(await isAdminSessionValid(req, res))) {
      if (req.method === 'GET' && /^\/admin(?:\/|$)/.test(req.path)) {
        return res.set('Cache-Control', 'no-store').redirect('/admin/login?returnTo=' + encodeURIComponent(req.originalUrl));
      }
      return res.status(401).json({ message: 'Admin sign-in required.' });
    }
  } catch (error) {
    console.error('Admin session validation failed:', error.name);
    if (req.method === 'GET' && /^\/admin(?:\/|$)/.test(req.path)) {
      res.set('Cache-Control', 'no-store');
      return sendHttpErrorPage(
        res,
        503,
        'Admin access is temporarily unavailable',
        'We could not verify your admin session. Please try again shortly.'
      );
    }
    return res.status(503).json({ message: 'Admin access is temporarily unavailable.' });
  }
  next();
}

async function requireMiuEventsDashboard(req, res, next) {
  const isDashboardPage = req.path === '/dashboards/miu-events-dashboard.html';
  const deny = (status, title, message) =>
    isDashboardPage ? sendHttpErrorPage(res, status, title, message) : res.status(status).json({ message });
  try {
    const account = await getClubAccountFromRequest(req, res);
    if (account?.role === 'miu_events') {
      req.clubAccount = account;
      return next();
    }
    if (account?.role === 'software_development' || (await isAdminSessionValid(req, res))) {
      req.clubAccount = account || null;
      req.isSiteAdmin = true;
      return next();
    }
    const message = account
      ? 'University Events dashboard access is not assigned to this account.'
      : 'Sign in with an assigned University Events account.';
    return deny(
      account ? 403 : 401,
      account ? 'University Events dashboard access denied' : 'University Events dashboard sign-in required',
      message
    );
  } catch (error) {
    console.error('MIU Events session validation failed:', error.name);
    return deny(503, 'University Events dashboard unavailable', 'University Events dashboard access is temporarily unavailable.');
  }
}

module.exports = { isAdminSessionValid, requireAdmin, isSoftwareDevelopmentSession, requireMiuEventsDashboard };
