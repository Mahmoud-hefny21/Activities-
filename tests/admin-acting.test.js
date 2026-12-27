// The administrator may act as any role (signed miu_act choice); nobody else gains anything.
const test = require('node:test');
const { serverSource, serverPart } = require('./helpers/server-source');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const crypto = require('node:crypto');
const express = require('express');
const acting = require('../services/admin/admin-acting');
const { jsonBodyLimits, acceptsLargeJson } = require('../services/security/json-body-limits');

const source = serverSource();
const slice = (from, to) => {
  const start = source.indexOf(from);
  assert.ok(start >= 0, `missing ${from}`);
  const end = source.indexOf(to, start);
  assert.ok(end > start, `missing ${to}`);
  return source.slice(start, end);
};
const SECRET = 'admin-acting-test-secret';
const ADMIN = 'admin@example.test';

const chain = value => {
  const promise = Promise.resolve(value);
  promise.lean = () => promise;
  promise.select = () => promise;
  promise.sort = () => promise;
  return promise;
};
const matches = (row, filter = {}) =>
  Object.entries(filter).every(([key, value]) => (value === null ? row[key] == null : row[key] === value));
function model(rows) {
  return {
    rows,
    findOne: filter => chain(rows.find(row => matches(row, filter)) || null),
    find: filter => chain(rows.filter(row => matches(row, filter))),
    exists: filter => chain(rows.some(row => matches(row, filter)) ? { _id: 1 } : null),
    findOneAndUpdate: async (filter, update) => {
      let row = rows.find(item => matches(item, filter));
      if (!row) {
        row = { _id: 'new-' + rows.length, sessionVersion: 0, ...update.$setOnInsert };
        rows.push(row);
      }
      return row;
    },
    updateOne: async () => ({ matchedCount: 1 })
  };
}

