// Who may open each staff page. Typing another role's page address must not open it: the server answers
// with "access denied" before the page loads (the page's API calls check the role again).
// The administrator (miu_admin or a Software Development assignment) opens every page and is not checked here.
const { headPermissions } = require('../clubs/head-permissions');
const { isItCommittee, isMediaHead } = require('../clubs/committee-match');
const isItHead = role => role.role === 'head' && isItCommittee(role.committee);
const given =
  (...keys) =>
  role =>
    role.role === 'head' && keys.some(key => role.permissions?.includes(key));
const anyOf =
  (...names) =>
  role =>
    names.includes(role.role);

const ROLE_DASHBOARDS = {
  '/dashboards/dean-dashboard.html': anyOf('dean'),
  '/dashboards/pr-dashboard.html': anyOf('pr'),
  '/dashboards/sso-dashboard.html': anyOf('sso'),
  '/dashboards/security-dashboard.html': anyOf('security'),
  '/dashboards/english-dashboard.html': anyOf('english'),
  '/dashboards/supervisor-dashboard.html': anyOf('supervisor'),
  '/dashboards/miu-events-dashboard.html': anyOf('miu_events'),
  '/pages/event-reports.html': role => anyOf('president', 'vice_president', 'supervisor')(role) || given('events')(role),
  '/pages/post-event-reports.html': role =>
    anyOf('president', 'vice_president', 'supervisor', 'pr', 'english', 'dean')(role) || isMediaHead(role) || given('events')(role),
  '/pages/report-downloads.html': role =>
    anyOf('president', 'vice_president', 'supervisor', 'pr', 'sso', 'dean', 'miu_events')(role) ||
    isItHead(role) ||
    given('events', 'attendance')(role),
  // Everyone else who scans was given one event: the server looks up that task (mayScanAnEvent in page-guards.js).
  '/pages/attendance-scanner.html': role =>
    anyOf('software_development', 'president', 'vice_president', 'supervisor', 'pr', 'sso', 'dean', 'miu_events')(role) ||
    isItHead(role) ||
    given('attendance')(role),
  // Club content forms: the club's president, vice president and committee heads (each API narrows it further).
  '/pages/club-content.html': anyOf('president', 'vice_president', 'head'),
  '/pages/year-plan.html': role => anyOf('president', 'vice_president')(role) || given('events')(role),
  '/pages/event-form.html': anyOf('president', 'vice_president', 'head'),
  '/pages/feed-form.html': anyOf('president', 'vice_president', 'head'),
  '/pages/booth-form.html': anyOf('president', 'vice_president', 'head'),
  '/pages/sponsor-form.html': anyOf('president', 'vice_president', 'head'),
  '/pages/entry-permit-form.html': role => anyOf('president', 'vice_president')(role) || given('entry_permits')(role)
};

// The rule for a page, or null when the page is not a staff page.
function pageRule(path, query = {}) {
  if (Object.hasOwn(ROLE_DASHBOARDS, path)) return ROLE_DASHBOARDS[path];
  if (path === '/dashboards/custom-role.html') {
    const wanted = String(query.role || '');
    return role => Boolean(wanted) && role.role === wanted;
  }
  return null;
}

// Every role the signed-in account holds (its current one and every assignment), so a person with
// several roles can open any of their own dashboards.
function heldRoles(account, assignments = []) {
  if (!account) return [];
  return [
    { role: account.role, committee: account.committee || '', permissions: headPermissions(account) },
    ...assignments.map(item => ({ role: item.role, committee: item.committee || '', permissions: item.permissions || [] }))
  ].filter(item => item.role);
}

// true: open it; false: deny; null: not a staff page.
function canOpenPage(path, query, roles) {
  const rule = pageRule(path, query);
  if (!rule) return null;
  return roles.some(rule);
}

module.exports = { pageRule, heldRoles, canOpenPage };
