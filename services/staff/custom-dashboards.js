// The dashboards of roles added in Admin.
const persistence = require('../../database');
const { Club, ClubAccount, AuditLog } = require('../../database/app-models');
const { setClubSessionCookie } = require('../accounts/club-cookie');
const { getClubAccountFromRequest } = require('../accounts/club-session');
const { getStudentCookieAccount } = require('../accounts/student-session');
const { site } = require('../platform/site-state');

const customStaffRoleService = require('./custom-staff-roles').createCustomRoleService({
  database: persistence,
  ClubAccount,
  Club,
  AuditLog,
  refreshAccount(account) {
    const index = site.clubAccounts.findIndex(item => item.email === account.email);
    if (index < 0) site.clubAccounts.push(account);
    else site.clubAccounts[index] = account;
  },
  removeAccount(account) {
    site.clubAccounts = site.clubAccounts.filter(item => item.email !== account.email);
  }
});
async function selectCustomDashboardForRequest(req, res, role) {
  const current = await getClubAccountFromRequest(req, res);
  if (current?.role === role) return;
  const { findStaffForVerifiedStudent, resolveStaffDashboardAssignment } = require('./staff-google-auth');
  const account = current || (await findStaffForVerifiedStudent(ClubAccount, await getStudentCookieAccount(req, res)));
  const assignment = resolveStaffDashboardAssignment(account, role, 0);
  if (!assignment || !account.customRoles?.some(item => item.key === role && item.enabled)) return;
  setClubSessionCookie(req, res, account, assignment);
  req.verifiedDashboardAccount = { ...account, ...assignment };
}
// The staff account whose selected role is a custom dashboard role (ignores any admin session).
async function customDashboardActor(req, res) {
  const account = await getClubAccountFromRequest(req, res);
  if (!account?.role?.startsWith('custom_')) return null;
  const assignments = require('./staff-google-auth').staffRoleAssignments(account);
  return {
    email: account.email.toLowerCase(),
    role: account.role,
    assignments: assignments.filter(item => item.role === account.role),
    customRoles: (account.customRoles || []).filter(role => role.key === account.role),
    admin: false
  };
}

module.exports = { customStaffRoleService, customDashboardActor, selectCustomDashboardForRequest };