function harness() {
  const staff = [
    { _id: 'p1', email: 'president@example.test', clubId: 1, role: 'president', committee: '', sessionVersion: 0 },
    { _id: 'h1', email: 'head@example.test', clubId: 1, role: 'head', committee: 'IT', sessionVersion: 0 },
    { _id: 'sv', email: 'advisor@example.test', clubId: 0, role: 'supervisor', assignedClubIds: [1], sessionVersion: 0 },
    {
      _id: 'sd',
      email: 'dev@example.test',
      clubId: 1,
      role: 'president',
      sessionVersion: 2,
      roleAssignments: [
        { role: 'president', clubId: 1, committee: '', assignedClubIds: [] },
        { role: 'software_development', clubId: 0, committee: '', assignedClubIds: [] }
      ]
    },
    { _id: 'rt', email: 'root@example.test', clubId: 0, role: 'software_development', sessionVersion: 0 }
  ];
  const customRoles = [
    { key: 'custom_activities', name: 'Activities team', enabled: true, scope: 'clubs', permissions: [], modules: ['requests'] }
  ];
  const context = {
    crypto,
    Buffer,
    Date,
    console,
    sessionSecret: SECRET,
    dbReady: true,
    clubAccounts: [],
    clubs: [
      { id: 1, name: 'Alpha' },
      { id: 2, name: 'Beta' },
      { id: 3, name: 'Gone', archivedAt: new Date() }
    ],
    adminAuthState: { sessionVersion: 0 },
    getConfiguredAdminEmail: () => ADMIN,
    ensureReady: async () => {},
    secureCookieSuffix: () => '',
    persistence: { connection: { readyState: 1 } },
    readAdminSessionData: require('../services/admin/admin-session-read').readAdminSessionData,
    ClubAccount: model(staff),
    Club: model([
      { id: 1, name: 'Alpha', archivedAt: null },
      { id: 2, name: 'Beta', archivedAt: null }
    ]),
    StudentAccount: model([]),
    reverseAttendanceService: { bindDevice: async () => {} },
    getStudentAccountFromRequest: async () => null,
    isSameOriginRequest: () => true,
    setStudentSessionCookie: (req, res) => res.append('Set-Cookie', 'miu_student=s2.fixture'),
    require: name => {
      if (name === './services/staff/custom-staff-role-model') return { CustomStaffRole: model(customRoles) };
      return require(name.startsWith('./') ? '.' + name : name);
    }
  };
  context.loadAdminAuthState = async () => context.adminAuthState;
  context.ROLE_NAMES = require('../services/staff/role-names.json');
  context.pageAccess = require('../services/staff/page-access');
  vm.createContext(context);
  vm.runInContext(
    serverPart(
      'function createAdminSession(',
      'async function isSoftwareDevelopmentSession(',
      'async function isAdminSessionValid(',
      'async function isMiuAdminCookieValid('
    ),
    context
  );
  vm.runInContext(
    serverPart(
      'function createClubSession(',
      'function getInterviewFormScope(',
      'function getInterviewFormSections(',
      'async function getSignedClubAccountFromRequest(',
      'async function loadMissingClubs(',
      'const withLoadedClub =',
      'async function getClubAccountFromRequest('
    ),
    context
  );
  vm.runInContext(
    serverPart(
      'function setClubSessionCookie(',
      'function getStaffDashboardOptions(',
      'async function staffDashboardOptionsWithNames(',
      'async function getAdminIdentity(',
      'async function adminIdentityFromRequest(',
      'async function activeClubIds(',
      'async function activeClubExists(',
      'async function firstActiveClubId(',
      'async function buildAdminActingAccount(',
      'async function resolveAdminActingAccount(',
      'function setAdminActingCookie(',
      'async function adminDashboardChoices(',
      'async function ensureAdminStudentAccount(',
      'async function adminStudentAccountFromRequest(',
      'async function adminClubFallbackAccount(',
      'async function requireClubAuth('
    ),
    context
  );
  vm.runInContext(slice('async function getStudentCookieAccount(', 'async function requireStudentAuth'), context);
  vm.runInContext(serverPart('async function requireStudentAuth('), context);
  let switchHandler;
  context.app = {
    post: (_path, handler) => {
      switchHandler = handler;
    }
  };
  vm.runInContext(serverPart("app.post('/api/club-auth/switch-dashboard'", 'async function switchAdminDashboard('), context);
  let accountSessionHandler;
  context.app.get = (_path, handler) => {
    accountSessionHandler = handler;
  };
  vm.runInContext(slice("app.get('/api/site/account-session',", "app.get('/api/notifications/config',"), context);
  vm.runInContext(slice('async function workflowActor(', 'const dynamicWorkflowEngine'), context);
  const cookie = (...values) => ({ headers: { cookie: values.filter(Boolean).join('; ') } });
  const adminCookie = () => 'miu_admin=' + context.createAdminSession();
  const clubCookie = (email, assignment) =>
    'miu_club=' +
    context.createClubSession(
      staff.find(item => item.email === email),
      assignment
    );
  const act = (selection, email = ADMIN, version = 0) => 'miu_act=' + acting.actingCookieValue(SECRET, selection, { email, version });
  const response = () => ({
    code: 200,
    cookies: [],
    body: null,
    headersSent: false,
    append(_name, value) {
      this.cookies.push(value);
    },
    setHeader(_name, value) {
      this.cookies.push(...[].concat(value));
    },
    status(code) {
      this.code = code;
      return this;
    },
    json(value) {
      this.body = value;
      return this;
    }
  });
  const switchTo = async (req, body) => {
    const res = response();
    await switchHandler({ ...req, body }, res);
    return res;
  };
  const accountSession = async req => {
    const res = response();
    await accountSessionHandler(req, res);
    return res.body;
  };
  return { context, staff, cookie, adminCookie, clubCookie, act, response, switchTo, accountSession };
}

test('acting cookies round-trip only for the same administrator and version, and reject tampering, expiry and bad roles', () => {
  const identity = { email: ADMIN, version: 3 };
  const value = acting.actingCookieValue(SECRET, { role: 'head', clubId: 4, committee: 'IT' }, identity);
  assert.match(value, /^x2\./);
  assert.deepEqual(acting.parseActingCookie(SECRET, value, identity), { role: 'head', clubId: 4, committee: 'IT' });
  assert.equal(acting.parseActingCookie(SECRET, value, { email: 'other@example.test', version: 3 }), null);
  assert.equal(acting.parseActingCookie(SECRET, value, { email: ADMIN, version: 4 }), null);
  assert.equal(acting.parseActingCookie('another-secret', value, identity), null);
  assert.equal(acting.parseActingCookie(SECRET, value.replace('.head.', '.dean.'), identity), null);
  assert.equal(acting.parseActingCookie(SECRET, value, identity, Date.now() + 31 * 24 * 60 * 60 * 1000), null);
  for (const role of ['software_development', 'admin', 'student', 'owner']) assert.equal(acting.normalizeSelection({ role }), null);
  assert.equal(acting.normalizeSelection({ role: 'president', clubId: 0 }), null);
  assert.equal(acting.normalizeSelection({ role: 'head', clubId: 1 }), null);
  assert.deepEqual(acting.normalizeSelection({ role: 'dean', clubId: 9, committee: 'x' }), { role: 'dean', clubId: 0, committee: '' });
});

