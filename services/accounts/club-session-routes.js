// The club dashboard's session: who is in, changing dashboard, sign-out.
const ROLE_NAMES = require('../staff/role-names.json');
const { Club, ClubAccount, ContentRequest, StudentAccount, AdminAuthState } = require('../../database/app-models');
const headPermissions = require('../clubs/head-permissions');
const { isAdminSessionValid } = require('./admin-guards');
const { getConfiguredAdminEmail, isMiuAdminCookieValid, loadAdminAuthState } = require('./admin-session');
const { setClubSessionCookie, getSignedClubAccountFromRequest } = require('./club-cookie');
const { getClubAccountFromRequest, getStaffDashboardOptions } = require('./club-session');
const { getStudentAccountFromRequest, getStudentCookieAccount, setStudentSessionCookie } = require('./student-session');
const {
  adminIdentityFromRequest,
  setAdminActingCookie,
  ensureAdminStudentAccount,
  adminDashboardChoices
} = require('../admin/admin-identity');
const { reverseAttendanceService } = require('../attendance/attendance-access');
const { canManageClubContent, contentTypesFor } = require('../clubs/club-access');
const { toApiRecord } = require('../platform/live-database');
const { isSameOriginRequest, secureCookieSuffix } = require('../platform/request');
const { site } = require('../platform/site-state');

// A committee head works on club content only when the president assigned them a task.
async function headHasAssignedContent(account) {
  if (account?.role !== 'head' || !site.dbReady) return false;
  return Boolean(
    await ContentRequest.exists({
      clubId: account.clubId,
      assignedHeadEmail: account.email,
      type: { $ne: 'entry_permit' },
      status: { $in: ['draft', 'changes_requested', 'rejected'] }
    }).catch(() => null)
  );
}

// The administrator may open any dashboard; the choice is validated against the full list and signed.
async function switchAdminDashboard(req, res, identity) {
  const role = String(req.body?.role || '');
  if (role === 'admin' || role === 'software_development') {
    if (identity.kind === 'staff') {
      const own = getStaffDashboardOptions(identity.base).find(item => item.role === 'software_development');
      if (own) setClubSessionCookie(req, res, identity.base, own);
    }
    setAdminActingCookie(req, res, null, identity);
    res.append('Set-Cookie', `miu_student=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/;${secureCookieSuffix(req)}`);
    return res.json({ redirect: '/admin', role });
  }
  if (role === 'student') {
    const studentAccount = await ensureAdminStudentAccount(identity);
    if (!studentAccount) return res.status(503).json({ message: 'Dashboard access is temporarily unavailable.' });
    await reverseAttendanceService.bindDevice(studentAccount, req, res);
    setStudentSessionCookie(req, res, studentAccount);
    setAdminActingCookie(req, res, null, identity);
    return res.json({ redirect: '/?myForms=1', role: 'student' });
  }
  const choice = (await adminDashboardChoices(identity)).find(
    item =>
      item.role === role &&
      !['admin', 'software_development'].includes(item.role) &&
      (req.body?.clubId === undefined || item.clubId === Number(req.body.clubId)) &&
      (req.body?.committee === undefined || item.committee === String(req.body.committee || ''))
  );
  if (!choice) return res.status(403).json({ message: 'This dashboard is not available.' });
  setAdminActingCookie(req, res, choice, identity);
  res.append('Set-Cookie', `miu_student=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/;${secureCookieSuffix(req)}`);
  return res.json({ redirect: choice.href, role: choice.role });
}

// Logout ends the session on the server, not only in this browser: every session cookie carries its
// account's sessionVersion, so increasing it makes any copy of the cookie stop working.
// Who this browser is signed in as now, without renewing or changing anything: the activity log asks before a sign-in or sign-out.
async function signedInAs(req) {
  const probe = { headers: { cookie: req.headers.cookie } };
  if (!site.dbReady || !probe.headers.cookie) return null;
  if (await isMiuAdminCookieValid(probe)) return { email: getConfiguredAdminEmail(), role: 'admin' };
  const staff = await getSignedClubAccountFromRequest(probe);
  if (staff) return { email: staff.email, role: staff.role };
  const student = await getStudentCookieAccount(probe);
  return student && { email: student.email, role: 'student' };
}

async function revokeSessionsOnLogout(req) {
  const results = await Promise.allSettled([
    (async () => {
      const staff = await getClubAccountFromRequest(req);
      if (staff?.email) await ClubAccount.updateOne({ email: staff.email }, { $inc: { sessionVersion: 1 } });
    })(),
    (async () => {
      const student = await getStudentAccountFromRequest(req);
      if (student?.email) await StudentAccount.updateOne({ email: student.email }, { $inc: { sessionVersion: 1 } });
    })(),
    (async () => {
      // Check the admin cookie on its own, so a developer (staff) session never ends the admin's sessions.
      const adminCookie = String(req.headers.cookie || '')
        .split(';')
        .map(part => part.trim())
        .find(part => part.startsWith('miu_admin='));
      if (!adminCookie || !(await isAdminSessionValid({ headers: { cookie: adminCookie } }))) return;
      const email = getConfiguredAdminEmail();
      if (!email) return;
      await AdminAuthState.updateOne({ email }, { $inc: { sessionVersion: 1 }, $setOnInsert: { email } }, { upsert: true });
      await loadAdminAuthState(email);
    })()
  ]);
  for (const result of results) if (result.status === 'rejected') console.error('Logout session revocation failed:', result.reason?.name);
}

