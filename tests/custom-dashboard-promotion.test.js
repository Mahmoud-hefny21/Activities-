const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const test = require('node:test');
const auth = require('../services/staff/staff-google-auth');

const role = 'custom_activities';
const student = { email: 'student@miuegypt.edu.eg', googleSub: 'verified-student' };
const assignment = { role, clubId: 0, committee: '', assignedClubIds: [] };
const staff = { ...student, _id: 'staff-one', role, clubId: 0, roleAssignments: [assignment], customRoles: [{ key: role, enabled: true }] };

test('a verified student only discovers their own enabled staff assignments', async () => {
  let queried = 0;
  const model = { findOne: () => ({ lean: async () => { queried++; return staff; } }) };
  assert.equal(await auth.findStaffForVerifiedStudent(model, { email: student.email }), null);
  assert.equal(queried, 0);
  assert.equal(await auth.findStaffForVerifiedStudent(model, { ...student, googleSub: 'other' }), null);
  assert.equal(await auth.findStaffForVerifiedStudent(model, student, async () => null), null);
  assert.equal(await auth.findStaffForVerifiedStudent(model, student, async value => value), staff);
});

test('opening an assigned custom dashboard establishes staff access for the already signed-in student', async () => {
  const source = fs.readFileSync(require.resolve('../server'), 'utf8');
  const start = source.indexOf('async function selectCustomDashboardForRequest(');
  const end = source.indexOf("require('./services/staff/custom-staff-role-routes').register", start);
  assert.ok(start >= 0 && end > start);
  const cookies = [];
  const context = vm.createContext({
    require: () => ({ ...auth, findStaffForVerifiedStudent: (model, account) => auth.findStaffForVerifiedStudent(model, account, async value => value) }),
    getClubAccountFromRequest: async () => null,
    getStudentCookieAccount: async req => req.student,
    setClubSessionCookie: (_req, _res, account, selected) => cookies.push([account.email, selected.role]),
    ClubAccount: { findOne: filter => ({ lean: async () => filter.email === staff.email ? staff : null }) }
  });
  vm.runInContext(source.slice(start, end), context);
  const denied = { student };
  await context.selectCustomDashboardForRequest(denied, {}, 'custom_other');
  assert.equal(denied.verifiedDashboardAccount, undefined);
  assert.equal(cookies.length, 0);
  const allowed = { student };
  await context.selectCustomDashboardForRequest(allowed, {}, role);
  assert.equal(allowed.verifiedDashboardAccount.role, role);
  assert.deepEqual(cookies, [[student.email, role]]);
});

test('an admin session does not block a custom dashboard the same person selected', async () => {
  const { registerCustomStaffRoleRoutes } = require('../services/staff/custom-staff-role-routes');
  const routes = {};
  const app = { get: (path, ...handlers) => { routes[path] = handlers.at(-1); }, post() {}, put() {}, delete() {} };
  const custom = { email: 'student@miuegypt.edu.eg', role, assignments: [assignment], customRoles: [{ key: role, enabled: true, name: 'Team', modules: [] }], admin: false };
  registerCustomStaffRoleRoutes(app, {
    sendHttpErrorPage: (res, status) => { res.statusCode = status; },
    service: { stagesOf: async () => [] }, engine: {}, ready: async () => true, sameOrigin: () => true, requireAdmin: () => {},
    actorFor: async () => ({ admin: true, email: custom.email, assignments: [{ role: 'admin' }] }),
    dashboardActorFor: async () => custom
  });
  const res = { set() {}, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; } };
  await routes['/api/custom-dashboard/:key']({ path: '/api/custom-dashboard/' + role, params: { key: role }, query: {}, method: 'GET' }, res);
  assert.equal(res.statusCode, undefined);
  assert.equal(res.body.key, role);
});