test('the administrator dashboard list holds every club, committee, staff and custom dashboard', () => {
  const list = acting.adminDashboardOptions({
    clubs: [
      { id: 2, name: 'Beta' },
      { id: 1, name: 'Alpha' }
    ],
    committeesByClub: new Map([[1, ['IT', 'PR']]]),
    customRoles: [{ key: 'custom_activities', name: 'Activities team' }]
  });
  assert.deepEqual(
    list.map(item => [item.role, item.clubId, item.committee]),
    [
      ['admin', 0, ''],
      ['president', 1, ''],
      ['vice_president', 1, ''],
      ['head', 1, 'IT'],
      ['head', 1, 'PR'],
      ['president', 2, ''],
      ['vice_president', 2, ''],
      ['supervisor', 0, ''],
      ['dean', 0, ''],
      ['pr', 0, ''],
      ['sso', 0, ''],
      ['security', 0, ''],
      ['english', 0, ''],
      ['miu_events', 0, ''],
      ['custom_activities', 0, '']
    ]
  );
  assert.equal(list.at(-1).href, '/dashboards/custom-role.html?role=custom_activities');
});

test('the global administrator acts as the chosen role and audit records keep the real administrator', async () => {
  const h = harness();
  const req = h.cookie(h.adminCookie(), h.act({ role: 'president', clubId: 2 }));
  const account = await h.context.getClubAccountFromRequest(req);
  assert.equal(account.role, 'president');
  assert.equal(account.clubId, 2);
  assert.equal(account.email, ADMIN);
  assert.equal(account.adminActing, true);
  assert.deepEqual({ ...req.securityActor }, { email: ADMIN, role: 'admin:president' });
  const supervisor = await h.context.getClubAccountFromRequest(h.cookie(h.adminCookie(), h.act({ role: 'supervisor' })));
  assert.deepEqual(supervisor.assignedClubIds, [1, 2]);
  const custom = await h.context.getClubAccountFromRequest(h.cookie(h.adminCookie(), h.act({ role: 'custom_activities' })));
  assert.equal(custom.customRoles[0].key, 'custom_activities');
  assert.equal(await h.context.getClubAccountFromRequest(h.cookie(h.adminCookie(), h.act({ role: 'custom_missing' }))), null);
  assert.equal(await h.context.getClubAccountFromRequest(h.cookie(h.adminCookie(), h.act({ role: 'president', clubId: 3 }))), null);
});

test('club routes open for the administrator without a chosen role, as a president of the first club', async () => {
  const h = harness();
  const req = h.cookie(h.adminCookie());
  let passed = false;
  await h.context.requireClubAuth(req, h.response(), () => {
    passed = true;
  });
  assert.equal(passed, true);
  assert.equal(req.clubAccount.role, 'president');
  assert.equal(req.clubAccount.clubId, 1);
  assert.equal(req.clubAccount.email, ADMIN);
});

test('a Software Development assignment is an administrator whichever dashboard is selected', async () => {
  const h = harness();
  const club = h.clubCookie('dev@example.test', { role: 'president', clubId: 1 });
  assert.equal(await h.context.isAdminSessionValid(h.cookie(club)), true);
  const dean = await h.context.getClubAccountFromRequest(h.cookie(club, h.act({ role: 'dean' }, 'dev@example.test', 2)));
  assert.equal(dean.role, 'dean');
  assert.equal(dean.email, 'dev@example.test');
  assert.equal(await h.context.isAdminSessionValid(h.cookie(club, h.act({ role: 'dean' }, 'dev@example.test', 2))), true);
  // A choice signed for the global administrator does not carry over to the developer account.
  assert.equal((await h.context.getClubAccountFromRequest(h.cookie(club, h.act({ role: 'dean' })))).role, 'president');
});