function registerClubSession(app) {
  app.get('/api/club-auth/session', async (req, res) => {
    let account,
      student = null;
    req.allowDashboardFallback = true;
    try {
      account = await getClubAccountFromRequest(req, res);
      // Signed in, but without any staff role (any more): the dashboard sends them to their student page.
      if (!account) student = await getStudentAccountFromRequest(req, res);
      if (student && (await require('../staff/staff-google-auth').findStaffForVerifiedStudent(ClubAccount, student))) student = null;
    } catch (error) {
      console.error('Club session validation failed:', error.name);
      return res.status(503).json({ message: 'Club access is temporarily unavailable.' });
    }
    if (
      account &&
      ['pr', 'english', 'security', 'sso', 'dean', 'supervisor', 'miu_events', 'software_development'].includes(account.role)
    ) {
      const dashboardName = ROLE_NAMES[account.role];
      return res.json({
        configured: site.clubAccounts.length > 0,
        authenticated: true,
        club: {
          id: 0,
          name: dashboardName,
          image: 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119905/miu-activities/static/pics/logo-svg.png',
          role: account.role,
          committee: ''
        }
      });
    }
    const club = account && site.clubs.find(item => item.id === account.clubId);
    try {
      // The name, logo and status may have been changed on another server instance.
      if (club) Object.assign(club, toApiRecord((await Club.findOne({ id: club.id }).select('id name image status members').lean()) || {}));
    } catch (error) {
      console.error('Club refresh failed:', error.name);
    }
    const hasAssignedContent = await headHasAssignedContent(account);
    res.json({
      configured: site.clubAccounts.length > 0,
      authenticated: Boolean(account && club),
      ...(student ? { student: true } : {}),
      club:
        account && club
          ? {
              id: club.id,
              name: club.name,
              image: club.image,
              status: club.status,
              members: club.members,
              role: account.role,
              committee: account.committee || '',
              hasAssignedContent,
              canManageContent: canManageClubContent(account),
              contentTypes: contentTypesFor(account),
              permissions: headPermissions.headPermissions(account)
            }
          : null
    });
  });

  app.post('/api/club-auth/switch-dashboard', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginRequest(req)) return res.status(403).json({ message: 'Reload and try again.' });
    if (!site.dbReady) return res.status(503).json({ message: 'Dashboard access is temporarily unavailable.' });
    try {
      const admin = typeof adminIdentityFromRequest === 'function' ? await adminIdentityFromRequest(req, res) : null;
      if (admin) return await switchAdminDashboard(req, res, admin);
      let account = await getClubAccountFromRequest(req, res);
      if (!account && (await isAdminSessionValid(req, res))) {
        const email = getConfiguredAdminEmail();
        if (email) account = await ClubAccount.findOne({ email }).lean();
      }
      if (!account && req.body?.role !== 'student' && /(?:^|;\s*)miu_student=/.test(req.headers?.cookie || '')) {
        account = await require('../staff/staff-google-auth').findStaffForVerifiedStudent(
          ClubAccount,
          await getStudentCookieAccount(req, res)
        );
      }
      if (!account) return res.status(401).json({ message: 'Sign in to switch dashboards.' });
      if (req.body?.role === 'student') {
        const studentAccount = await StudentAccount.findOne({ email: account.email }).lean();
        if (!studentAccount) return res.status(403).json({ message: 'A student dashboard is not linked to this account.' });
        await reverseAttendanceService.bindDevice(studentAccount, req, res);
        setStudentSessionCookie(req, res, studentAccount);
        return res.json({ redirect: '/?myForms=1', role: 'student' });
      }
      const assignment = getStaffDashboardOptions(account).find(
        item =>
          item.role === req.body?.role &&
          (req.body?.clubId === undefined || item.clubId === Number(req.body.clubId)) &&
          (req.body?.committee === undefined || item.committee === String(req.body.committee || ''))
      );
      if (!assignment) return res.status(403).json({ message: 'This dashboard is not assigned to your account.' });
      setClubSessionCookie(req, res, account, assignment);
      res.append('Set-Cookie', `miu_student=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/;${secureCookieSuffix(req)}`);
      return res.json({ redirect: assignment.href, role: assignment.role });
    } catch (error) {
      console.error('Dashboard switch failed:', error.name);
      return res.status(503).json({ message: 'Dashboard access is temporarily unavailable.' });
    }
  });

  app.post('/api/club-auth/logout', async (req, res) => {
    if (site.dbReady) await revokeSessionsOnLogout(req);
    res.setHeader('Set-Cookie', [
      `miu_student=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/;${secureCookieSuffix(req)}`,
      `miu_club=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/;${secureCookieSuffix(req)}`,
      `miu_admin=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/;${secureCookieSuffix(req)}`,
      `miu_act=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/;${secureCookieSuffix(req)}`
    ]);
    res.status(204).end();
  });
}

module.exports = { signedInAs, headHasAssignedContent, revokeSessionsOnLogout, registerClubSession };
