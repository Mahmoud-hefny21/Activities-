// The administrator opening a dashboard as another role.
const ROLE_NAMES = require('../staff/role-names.json');
const { Club, ClubAccount, StudentAccount } = require('../../database/app-models');
const { isMiuAdminCookieValid, getConfiguredAdminEmail } = require('../accounts/admin-session');
const { getSignedClubAccountFromRequest } = require('../accounts/club-cookie');
const { secureCookieSuffix } = require('../platform/request');
const { site, sessionSecret } = require('../platform/site-state');

// ---- Administrator acting as any role (services/admin/admin-acting.js) ----
// The administrator is the miu_admin session, or a staff account holding a Software Development
// assignment (whichever dashboard it has selected). Its chosen role lives in the signed miu_act cookie.
async function getAdminIdentity(req, res, real) {
  const actingTools = require('./admin-acting');
  if (real && !real.adminActing && actingTools.hasSoftwareDevelopment(real)) {
    return { kind: 'staff', email: String(real.email || '').toLowerCase(), version: Number(real.sessionVersion) || 0, base: real };
  }
  if (!actingTools.readCookie(req, 'miu_admin')) return null;
  if (req.__miuAdminCookieValid === undefined) req.__miuAdminCookieValid = await isMiuAdminCookieValid(req, res);
  if (!req.__miuAdminCookieValid) return null;
  const email = String(getConfiguredAdminEmail() || '').toLowerCase();
  if (!email) return null;
  if (req.__adminBaseAccount === undefined) {
    req.__adminBaseAccount = site.dbReady
      ? await ClubAccount.findOne({ email })
          .lean()
          .catch(() => null)
      : null;
  }
  return { kind: 'admin', email, version: Number(site.adminAuthState?.sessionVersion) || 0, base: req.__adminBaseAccount };
}

async function adminIdentityFromRequest(req, res = null) {
  return getAdminIdentity(req, res, await getSignedClubAccountFromRequest(req, res));
}

async function activeClubIds() {
  if (site.dbReady) return (await Club.find({ archivedAt: null }).select('id').lean()).map(club => Number(club.id));
  return site.clubs.filter(club => !club.archivedAt).map(club => Number(club.id));
}

async function activeClubExists(clubId) {
  if (site.clubs.some(club => Number(club.id) === clubId && !club.archivedAt)) return true;
  return site.dbReady ? Boolean(await Club.exists({ id: clubId, archivedAt: null })) : false;
}

async function firstActiveClubId() {
  const ids = (await activeClubIds()).filter(id => id > 0).sort((a, b) => a - b);
  return ids[0] || 0;
}

async function buildAdminActingAccount(req, selection, identity) {
  const actingTools = require('./admin-acting');
  const key = `${identity.kind}|${identity.email}|${selection.role}|${selection.clubId}|${selection.committee}`;
  req.__adminActingCache ||= new Map();
  if (req.__adminActingCache.has(key)) return req.__adminActingCache.get(key);
  let account = null;
  if (require('../staff/staff-role-keys').isCustomRole(selection.role)) {
    const { CustomStaffRole } = require('../staff/custom-staff-role-model');
    const customRole = site.dbReady ? await CustomStaffRole.findOne({ key: selection.role, enabled: true }).lean() : null;
    if (customRole) account = actingTools.virtualAccount(selection, identity, { customRole, allClubIds: await activeClubIds() });
  } else if (selection.role === 'supervisor') {
    account = actingTools.virtualAccount(selection, identity, { allClubIds: await activeClubIds() });
  } else if (!actingTools.CLUB_ROLES.includes(selection.role) || (await activeClubExists(selection.clubId))) {
    account = actingTools.virtualAccount(selection, identity);
  }
  req.__adminActingCache.set(key, account);
  return account;
}

async function resolveAdminActingAccount(req, res, real) {
  const actingTools = require('./admin-acting');
  const identity = await getAdminIdentity(req, res, real);
  if (!identity) return real;
  const selection =
    req.__adminActingOverride ||
    actingTools.parseActingCookie(sessionSecret, actingTools.readCookie(req, actingTools.ACT_COOKIE), identity);
  if (!selection) return real;
  const account = await buildAdminActingAccount(req, selection, identity);
  if (!account) return real;
  req.adminActing = true;
  // Audit records name the real administrator and the role they acted as.
  req.securityActor = { email: identity.email, role: `admin:${selection.role}`.slice(0, 40) };
  return account;
}

function setAdminActingCookie(req, res, selection, identity) {
  const actingTools = require('./admin-acting');
  const value = selection ? actingTools.actingCookieValue(sessionSecret, selection, identity) : '';
  res.append('Set-Cookie', actingTools.actingCookieHeader(value, secureCookieSuffix(req)));
}

// The "My dashboards" list for the administrator: every club, committee and staff dashboard.
async function adminDashboardChoices(identity) {
  const { staffRoleAssignments } = require('../staff/staff-google-auth');
  const clubRecords = site.dbReady
    ? await Club.find({ archivedAt: null }).select('id name').lean()
    : site.clubs.filter(club => !club.archivedAt);
  const staffRecords = site.dbReady ? await ClubAccount.find({}).select('role clubId committee roleAssignments').lean() : site.clubAccounts;
  const committeesByClub = new Map();
  for (const assignment of staffRecords.flatMap(account => staffRoleAssignments(account))) {
    if (assignment.role !== 'head' || !assignment.clubId || !assignment.committee) continue;
    const list = committeesByClub.get(assignment.clubId) || [];
    if (!list.some(name => name.toLowerCase() === assignment.committee.toLowerCase())) list.push(assignment.committee);
    committeesByClub.set(
      assignment.clubId,
      list.sort((a, b) => a.localeCompare(b))
    );
  }
  let customRoles = [];
  if (site.dbReady) {
    const { CustomStaffRole } = require('../staff/custom-staff-role-model');
    customRoles = await CustomStaffRole.find({ enabled: true })
      .select('key name')
      .lean()
      .catch(() => []);
  }
  return require('./admin-acting').adminDashboardOptions({
    clubs: clubRecords,
    committeesByClub,
    customRoles,
    adminRole: identity.kind === 'staff' ? 'software_development' : 'admin'
  });
}

// The administrator's own student record (by the administrator's email), created on first need so
// registrations, QR codes and feedback work with a real student account.
async function ensureAdminStudentAccount(identity) {
  const email = String(identity?.email || '')
    .trim()
    .toLowerCase();
  if (!email || !site.dbReady) return null;
  const fields = 'email name universityId major phone sessionVersion googleSub';
  const existing = await StudentAccount.findOne({ email }).select(fields).lean();
  if (existing) return existing;
  try {
    await StudentAccount.findOneAndUpdate(
      { email },
      { $setOnInsert: { email, name: String(identity.base?.name || ROLE_NAMES.admin).slice(0, 160) } },
      { upsert: true, new: true, runValidators: true }
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
  return StudentAccount.findOne({ email }).select(fields).lean();
}

async function adminStudentAccountFromRequest(req, res) {
  const identity = await adminIdentityFromRequest(req, res);
  return identity ? ensureAdminStudentAccount(identity) : null;
}

module.exports = {
  resolveAdminActingAccount,
  adminIdentityFromRequest,
  firstActiveClubId,
  adminStudentAccountFromRequest,
  activeClubExists,
  buildAdminActingAccount,
  setAdminActingCookie,
  adminDashboardChoices,
  ensureAdminStudentAccount
};