test('student actions pass for the administrator with its own student record, never the staff-session note', async () => {
  const h = harness();
  const req = h.cookie(h.adminCookie());
  const res = h.response();
  let passed = false;
  await h.context.requireStudentAuth(req, res, () => {
    passed = true;
  });
  assert.equal(passed, true);
  assert.equal(req.studentAccount.email, ADMIN);
  assert.equal(h.context.StudentAccount.rows.length, 1);
  await h.context.requireStudentAuth(h.cookie(h.adminCookie()), h.response(), () => {});
  assert.equal(h.context.StudentAccount.rows.length, 1, 'the record is created once');
  const staffRes = h.response();
  await h.context.requireStudentAuth(h.cookie(h.clubCookie('president@example.test')), staffRes, () =>
    assert.fail('staff is not a student')
  );
  assert.equal(staffRes.body.code, 'STUDENT_SESSION_REQUIRED');
});

test('the administrator switches to any existing dashboard; unknown clubs and committees are refused', async () => {
  const h = harness();
  const head = await h.switchTo(h.cookie(h.adminCookie()), { role: 'head', clubId: 1, committee: 'IT' });
  assert.equal(head.body.redirect, '/club-dashboard');
  const value = head.cookies.find(item => item.startsWith('miu_act=')).split(';')[0];
  const account = await h.context.getClubAccountFromRequest(h.cookie(h.adminCookie(), value));
  assert.equal(account.role, 'head');
  assert.equal(account.committee, 'IT');
  assert.equal((await h.switchTo(h.cookie(h.adminCookie()), { role: 'head', clubId: 1, committee: 'Ghost' })).code, 403);
  assert.equal((await h.switchTo(h.cookie(h.adminCookie()), { role: 'president', clubId: 99 })).code, 403);
  const back = await h.switchTo(h.cookie(h.adminCookie(), value), { role: 'admin' });
  assert.equal(back.body.redirect, '/admin');
  assert.match(back.cookies.join('\n'), /miu_act=; Max-Age=0/);
  assert.match(back.cookies.join('\n'), /miu_student=; Max-Age=0/);
  const student = await h.switchTo(h.cookie(h.adminCookie()), { role: 'student' });
  assert.equal(student.body.redirect, '/?myForms=1');
  const vice = await h.switchTo(h.cookie(h.clubCookie('dev@example.test')), { role: 'vice_president', clubId: 2 });
  assert.equal(vice.body.role, 'vice_president');
});

test('opening a club dashboard for a different club selects the requested club', async () => {
  const family = acting.pageRoleFamily('/club-dashboard', { club: '2' });
  assert.equal(family.accepts({ role: 'president', clubId: 1 }), false);
  assert.equal(family.accepts({ role: 'vice_president', clubId: 2 }), true);
  assert.deepEqual(await family.selection({ clubExists: async id => id === 2 }), { role: 'president', clubId: 2, committee: '' });
});

test('both administrator sign-ins advertise student access before a student record exists', async () => {
  const h = harness();
  assert.equal((await h.accountSession(h.cookie(h.adminCookie()))).hasStudentDashboard, true);
  assert.equal((await h.accountSession(h.cookie(h.clubCookie('dev@example.test')))).hasStudentDashboard, true);
  assert.equal((await h.accountSession(h.cookie(h.clubCookie('president@example.test')))).hasStudentDashboard, false);
  assert.equal(h.context.StudentAccount.rows.length, 0);
});

test('workflow administrator actions retain the signed-in developer email', async () => {
  const h = harness();
  const req = h.cookie(h.clubCookie('dev@example.test'), h.act({ role: 'dean' }, 'dev@example.test', 2));
  const actor = await h.context.workflowActor(req);
  assert.equal(actor.admin, true);
  assert.equal(actor.email, 'dev@example.test');
  assert.equal((await h.context.workflowActor(h.cookie(h.adminCookie()))).email, ADMIN);
});

test("an administrator acting as a club president sees workflows with only that club's scope", async () => {
  const h = harness();
  const actor = await h.context.workflowActor(h.cookie(h.adminCookie(), h.act({ role: 'president', clubId: 2 })));
  assert.equal(actor.admin, false);
  assert.equal(actor.role, 'president');
  assert.deepEqual(
    actor.assignments.map(item => [item.role, Number(item.clubId)]),
    [['president', 2]]
  );
});

