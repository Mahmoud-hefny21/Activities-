// Who may open a page: signed-in pages, and the pages of a role.
const pageAccess = require('./page-access');
const { escapeHtml } = require('../platform/helpers');
const { AttendanceSession, AttendanceAssignment } = require('../../database/app-models');
const { isAdminSessionValid } = require('../accounts/admin-guards');
const { getClubAccountFromRequest } = require('../accounts/club-session');
const { getStudentAccountFromRequest } = require('../accounts/student-session');
const {
  adminIdentityFromRequest,
  firstActiveClubId,
  activeClubExists,
  buildAdminActingAccount,
  setAdminActingCookie
} = require('../admin/admin-identity');
const { sendHttpErrorPage } = require('../platform/error-pages');

// Staff and signed-in tools: a visitor with no session at all gets the styled sign-in page instead of an
// empty page shell whose data calls all fail. Signed-in users still reach the page; each API checks the role.
const SIGNED_IN_PAGES = new Set([
  '/dashboards/dean-dashboard.html',
  '/dashboards/english-dashboard.html',
  '/dashboards/pr-dashboard.html',
  '/dashboards/security-dashboard.html',
  '/dashboards/sso-dashboard.html',
  '/dashboards/supervisor-dashboard.html',
  '/pages/post-event-reports.html',
  '/pages/report-downloads.html',
  '/pages/workflow.html',
  '/pages/event-reports.html',
  '/pages/miu-attendance.html',
  '/pages/attendance-qr.html',
  '/pages/attendance-scanner.html',
  '/pages/my-attendance-task.html',
  '/speaker-request.html',
  '/pages/club-content.html',
  '/pages/year-plan.html',
  '/pages/event-form.html',
  '/pages/feed-form.html',
  '/pages/booth-form.html',
  '/pages/sponsor-form.html',
  '/pages/entry-permit-form.html'
]);
// Members and ushers who accepted to take one event's attendance, and the supervisor chosen for a university event.
async function mayScanAnEvent(email) {
  return Boolean(
    email &&
    ((await AttendanceAssignment.exists({ memberEmail: email, status: 'accepted' })) ||
      (await AttendanceSession.exists({
        sourceType: 'miu',
        active: true,
        $or: [{ assignedMemberEmail: email, assignedMemberAccepted: true }, { assignedSupervisorEmail: email }]
      })))
  );
}

function registerPageGuards(app) {
  // Opening a role's page as the administrator switches to a fitting role when the current one cannot use
  // it (for example the Dean dashboard acts as Dean, the club dashboard as a president), and keeps it.
  app.use(async (req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api/') || !/(?:^|;\s*)miu_(?:admin|club)=/.test(req.headers.cookie || ''))
      return next();
    const family = require('../admin/admin-acting').pageRoleFamily(req.path, req.query);
    if (!family) return next();
    try {
      const identity = await adminIdentityFromRequest(req, res);
      if (identity && !family.accepts(await getClubAccountFromRequest(req, res))) {
        const selection = require('../admin/admin-acting').normalizeSelection(
          await family.selection({ firstClubId: firstActiveClubId, clubExists: activeClubExists })
        );
        if (selection && (await buildAdminActingAccount(req, selection, identity))) {
          req.__adminActingOverride = selection;
          setAdminActingCookie(req, res, selection, identity);
        }
      }
    } catch (error) {
      console.error('Admin dashboard choice failed:', error.name);
    }
    next();
  });

  app.use((req, res, next) => {
    if (req.method !== 'GET' || !SIGNED_IN_PAGES.has(req.path)) return next();
    if (/(?:^|;\s*)miu_(?:admin|club|student)=[^;]+/.test(req.headers.cookie || '')) return next();
    // A link opened from another site (WhatsApp, email, a notification) arrives without the SameSite=Strict
    // session cookies. Reload once from this site so the browser sends them; the check above then runs normally.
    if (req.get('sec-fetch-site') === 'cross-site' && req.get('sec-fetch-mode') === 'navigate') {
      res.setHeader('Cache-Control', 'no-store');
      return res
        .type('html')
        .send(
          '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex">' +
            '<title>Opening… · MIU Activities</title><script src="/assets/js/same-site-reload.js?v=20261122strict1"></script></head>' +
            `<body><p><a href="${escapeHtml(req.originalUrl)}">Continue</a></p></body></html>`
        );
    }
    // A student's attendance QR comes from their own account: send them to sign in and straight back.
    if (req.path === '/pages/attendance-qr.html')
      return res.redirect(302, '/pages/applicant-login.html?redirect=' + encodeURIComponent(req.originalUrl));
    return sendHttpErrorPage(res, 401, 'Sign in required', 'Sign in with your MIU account to open this page.');
  });

  // A signed-in account opens only the staff pages of roles it holds: typing another role's page address
  // (another dashboard, the content forms, the report pages) shows "access denied" instead of the page.
  app.use(async (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    if (!pageAccess.pageRule(req.path, req.query)) return next();
    req.allowDashboardFallback = true;
    try {
      if ((await adminIdentityFromRequest(req, res)) || (await isAdminSessionValid(req, res))) return next();
      const account = await getClubAccountFromRequest(req, res);
      const { staffRoleAssignments } = require('./staff-google-auth');
      const roles = pageAccess.heldRoles(account, account ? staffRoleAssignments(account) : []);
      if (pageAccess.canOpenPage(req.path, req.query, roles)) return next();
      if (
        req.path === '/pages/attendance-scanner.html' &&
        (await mayScanAnEvent((account || (await getStudentAccountFromRequest(req, res)))?.email))
      )
        return next();
      res.setHeader('Cache-Control', 'no-store');
      if (!account && !/(?:^|;\s*)miu_student=[^;]+/.test(req.headers.cookie || '')) {
        return sendHttpErrorPage(res, 401, 'Sign in required', 'Sign in with your MIU account to open this page.');
      }
      return sendHttpErrorPage(res, 403, 'Access denied', 'This page belongs to another role. Open your own dashboard from the menu.');
    } catch (error) {
      console.error('Page access check failed:', error.name);
      return sendHttpErrorPage(res, 503, 'Could not check access', 'Please try again in a moment.');
    }
  });
}

module.exports = { registerPageGuards };
