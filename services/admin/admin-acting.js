// The site administrator (the miu_admin session, or a staff account that holds a Software Development
// assignment) may open every dashboard and act as any role. The chosen role is kept in its own signed
// cookie (miu_act) that only counts next to a valid administrator identity: it is bound to that
// identity's email and session version, so logging out or a revoked session ends it too.
// getClubAccountFromRequest turns the choice into a virtual staff account, so every existing guard and
// scope check runs unchanged, while audit records keep the real administrator's email.
const crypto = require('node:crypto');
const { STAFF_ROLE_LABELS, staffRoleAssignments, staffRoute } = require('../staff/staff-google-auth');
const { isCustomRole, customDashboardUrl } = require('../staff/staff-role-keys');

const ACT_COOKIE = 'miu_act';
const ACT_TYPE = 'x2';
const ACT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const CLUB_ROLES = ['president', 'vice_president', 'head'];
const SINGLE_ROLES = ['supervisor', 'dean', 'pr', 'sso', 'security', 'english', 'miu_events'];
const ACTABLE_ROLES = [...CLUB_ROLES, ...SINGLE_ROLES];

// Signed values carry a type and version, and the HMAC input names the type, so a value of one kind can
// never be accepted as another (L2 of the security audit).
function signTyped(secret, type, payload) {
  return crypto.createHmac('sha256', secret).update(`${type}|${payload}`).digest('hex');
}
function verifyTyped(secret, type, payload, signature) {
  if (!/^[a-f0-9]{64}$/.test(signature || '')) return false;
  const expected = signTyped(secret, type, payload);
  return crypto.timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(expected, 'hex'));
}

const readCookie = (req, name) => {
  const prefix = `${name}=`;
  return (
    String(req?.headers?.cookie || '')
      .split(';')
      .map(part => part.trim())
      .find(part => part.startsWith(prefix))
      ?.slice(prefix.length) || ''
  );
};

const hasSoftwareDevelopment = account =>
  Boolean(account) &&
  (account.role === 'software_development' || staffRoleAssignments(account).some(item => item.role === 'software_development'));

// A role choice is only ever a role, a club and a committee. Anything else is rejected.
function normalizeSelection(value) {
  if (!value || typeof value !== 'object') return null;
  const role = String(value.role || '');
  if (!ACTABLE_ROLES.includes(role) && !isCustomRole(role)) return null;
  const clubId = Number(value.clubId || 0);
  if (!Number.isSafeInteger(clubId) || clubId < 0) return null;
  const committee = String(value.committee || '')
    .trim()
    .slice(0, 100);
  if (CLUB_ROLES.includes(role)) {
    if (clubId < 1) return null;
    if (role === 'head' && !committee) return null;
    return { role, clubId, committee: role === 'head' ? committee : '' };
  }
  return { role, clubId: 0, committee: '' };
}

function actingCookieValue(secret, selection, identity, now = Date.now()) {
  const normalized = normalizeSelection(selection);
  if (!normalized || !identity?.email) return '';
  const payload = [
    normalized.role,
    normalized.clubId,
    Buffer.from(normalized.committee).toString('base64url'),
    Buffer.from(String(identity.email).toLowerCase()).toString('base64url'),
    Number(identity.version) || 0,
    now + ACT_TTL_MS
  ].join('.');
  return `${ACT_TYPE}.${payload}.${signTyped(secret, 'admin-acting:v2', payload)}`;
}

// Returns the signed choice only when it was issued to this same administrator identity and version.
function parseActingCookie(secret, value, identity, now = Date.now()) {
  const parts = String(value || '').split('.');
  if (parts.length !== 8 || parts[0] !== ACT_TYPE || !identity?.email) return null;
  const [, role, clubIdText, committeeText, emailText, versionText, expiresText, signature] = parts;
  if (
    !/^[a-z_]{2,40}$/.test(role) ||
    !/^\d{1,12}$/.test(clubIdText) ||
    !/^\d{1,12}$/.test(versionText) ||
    !/^\d{1,16}$/.test(expiresText) ||
    Number(expiresText) < now
  )
    return null;
  const payload = parts.slice(1, 7).join('.');
  if (!verifyTyped(secret, 'admin-acting:v2', payload, signature)) return null;
  let committee, email;
  try {
    committee = Buffer.from(committeeText, 'base64url').toString('utf8');
    email = Buffer.from(emailText, 'base64url').toString('utf8').toLowerCase();
  } catch {
    return null;
  }
  if (email !== String(identity.email).toLowerCase() || Number(versionText) !== (Number(identity.version) || 0)) return null;
  return normalizeSelection({ role, clubId: Number(clubIdText), committee });
}

function actingCookieHeader(value, secureSuffix = '') {
  return `${ACT_COOKIE}=${value}; Max-Age=${value ? ACT_TTL_MS / 1000 : 0}; HttpOnly; SameSite=Strict; Path=/;${secureSuffix}`;
}