test('presidents, heads, advisors and students gain nothing from acting choices or the switcher', async () => {
  const h = harness();
  const forged = h.act({ role: 'dean' }, 'president@example.test');
  const president = await h.context.getClubAccountFromRequest(
    h.cookie(h.clubCookie('president@example.test'), forged, h.act({ role: 'dean' }))
  );
  assert.equal(president.role, 'president');
  assert.equal(president.adminActing, undefined);
  assert.equal(await h.context.isAdminSessionValid(h.cookie(h.clubCookie('president@example.test'), forged)), false);
  assert.equal((await h.switchTo(h.cookie(h.clubCookie('president@example.test')), { role: 'president', clubId: 2 })).code, 403);
  assert.equal((await h.switchTo(h.cookie(h.clubCookie('head@example.test')), { role: 'head', clubId: 1, committee: 'PR' })).code, 403);
  assert.equal((await h.switchTo(h.cookie(h.clubCookie('advisor@example.test')), { role: 'dean' })).code, 403);
  assert.equal((await h.switchTo(h.cookie('miu_student=s2.someone'), { role: 'president', clubId: 1 })).code, 401);
  const advisorReq = h.cookie(h.clubCookie('advisor@example.test'), h.act({ role: 'president', clubId: 1 }));
  const res = h.response();
  await h.context.requireClubAuth(advisorReq, res, () => assert.fail('advisors stay out of club routes'));
  assert.equal(res.code, 403);
  // An acting choice without any session is nothing.
  assert.equal(await h.context.getClubAccountFromRequest(h.cookie(h.act({ role: 'dean' }))), null);
});

test('forged or tampered administrator cookies are rejected, and revocation ends acting', async () => {
  const h = harness();
  const choice = h.act({ role: 'dean' });
  const [type, expires, version, signature] = h.context.createAdminSession().split('.');
  const tampered = `miu_admin=${type}.${Number(expires) + 1000}.${version}.${signature}`;
  assert.equal(await h.context.getClubAccountFromRequest(h.cookie(tampered, choice)), null);
  assert.equal(await h.context.getClubAccountFromRequest(h.cookie('miu_admin=a2.9999999999999.0.' + 'f'.repeat(64), choice)), null);
  const tamperedChoice = choice.replace('.dean.', '.pr.');
  assert.equal(await h.context.getClubAccountFromRequest(h.cookie(h.adminCookie(), tamperedChoice)), null);
  const before = h.adminCookie();
  assert.equal((await h.context.getClubAccountFromRequest(h.cookie(before, choice))).role, 'dean');
  h.context.adminAuthState.sessionVersion = 1; // logout / password change
  assert.equal(await h.context.getClubAccountFromRequest(h.cookie(before, choice)), null);
  assert.equal(
    await h.context.getClubAccountFromRequest(h.cookie(h.adminCookie(), choice)),
    null,
    'old choice is bound to the old version'
  );
  h.staff.find(item => item.email === 'dev@example.test').sessionVersion = 3;
  const devChoice = h.act({ role: 'dean' }, 'dev@example.test', 2);
  const oldDev =
    'miu_club=c2.' + ['1', Buffer.from('dev@example.test').toString('base64url'), 'president', Date.now() + 1000, '2'].join('.');
  assert.equal(await h.context.getClubAccountFromRequest(h.cookie(oldDev + '.' + 'a'.repeat(64), devChoice)), null);
});

