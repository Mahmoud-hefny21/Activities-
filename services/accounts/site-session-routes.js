// Who is signed in, for the header of every page.
const httpSecurity = require('../security/http-security');
const persistence = require('../../database');
const ROLE_NAMES = require('../staff/role-names.json');
const pageAccess = require('../staff/page-access');
const { ClubAccount, StudentAccount } = require('../../database/app-models');
const { isSoftwareDevelopmentSession, isAdminSessionValid } = require('./admin-guards');
const { hasAdminPassword, isLoopbackRequest, getConfiguredAdminEmail } = require('./admin-session');
const { getClubAccountFromRequest, staffDashboardOptionsWithNames, getStaffDashboardOptions } = require('./club-session');
const { getStudentAccountFromRequest, formerStaffStudent } = require('./student-session');
const { adminIdentityFromRequest, adminDashboardChoices } = require('../admin/admin-identity');
const { committeeRoleLabels } = require('../content/published-items');
const {
  ensureReady,
  databaseErrorReason,
  isTransientDatabaseConnectivityError,
  recoverSqlConnection
} = require('../platform/live-database');
const { site } = require('../platform/site-state');

function registerSiteSession(app) {
  app.get('/api/admin/session', async (req, res) => {
    try {
      const delegatedAdmin = await isSoftwareDevelopmentSession(req, res);
      res.json({
        configured: hasAdminPassword() || delegatedAdmin,
        localSetupAllowed:
          !httpSecurity.production(process.env) &&
          !hasAdminPassword() &&
          process.env.ALLOW_LOCAL_ADMIN_SETUP === 'true' &&
          isLoopbackRequest(req),
        authenticated: delegatedAdmin || (hasAdminPassword() && (await isAdminSessionValid(req, res)))
      });
    } catch (error) {
      console.error('Admin session validation failed:', error.name);
      res.status(503).json({ message: 'Admin access is temporarily unavailable.' });
    }
  });

  app.get('/api/site/account-session', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    req.allowDashboardFallback = true;
    try {
      if ((!site.dbReady || persistence.connection.readyState !== 1) && !(await ensureReady())) {
        return res.status(503).json({ authenticated: false, message: 'Account status is temporarily unavailable.' });
      }
      // A browser may have both a student login and staff logins. Keep the
      // student identity as the primary account in the profile menu.
      const studentAccount = await getStudentAccountFromRequest(req, res, false);
      if (studentAccount) {
        const signedStaff =
          (await getClubAccountFromRequest(req, res)) ||
          (studentAccount.googleSub
            ? await require('../staff/staff-google-auth').findStaffForVerifiedStudent(ClubAccount, studentAccount)
            : null);
        const studentAdmin = typeof adminIdentityFromRequest === 'function' ? await adminIdentityFromRequest(req, res) : null;
        const staffDashboards = studentAdmin
          ? await adminDashboardChoices(studentAdmin)
          : await staffDashboardOptionsWithNames(signedStaff);
        return res.json({
          authenticated: true,
          type: 'student',
          role: 'student',
          name: studentAccount.name || '',
          email: studentAccount.email || '',
          hasStudentDashboard: true,
          dashboards: staffDashboards
        });
      }
      const signedStaff = await getClubAccountFromRequest(req, res);
      if (!signedStaff && (await isAdminSessionValid(req, res))) {
        const configuredEmail = getConfiguredAdminEmail();
        const staff = site.dbReady && configuredEmail ? await ClubAccount.findOne({ email: configuredEmail }).lean() : null;
        return res.json({
          authenticated: true,
          type: staff?.role === 'software_development' ? 'club' : 'admin',
          role: staff?.role === 'software_development' ? staff.role : 'admin',
          name: staff?.role === 'software_development' ? ROLE_NAMES.software_development : ROLE_NAMES.admin,
          email: staff?.role === 'software_development' ? staff.email : getConfiguredAdminEmail() || '',
          hasStudentDashboard: true,
          canScan: true,
          dashboards:
            typeof adminDashboardChoices === 'function'
              ? await adminDashboardChoices({ kind: staff?.role === 'software_development' ? 'staff' : 'admin' })
              : staff
                ? getStaffDashboardOptions(staff)
                : []
        });
      }
      const clubAccount = signedStaff;
      if (clubAccount) {
        const club = site.clubs.find(item => Number(item.id) === Number(clubAccount.clubId));
        const admin = typeof adminIdentityFromRequest === 'function' ? await adminIdentityFromRequest(req, res) : null;
        return res.json({
          authenticated: true,
          type: 'club',
          role: clubAccount.role,
          clubId: clubAccount.clubId,
          committee: clubAccount.committee || '',
          email: clubAccount.email || '',
          canScan: pageAccess.canOpenPage('/pages/attendance-scanner.html', {}, pageAccess.heldRoles(clubAccount)),
          hasStudentDashboard: Boolean(admin || (await StudentAccount.exists({ email: clubAccount.email }).catch(() => null))),
          name:
            clubAccount.customRoles?.find(role => role.key === clubAccount.role)?.name ||
            (['pr', 'english', 'security', 'sso', 'dean'].includes(clubAccount.role)
              ? `${committeeRoleLabels[clubAccount.role] || clubAccount.role} Dashboard`
              : club?.name || ''),
          dashboards: admin ? await adminDashboardChoices(admin) : await staffDashboardOptionsWithNames(clubAccount)
        });
      }
      const former = await formerStaffStudent(req, res);
      if (former)
        return res.json({
          authenticated: true,
          type: 'student',
          role: 'student',
          name: former.name || '',
          email: former.email,
          hasStudentDashboard: true,
          dashboards: []
        });
      return res.json({ authenticated: false });
    } catch (error) {
      console.error('Site account session check failed:', databaseErrorReason(error));
      if (isTransientDatabaseConnectivityError(error)) void recoverSqlConnection();
      return res.status(503).json({ authenticated: false, message: 'Account status is temporarily unavailable.' });
    }
  });
}

module.exports = { registerSiteSession };