// The account every guard sees while the administrator acts as a role. The email stays the
// administrator's own, so records written in this role name the real person.
function virtualAccount(selection, identity, { allClubIds = [], customRole = null } = {}) {
  const base = identity.base || null;
  const assignment = {
    role: selection.role,
    clubId: selection.clubId,
    committee: selection.committee,
    assignedClubIds:
      selection.role === 'supervisor' || isCustomRole(selection.role)
        ? [...new Set(allClubIds.map(Number).filter(id => Number.isSafeInteger(id) && id > 0))]
        : []
  };
  return {
    _id: base?._id || `site-admin:${identity.email}`,
    email: identity.email,
    name: base?.name || STAFF_ROLE_LABELS.admin,
    ...(base?.googleSub ? { googleSub: base.googleSub } : {}),
    sessionVersion: Number(base?.sessionVersion) || 0,
    ...assignment,
    roleAssignments: [assignment],
    ...(customRole ? { customRoles: [customRole] } : {}),
    adminActing: true,
    adminIdentity: { kind: identity.kind, email: identity.email }
  };
}

// Every dashboard the administrator can open, in the shape of getStaffDashboardOptions, so the existing
// "My dashboards" menu shows them without new markup.
function adminDashboardOptions({ clubs = [], committeesByClub = new Map(), customRoles = [], adminRole = 'admin' } = {}) {
  const options = [{ role: adminRole, clubId: 0, committee: '', label: 'Admin Dashboard', href: '/admin', clubName: '' }];
  const ordered = [...clubs]
    .filter(club => Number(club?.id) > 0)
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')) || a.id - b.id);
  for (const club of ordered) {
    const clubId = Number(club.id);
    options.push({
      role: 'president',
      clubId,
      committee: '',
      label: STAFF_ROLE_LABELS.president,
      href: staffRoute('president'),
      clubName: club.name || ''
    });
    options.push({
      role: 'vice_president',
      clubId,
      committee: '',
      label: STAFF_ROLE_LABELS.vice_president,
      href: staffRoute('vice_president'),
      clubName: club.name || ''
    });
    for (const committee of committeesByClub.get(clubId) || []) {
      options.push({ role: 'head', clubId, committee, label: STAFF_ROLE_LABELS.head, href: staffRoute('head'), clubName: club.name || '' });
    }
  }
  for (const role of SINGLE_ROLES)
    options.push({ role, clubId: 0, committee: '', label: STAFF_ROLE_LABELS[role], href: staffRoute(role), clubName: '' });
  for (const custom of customRoles) {
    if (isCustomRole(custom?.key))
      options.push({
        role: custom.key,
        clubId: 0,
        committee: '',
        label: custom.name || custom.key,
        href: customDashboardUrl(custom.key),
        clubName: ''
      });
  }
  return options;
}

// Pages that belong to one family of roles. Opening one as the administrator switches to a fitting role
// when the current one cannot use the page, so no page ends in "use your assigned dashboard".
const PAGE_ROLES = {
  '/dashboards/dean-dashboard.html': 'dean',
  '/dashboards/pr-dashboard.html': 'pr',
  '/dashboards/sso-dashboard.html': 'sso',
  '/dashboards/security-dashboard.html': 'security',
  '/dashboards/english-dashboard.html': 'english',
  '/dashboards/supervisor-dashboard.html': 'supervisor',
  '/dashboards/miu-events-dashboard.html': 'miu_events'
};
function pageRoleFamily(path, query = {}) {
  if (Object.hasOwn(PAGE_ROLES, path)) {
    const role = PAGE_ROLES[path];
    return { accepts: account => account?.role === role, selection: async () => ({ role, clubId: 0, committee: '' }) };
  }
  if (path === '/club-dashboard' || path === '/speaker-request.html') {
    const wanted = Number(query.club);
    return {
      accepts: account =>
        CLUB_ROLES.includes(account?.role) &&
        Number(account?.clubId) > 0 &&
        (!(Number.isSafeInteger(wanted) && wanted > 0) || Number(account.clubId) === wanted),
      selection: async ({ firstClubId, clubExists }) => {
        const clubId = Number.isSafeInteger(wanted) && wanted > 0 && (await clubExists(wanted)) ? wanted : await firstClubId();
        return clubId ? { role: 'president', clubId, committee: '' } : null;
      }
    };
  }
  if (path === '/pages/event-reports.html') {
    return {
      accepts: account => ['president', 'vice_president', 'supervisor'].includes(account?.role),
      selection: async () => ({ role: 'supervisor', clubId: 0, committee: '' })
    };
  }
  if (path === '/dashboards/custom-role.html' && isCustomRole(query.role)) {
    return { accepts: account => account?.role === query.role, selection: async () => ({ role: query.role, clubId: 0, committee: '' }) };
  }
  return null;
}

module.exports = {
  ACT_COOKIE,
  ACTABLE_ROLES,
  CLUB_ROLES,
  SINGLE_ROLES,
  signTyped,
  verifyTyped,
  readCookie,
  hasSoftwareDevelopment,
  normalizeSelection,
  actingCookieValue,
  parseActingCookie,
  actingCookieHeader,
  virtualAccount,
  adminDashboardOptions,
  pageRoleFamily
};