test('L2: typed values cannot be swapped and legacy club/admin shapes that overlap other values are refused', async () => {
  const h = harness();
  const president = h.staff[0];
  const legacy = payload => `${payload}.${crypto.createHmac('sha256', SECRET).update(payload).digest('hex')}`;
  const expires = Date.now() + 60000;
  // The old 3-part club cookie had the shape of an attendance scan proof: it is refused now.
  assert.equal(await h.context.getClubAccountFromRequest(h.cookie('miu_club=' + legacy(`1.${expires}`))), null);
  assert.equal(
    await h.context.getClubAccountFromRequest(
      h.cookie('miu_club=' + legacy(`1.${Buffer.from(president.email).toString('base64url')}.${expires}`))
    ),
    null
  );
  // Current unprefixed 5-part cookies still work until they expire.
  assert.equal(
    (
      await h.context.getClubAccountFromRequest(
        h.cookie('miu_club=' + legacy(`1.${Buffer.from(president.email).toString('base64url')}.${expires}.0`))
      )
    ).email,
    president.email
  );
  assert.equal(await h.context.isMiuAdminCookieValid(h.cookie('miu_admin=' + legacy(String(expires)))), false, 'old 2-part admin value');
  assert.equal(await h.context.isMiuAdminCookieValid(h.cookie('miu_admin=' + legacy(`${expires}.0`))), true, 'current 3-part admin value');
  // A new club value signed for one type is not valid as another.
  const club = h.context.createClubSession(president);
  assert.match(club, /^c2\./);
  assert.equal(await h.context.isMiuAdminCookieValid(h.cookie('miu_admin=a2.' + club.split('.').slice(3).join('.'))), false);
  const scanContext = {
    ATTENDANCE_SCAN_PROOF_TTL_MS: 180000,
    crypto,
    Buffer,
    Date,
    sessionSecret: SECRET,
    secureCookieSuffix: () => '',
    appendAttendanceCookie: (res, value) => res.push(value)
  };
  vm.createContext(scanContext);
  vm.runInContext(
    slice('function setAttendanceScanProofCookie(', 'function appendAttendanceCookie(') +
      slice('function hasAttendanceScanProof(', 'function clearAttendanceScanProofCookie('),
    scanContext
  );
  const set = [];
  scanContext.setAttendanceScanProofCookie({}, set, 'a'.repeat(24));
  const proof = set[0].split(';')[0];
  assert.match(proof, /^miu_attendance_scan=p2\./);
  assert.equal(scanContext.hasAttendanceScanProof({ headers: { cookie: proof } }, 'a'.repeat(24)), true);
  assert.equal(
    scanContext.hasAttendanceScanProof(
      { headers: { cookie: 'miu_attendance_scan=' + legacy(`${'a'.repeat(24)}.${expires}`) } },
      'a'.repeat(24)
    ),
    true
  );
  assert.equal(await h.context.getClubAccountFromRequest(h.cookie('miu_club=' + proof.split('=')[1])), null);
  const swapped = 'miu_attendance_scan=p2.' + club.split('.').slice(1, 3).join('.') + '.' + club.split('.').at(-1);
  assert.equal(scanContext.hasAttendanceScanProof({ headers: { cookie: swapped } }, '1'), false);
});

