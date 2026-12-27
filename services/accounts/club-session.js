// The club or staff account behind a request (the administrator's chosen role included), and the check for club routes.
const { getSignedClubAccountFromRequest } = require('./club-cookie');
const { resolveAdminActingAccount, adminIdentityFromRequest, firstActiveClubId } = require('../admin/admin-identity');
const { loadMissingClubs } = require('../clubs/club-records');
const { site } = require('../platform/site-state');

async function getClubAccountFromRequest(req, res = null) {
  if (req.verifiedDashboardAccount) return req.verifiedDashboardAccount;
  const signed = await getSignedClubAccountFromRequest(req, res);
  const account = typeof resolveAdminActingAccount === 'function' ? await resolveAdminActingAccount(req, res, signed) : signed;
  if (account) await loadMissingClubs([account.clubId, ...(account.roleAssignments || []).map(item => item.clubId)]);
  return account;
}

function getStaffDashboardOptions(account) {
  const { STAFF_ROLE_LABELS, staffRoleAssignments, staffRoute } = require('../staff/staff-google-auth');
  const clubName = clubId => site.clubs.find(club => Number(club.id) === clubId)?.name || '';
  return staffRoleAssignments(account).flatMap(({ role, clubId, committee, assignedClubIds }) => {
    const href = staffRoute(role);
    const advisorClubs = role === 'supervisor' ? [...new Set(assignedClubIds.filter(id => Number.isSafeInteger(id) && id > 0))] : [];
    if (advisorClubs.length) {
      return advisorClubs.map(id => ({
        role,
        clubId: id,
        committee,
        label: STAFF_ROLE_LABELS.supervisor,
        href: `${href}?club=${id}`,
        clubName: clubName(id)
      }));
    }
    return [
      {
        role,
        clubId,
        committee,
        label: account.customRoles?.find(item => item.key === role)?.name || STAFF_ROLE_LABELS[role] || role,
        href,
        clubName: ['president', 'vice_president', 'head'].includes(role) ? clubName(clubId) : ''
      }
    ];
  });
}

// Custom dashboards show the name the admin gave them (not the internal custom_… key) on every request.
async function staffDashboardOptionsWithNames(account) {
  if (!account) return [];
  if (account.customRoles) return getStaffDashboardOptions(account);
  try {
    const decorated = await require('../staff/custom-staff-access').decorateCustomStaff(account);
    return decorated ? getStaffDashboardOptions(decorated) : [];
  } catch {
    return getStaffDashboardOptions(account);
  }
}

// Club routes opened by the administrator without a club role chosen act as a club president.
async function adminClubFallbackAccount(req, res) {
  const identity = await adminIdentityFromRequest(req, res);
  if (!identity) return null;
  const clubId = await firstActiveClubId();
  if (!clubId) return null;
  req.__adminActingOverride = { role: 'president', clubId, committee: '' };
  return getClubAccountFromRequest(req, res);
}

async function requireClubAuth(req, res, next) {
  try {
    let account = await getClubAccountFromRequest(req, res);
    const clubRole = value =>
      value && !['supervisor', 'miu_events', 'software_development'].includes(value.role) && !value.role.startsWith('custom_');
    // The administrator never meets "use your assigned dashboard": without a club role chosen, it acts as a president.
    if (!clubRole(account) && typeof adminClubFallbackAccount === 'function')
      account = (await adminClubFallbackAccount(req, res)) || account;
    if (!account) return res.status(401).json({ message: 'Club sign-in required.' });
    if (!clubRole(account)) return res.status(403).json({ message: 'Use your assigned dashboard for access.' });
    req.clubAccount = account;
    next();
  } catch (error) {
    console.error('Club session validation failed:', error.name);
    res.status(503).json({ message: 'Club access is temporarily unavailable.' });
  }
}

module.exports = { getClubAccountFromRequest, requireClubAuth, staffDashboardOptionsWithNames, getStaffDashboardOptions };
