const { cleanPermissions } = require('../clubs/head-permissions');
const { isCustomRole, customDashboardUrl } = require('./staff-role-keys');
const STAFF_ROUTES = {
  software_development: '/admin',
  miu_events: '/dashboards/miu-events-dashboard.html',
  president: '/club-dashboard',
  vice_president: '/club-dashboard',
  head: '/club-dashboard',
  supervisor: '/dashboards/supervisor-dashboard.html',
  pr: '/dashboards/pr-dashboard.html',
  english: '/dashboards/english-dashboard.html',
  security: '/dashboards/security-dashboard.html',
  sso: '/dashboards/sso-dashboard.html',
  dean: '/dashboards/dean-dashboard.html'
};

const STAFF_ROLE_LABELS = { ...require('./role-names.json'), president: 'Club President', vice_president: 'Club Vice President' };
const staffRoute = role => (Object.hasOwn(STAFF_ROUTES, role) ? STAFF_ROUTES[role] : isCustomRole(role) ? customDashboardUrl(role) : null);

function staffRoleAssignments(account) {
  const assignments = Array.isArray(account?.roleAssignments) ? account.roleAssignments : [];
  const valid = assignments
    .filter(item => item && staffRoute(item.role))
    .map(item => ({
      role: item.role,
      clubId: Number(item.clubId) || 0,
      assignedClubIds: Array.isArray(item.assignedClubIds) ? item.assignedClubIds.map(Number).filter(Number.isSafeInteger) : [],
      committee: String(item.committee || ''),
      ...(item.role === 'head' && cleanPermissions(item.permissions).length ? { permissions: cleanPermissions(item.permissions) } : {})
    }));
  if (valid.length) return valid;
  if (isCustomRole(account?.role)) return [];
  return account && staffRoute(account.role)
    ? [
        {
          role: account.role,
          clubId: Number(account.clubId) || 0,
          assignedClubIds: Array.isArray(account.assignedClubIds) ? account.assignedClubIds.map(Number).filter(Number.isSafeInteger) : [],
          committee: String(account.committee || '')
        }
      ]
    : [];
}

function resolveStaffDashboardAssignment(account, role, clubId) {
  const assignments = staffRoleAssignments(account);
  if (role === 'supervisor' && clubId > 0) {
    const advisor = assignments.find(item => item.role === role && item.assignedClubIds.includes(clubId));
    return advisor ? { ...advisor, clubId } : null;
  }
  return assignments.find(item => item.role === role && item.clubId === clubId) || null;
}

async function findStaffForVerifiedStudent(ClubAccount, student, decorate = null) {
  const email = String(student?.email || '')
    .trim()
    .toLowerCase();
  if (!student?.googleSub || !/^[a-z0-9._%+-]+@miuegypt\.edu\.eg$/.test(email)) return null;
  const account = await ClubAccount.findOne({ email }).lean();
  if (!account || (account.googleSub && account.googleSub !== student.googleSub)) return null;
  const assignments = staffRoleAssignments(account);
  if (!assignments.length) return null;
  if (!account.googleSub) {
    const linked = await ClubAccount.findOne({ googleSub: student.googleSub }).select('_id').lean();
    if (linked && String(linked._id) !== String(account._id)) return null;
  }
  if (!assignments.some(item => isCustomRole(item.role))) return account;
  decorate ||= require('./custom-staff-access').decorateCustomStaff;
  return decorate(account);
}

async function resolveStaffGoogleAccount(ClubAccount, identity, customDecorator = null) {
  // identity comes exclusively from the existing server-side Google token verifier.
  const account = await ClubAccount.findOne({ email: identity.email }).lean();
  if (!account) return null;
  if (!staffRoute(account.role)) throw new Error('STAFF_GOOGLE_ACCOUNT_CONFLICT');
  if (account.googleSub && account.googleSub !== identity.googleSub) throw new Error('STAFF_GOOGLE_ACCOUNT_CONFLICT');
  if (isCustomRole(account.role)) {
    customDecorator ||= require('./custom-staff-access').decorateCustomStaff;
    if (!(await customDecorator(account))) return null;
  }
  const subjectOwner = await ClubAccount.findOne({ googleSub: identity.googleSub }).select('_id').lean();
  if (subjectOwner && String(subjectOwner._id) !== String(account._id)) throw new Error('STAFF_GOOGLE_ACCOUNT_CONFLICT');
  const saved = await ClubAccount.findOneAndUpdate(
    {
      _id: account._id,
      email: identity.email,
      role: account.role,
      $or: [{ googleSub: { $exists: false } }, { googleSub: null }, { googleSub: identity.googleSub }]
    },
    { $set: { googleSub: identity.googleSub } },
    { new: true, runValidators: true }
  ).lean();
  if (!saved || !staffRoute(saved.role)) throw new Error('STAFF_GOOGLE_ACCOUNT_CONFLICT');
  if (isCustomRole(saved.role)) {
    const active = await customDecorator(saved);
    if (!active) return null;
    return { account: active, redirect: staffRoute(active.role) };
  }
  return { account: saved, redirect: staffRoute(saved.role) };
}

async function resolveAdminGoogleAccount({ AdminAuthState, identity, configuredEmail, fallbackCredentials }) {
  if (!configuredEmail || identity.email !== configuredEmail.toLowerCase()) return null;
  let account = await AdminAuthState.findOne({ email: configuredEmail }).lean();
  if (!account) {
    const credentials = await fallbackCredentials();
    if (!credentials?.salt || !/^[a-f\d]{128}$/i.test(credentials.passwordHash || '')) throw new Error('STAFF_GOOGLE_ACCOUNT_CONFLICT');
    try {
      account = (
        await AdminAuthState.create({ email: configuredEmail, ...credentials, googleSub: identity.googleSub, sessionVersion: 0 })
      ).toObject();
    } catch (error) {
      if (error.code !== 11000) throw error;
      account = await AdminAuthState.findOne({ email: configuredEmail }).lean();
    }
  }
  if (!account || (account.googleSub && account.googleSub !== identity.googleSub)) throw new Error('STAFF_GOOGLE_ACCOUNT_CONFLICT');
  const saved = await AdminAuthState.findOneAndUpdate(
    {
      _id: account._id,
      email: configuredEmail,
      $or: [{ googleSub: { $exists: false } }, { googleSub: null }, { googleSub: identity.googleSub }]
    },
    { $set: { googleSub: identity.googleSub } },
    { new: true, runValidators: true }
  ).lean();
  if (!saved) throw new Error('STAFF_GOOGLE_ACCOUNT_CONFLICT');
  return saved;
}

module.exports = {
  STAFF_ROUTES,
  STAFF_ROLE_LABELS,
  staffRoleAssignments,
  staffRoute,
  resolveStaffDashboardAssignment,
  findStaffForVerifiedStudent,
  resolveStaffGoogleAccount,
  resolveAdminGoogleAccount
};