test('no sign-out: every cookie shape issued before the typed values (release 33f9dc0d) still works until it expires', async () => {
  const h = harness();
  const b64 = value => Buffer.from(value).toString('base64url');
  const sign = payload => crypto.createHmac('sha256', SECRET).update(payload).digest('hex');
  const signed = payload => `${payload}.${sign(payload)}`;
  const expires = Date.now() + 20 * 24 * 60 * 60 * 1000;
  // Each value is built exactly as that release built it: createAdminSession (expires.version.sig),
  // createClubSession (clubId.email.expires.version.sig, or clubId.email.role.expires.version.sig with a
  // selected dashboard), createStudentSession (email.expires.version.sig) and the attendance scan proof
  // (sessionId.expires.sig), all signed over the bare payload.
  const adminOld = 'miu_admin=' + signed(`${expires}.0`);
  const presidentOld = 'miu_club=' + signed(`1.${b64('president@example.test')}.${expires}.0`);
  const headOld = 'miu_club=' + signed(`1.${b64('head@example.test')}.head.${expires}.0`);
  const developerOld = 'miu_club=' + signed(`0.${b64('dev@example.test')}.software_development.${expires}.2`);
  const rootOld = 'miu_club=' + signed(`0.${b64('root@example.test')}.${expires}.0`);

  assert.equal(await h.context.isAdminSessionValid(h.cookie(adminOld)), true);
  assert.equal(
    (await h.context.getClubAccountFromRequest(h.cookie(adminOld, h.act({ role: 'dean' })))).role,
    'dean',
    'the administrator keeps acting'
  );
  const president = await h.context.getClubAccountFromRequest(h.cookie(presidentOld));
  assert.deepEqual([president.email, president.role, president.clubId], ['president@example.test', 'president', 1]);
  const head = await h.context.getClubAccountFromRequest(h.cookie(headOld));
  assert.deepEqual([head.email, head.role, head.committee], ['head@example.test', 'head', 'IT']);
  assert.equal(await h.context.isAdminSessionValid(h.cookie(developerOld)), true);
  assert.equal(await h.context.isAdminSessionValid(h.cookie(rootOld)), true);
  assert.equal(await h.context.isAdminSessionValid(h.cookie(presidentOld)), false);

  h.context.StudentAccount.rows.push({ email: 'student@example.test', name: 'Student', sessionVersion: 3 });
  const studentPayload = `${b64('student@example.test')}.${Date.now() + 300 * 24 * 60 * 60 * 1000}.3`;
  assert.equal(
    (await h.context.getStudentCookieAccount(h.cookie('miu_student=' + signed(studentPayload)), null)).email,
    'student@example.test'
  );
  const staleStudent = `${b64('student@example.test')}.${Date.now() + 300 * 24 * 60 * 60 * 1000}.2`;
  assert.equal(
    await h.context.getStudentCookieAccount(h.cookie('miu_student=' + signed(staleStudent)), null),
    null,
    'a revoked version is still refused'
  );

  const scanContext = {
    crypto,
    Buffer,
    Date,
    sessionSecret: SECRET,
    ATTENDANCE_SCAN_PROOF_TTL_MS: 180000,
    secureCookieSuffix: () => '',
    appendAttendanceCookie() {}
  };
  vm.createContext(scanContext);
  vm.runInContext(slice('function hasAttendanceScanProof(', 'function clearAttendanceScanProofCookie('), scanContext);
  const sessionId = 'b'.repeat(24);
  assert.equal(
    scanContext.hasAttendanceScanProof(
      { headers: { cookie: 'miu_attendance_scan=' + signed(`${sessionId}.${Date.now() + 60000}`) } },
      sessionId
    ),
    true
  );

  // An old value that is about to expire is exchanged for the typed value on use, and that works too.
  const soon = Date.now() + 3 * 24 * 60 * 60 * 1000;
  const nearEnd = 'miu_club=' + signed(`1.${b64('president@example.test')}.${soon}.0`);
  const res = h.response();
  assert.equal((await h.context.getClubAccountFromRequest(h.cookie(nearEnd), res)).email, 'president@example.test');
  const renewed = res.cookies.find(item => item.startsWith('miu_club=')).split(';')[0];
  assert.match(renewed, /^miu_club=c2\./);
  assert.equal((await h.context.getClubAccountFromRequest(h.cookie(renewed))).email, 'president@example.test');
  // Expired values are still refused, as before.
  assert.equal(
    await h.context.getClubAccountFromRequest(h.cookie('miu_club=' + signed(`1.${b64('president@example.test')}.${Date.now() - 1}.0`))),
    null
  );
  assert.equal(await h.context.isAdminSessionValid(h.cookie('miu_admin=' + signed(`${Date.now() - 1}.0`))), false);
});

test('guard families admit the administrator acting as their role', async t => {
  const h = harness();
  const as = selection => h.cookie(h.adminCookie(), h.act(selection));
  const getAccount = req => h.context.getClubAccountFromRequest(req);
  // Speaker requests (president / committee head).
  const { createSpeakerManagerGuard } = require('../services/speakers/speaker-manager-access');
  const guard = createSpeakerManagerGuard({
    getClubAccountFromRequest: getAccount,
    getStudentAccountFromRequest: async () => null,
    Club: { findOne: () => chain({ id: 1, name: 'Alpha' }) },
    requireLiveDatabase: () => true
  });
  const speakerReq = { ...as({ role: 'head', clubId: 1, committee: 'IT' }), query: {}, body: {} };
  let speaker = false;
  await guard(speakerReq, { setHeader() {} }, () => {
    speaker = true;
  });
  assert.equal(speaker, true);
  assert.equal(speakerReq.speakerRequester.email, ADMIN);
  // Faculty Advisor, event reports, custom role dashboards and University Events writes over HTTP.
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.headers.cookie = req.get('x-cookie');
    next();
  });
  require('../services/staff/supervisor-dashboard').registerSupervisorDashboard(app, {
    getAccount: (req, res) => getAccount(req, res),
    databaseReady: () => true,
    Club: { find: filter => chain(filter.id.$in.map(id => ({ id, name: 'Club ' + id }))) }
  });
  require('../services/reports/event-reports').registerEventReports(app, {
    getAccount: (req, res) => getAccount(req, res),
    databaseReady: () => true,
    sameOrigin: () => true,
    Club: { find: () => chain([{ id: 1, name: 'Alpha' }]) }
  });
  require('../services/staff/custom-staff-role-routes').registerCustomStaffRoleRoutes(app, {
    service: { stagesOf: async () => [] },
    actorFor: (req, res) => getAccount(req, res),
    requireAdmin: (_req, res) => res.status(403).end(),
    ready: async () => true,
    sameOrigin: () => true,
    root: require('node:path').resolve(__dirname, '..')
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(
    () =>
      new Promise(resolve => {
        server.closeAllConnections();
        server.close(resolve);
      })
  );
  const get = (path, req) => fetch(`http://127.0.0.1:${server.address().port}${path}`, { headers: { 'x-cookie': req.headers.cookie } });
  const advisor = await get('/api/supervisor/clubs?club=2', as({ role: 'supervisor' }));
  assert.equal(advisor.status, 200);
  assert.deepEqual((await advisor.json()).clubs, [{ id: 2, name: 'Club 2' }]);
  assert.equal((await get('/api/supervisor/clubs', as({ role: 'dean' }))).status, 403);
  assert.equal((await get('/api/event-reports/clubs', as({ role: 'president', clubId: 1 }))).status, 200);
  const custom = await get('/api/custom-dashboard/custom_activities', as({ role: 'custom_activities' }));
  assert.equal(custom.status, 200);
  assert.equal((await custom.json()).email, ADMIN);
  // University Events content: the administrator may publish.
  let canWrite;
  const admin = require('../services/content/university-content-admin');
  const original = admin.registerUniversityContentAdmin;
  admin.registerUniversityContentAdmin = (_app, _deps, _path, options) => {
    canWrite = options.canWrite;
  };
  try {
    require('../services/content/miu-event-admin').registerMiuEventAdmin(new Proxy({}, { get: () => () => {} }), {
      databaseReady: () => true,
      requireMiuEventsDashboard() {}
    });
  } finally {
    admin.registerUniversityContentAdmin = original;
  }
  assert.equal(canWrite({ isSiteAdmin: true, clubAccount: { role: 'president' } }), true);
  assert.equal(canWrite({ clubAccount: { role: 'president' } }), false);
  assert.equal(canWrite({ clubAccount: { role: 'miu_events' } }), true);
});

test('L5: JSON bodies are capped at 1 MB except on the routes that take files', async t => {
  assert.equal(acceptsLargeJson('/api/club/content/event'), true);
  assert.equal(acceptsLargeJson('/api/workflow/requests/event/1/upload'), true);
  assert.equal(acceptsLargeJson('/api/public/speaker-invites/abc/submit'), true);
  assert.equal(acceptsLargeJson('/api/student-auth/profile'), false);
  assert.equal(acceptsLargeJson('/api/site/visitor-ping'), false);
  const app = express();
  app.use(jsonBodyLimits());
  app.use((req, res, next) => (req.method === 'POST' ? res.json({ size: JSON.stringify(req.body).length }) : next()));
  app.use((error, _req, res, _next) => res.status(error.status || 500).end());
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(
    () =>
      new Promise(resolve => {
        server.closeAllConnections();
        server.close(resolve);
      })
  );
  const body = JSON.stringify({ photo: 'a'.repeat(2 * 1024 * 1024) });
  const post = path =>
    fetch(`http://127.0.0.1:${server.address().port}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
  assert.equal((await post('/api/student-auth/profile')).status, 413);
  assert.equal((await post('/api/club/content/event')).status, 200);
  assert.equal((await post('/api/applications')).status, 200);
});

test('L7: in-memory sample applications hold only obviously fake contact details', () => {
  const block = slice('applications = [', '];');
  const emails = [...block.matchAll(/email: '([^']*)'/g)].map(match => match[1]);
  const phones = [...block.matchAll(/phone: '([^']*)'/g)].map(match => match[1]);
  assert.equal(emails.length, 4);
  assert.ok(emails.every(email => email.endsWith('@example.test')));
  assert.ok(phones.every(phone => /^0100000000\d$/.test(phone)));
  assert.doesNotMatch(block, /miuegypt/);
});
