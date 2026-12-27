// The president or a vice president gives a committee head extra permissions in one club: how they are saved, that each
// one opens only its own part of the backend, and that nothing leaks to another club or to leading the club itself.
const test = require('node:test');
const { serverSource, serverPart } = require('./helpers/server-source');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const express = require('express');
const headPermissions = require('../services/clubs/head-permissions');
const committeeHeads = require('../services/clubs/committee-heads');
const memberBadges = require('../services/clubs/member-badges');
const { sameCommittee, isItCommittee, isMediaHead } = require('../services/clubs/committee-match');
const { ClubAccount } = require('../database/app-models');
const { staffRoleAssignments } = require('../services/staff/staff-google-auth');
const { KEYS, headCan } = headPermissions;

const server = serverSource();
const slice = (from, to) => {
  const start = server.indexOf(from),
    end = server.indexOf(to, start);
  assert.ok(start >= 0 && end > start, from);
  return server.slice(start, end);
};
const RULES = slice('const requireClubPermission = key', 'function reviewableApplicationFilter').replace(/^const /gm, 'var ');
const PRESIDENT = serverPart('function requireClubPresident(');
const head = (permissions, { clubId = 1, committee = 'PR', other = [] } = {}) => ({
  role: 'head',
  clubId,
  committee,
  email: 'head@miuegypt.edu.eg',
  roleAssignments: [{ role: 'head', clubId, committee, ...(permissions ? { permissions } : {}) }, ...other]
});
const president = { role: 'president', clubId: 1, email: 'president@miuegypt.edu.eg' };
const vice = { ...president, role: 'vice_president', email: 'vice@miuegypt.edu.eg' };
const query = value => ({
  select() {
    return this;
  },
  sort() {
    return this;
  },
  session() {
    return this;
  },
  limit() {
    return this;
  },
  lean: async () => structuredClone(value)
});

// Runs real route source from server.js in Express; the account signed in is whatever `as` holds.
async function serve(t, source, context) {
  const app = express();
  app.use(express.json());
  const state = { as: president };
  const sandbox = {
    app,
    console,
    headPermissions,
    sameCommittee,
    isItCommittee,
    isMediaHead,
    memberBadges,
    Number,
    Promise,
    URL,
    require: name => require(name.replace(/^\.\//, '../')),
    requireClubAuth: (req, res, next) => {
      req.clubAccount = state.as;
      next();
    },
    requireLiveDatabase: () => true,
    dbReady: true,
    isSameOriginRequest: () => true,
    cleanText: (value, max) =>
      String(value ?? '')
        .trim()
        .slice(0, max),
    clubs: [],
    applications: [],
    Graduate: require('./helpers/graduates.cjs').graduatesOf(),
    refuseGraduates: require('../services/graduates/graduate-check').refuseGraduates,
    ...require('../services/clubs/club-activity'),
    ...context
  };
  vm.createContext(sandbox);
  vm.runInContext(PRESIDENT + RULES + source, sandbox);
  const listener = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  t.after(() => new Promise(resolve => listener.close(resolve)));
  return Object.assign(state, {
    sandbox,
    async call(as, method, path, body) {
      state.as = as;
      const response = await fetch(`http://127.0.0.1:${listener.address().port}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {})
      });
      const text = await response.text();
      return { status: response.status, body: (text && text.startsWith('{')) || text.startsWith('[') ? JSON.parse(text) : text };
    }
  });
}

function accountsModel(initial = []) {
  const accounts = initial.map(account => ({ _id: account.email, sessionVersion: 0, ...account }));
  const one = email => accounts.find(account => account.email === email) || null;
  return {
    accounts,
    one,
    find: () => query(accounts),
    findOne: filter => query(one(filter.email)),
    async create([doc]) {
      accounts.push({ _id: doc.email, ...doc });
      return [{ toObject: () => structuredClone(doc) }];
    },
    findOneAndUpdate(filter, update) {
      const account = accounts.find(item => item._id === filter._id);
      if (account) Object.assign(account, structuredClone(update.$set));
      return query(account || null);
    },
    async deleteOne(filter) {
      const index = accounts.findIndex(item => item._id === filter._id);
      accounts.splice(index, 1);
      return { deletedCount: 1 };
    }
  };
}
const email = 'head@miuegypt.edu.eg',
  other = 'other@miuegypt.edu.eg';
const twoClubs = () =>
  accountsModel([
    {
      email,
      role: 'head',
      clubId: 1,
      committee: 'PR',
      roleAssignments: [
        { role: 'head', clubId: 1, assignedClubIds: [], committee: 'PR' },
        { role: 'head', clubId: 2, assignedClubIds: [], committee: 'Media' }
      ]
    }
  ]);

test('a permission counts only for the head role, in the club it was given in, and only when it is a known one', () => {
  for (const key of KEYS) {
    assert.equal(headCan(head([key]), key), true, key);
    for (const missing of KEYS.filter(item => item !== key))
      assert.equal(headCan(head([key]), missing), false, `${key} must not open ${missing}`);
  }
  assert.equal(headCan(head(null), 'events'), false);
  assert.equal(headCan({ ...head(['events']), role: 'student' }, 'events'), false);
  assert.equal(
    headCan(head(null, { other: [{ role: 'head', clubId: 2, committee: 'IT', permissions: ['events'] }] }), 'events'),
    false,
    'given in club 2, working in club 1'
  );
  assert.equal(headCan({ ...head(null), permissions: ['events'] }, 'events'), false, 'a value outside the role is ignored');
  assert.deepEqual(headPermissions.headPermissions(head(['events', 'everything'])), ['events']);
  assert.equal(headPermissions.validatePermissions(['events', 'admin']).error !== undefined, true);
  assert.equal(headPermissions.validatePermissions('events').error !== undefined, true);
  assert.deepEqual(headPermissions.validatePermissions(['media', 'events', 'media']).value, ['events', 'media']);
});

test('permissions are saved on one club role, survive a committee change and are taken away again', async () => {
  const model = twoClubs(),
    args = { ClubAccount: model, session: null, clubId: 1, blockedEmail: () => false };
  const saved = club => staffRoleAssignments(model.one(email)).find(item => item.clubId === club).permissions;
  await committeeHeads.setHeadPermissions({ ...args, email, permissions: ['events', 'media'] });
  assert.deepEqual(saved(1), ['events', 'media']);
  assert.equal(saved(2), undefined);
  assert.equal(Object.hasOwn(model.one(email), 'permissions'), false, 'never written outside the club role');
  await committeeHeads.updateHead({ ...args, oldEmail: email, email, committee: 'HR' });
  assert.deepEqual(saved(1), ['events', 'media']);
  await committeeHeads.setHeadPermissions({ ...args, email, permissions: ['members'] });
  assert.deepEqual(saved(1), ['members']);
  await committeeHeads.setHeadPermissions({ ...args, email, permissions: [] });
  assert.equal(saved(1), undefined);
  await assert.rejects(committeeHeads.setHeadPermissions({ ...args, clubId: 3, email, permissions: ['events'] }), { status: 404 });
});

test("a replacement head starts without the previous head's permissions", async () => {
  const model = twoClubs(),
    args = { ClubAccount: model, session: null, clubId: 1, blockedEmail: () => false };
  await committeeHeads.setHeadPermissions({ ...args, email, permissions: ['events'] });
  await committeeHeads.updateHead({ ...args, oldEmail: email, email: other, committee: 'PR' });
  assert.deepEqual(staffRoleAssignments(model.one(other)), [{ role: 'head', clubId: 1, assignedClubIds: [], committee: 'PR' }]);
  await committeeHeads.removeHead({ ...args, email: other });
  await committeeHeads.addHead({ ...args, email: other, committee: 'PR' });
  assert.equal(staffRoleAssignments(model.one(other))[0].permissions, undefined);
});

test('the account schema stores permissions and leaves accounts without them unchanged', () => {
  const doc = new ClubAccount({
    email,
    clubId: 1,
    salt: 's',
    passwordHash: 'h',
    role: 'head',
    roleAssignments: [
      { role: 'head', clubId: 1, committee: 'PR', permissions: ['events'] },
      { role: 'head', clubId: 2, committee: 'IT' }
    ]
  });
  assert.equal(doc.validateSync(), undefined);
  const [first, second] = doc.toObject().roleAssignments;
  assert.deepEqual([...first.permissions], ['events']);
  assert.equal(second.permissions, undefined);
});

test("the administrator's staff editor keeps the permissions the club gave", async t => {
  const { registerStaffAccountAdmin } = require('../services/staff/staff-account-admin');
  const model = twoClubs();
  await committeeHeads.setHeadPermissions({ ClubAccount: model, session: null, email, clubId: 1, permissions: ['events'] });
  const app = express();
  app.use(express.json());
  registerStaffAccountAdmin(app, {
    ClubAccount: { ...model, countDocuments: async () => 1 },
    Club: { countDocuments: async filter => filter.id.$in.length },
    Graduate: require('./helpers/graduates.cjs').graduatesOf(),
    databaseReady: () => true,
    sameOrigin: () => true,
    refreshAccount() {}
  });
  const listener = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  t.after(() => new Promise(resolve => listener.close(resolve)));
  const response = await fetch(`http://127.0.0.1:${listener.address().port}/api/admin/staff-accounts`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      assignments: [
        { role: 'head', clubIds: [1], assignedClubIds: [1], committee: 'PR' },
        { role: 'head', clubIds: [2], assignedClubIds: [2], committee: 'IT' }
      ]
    })
  });
  assert.equal(response.status, 200, await response.text());
  assert.deepEqual(
    staffRoleAssignments(model.one(email)).map(item => [item.clubId, item.committee, item.permissions]),
    [
      [1, 'PR', ['events']],
      [2, 'IT', undefined]
    ]
  );
});

test('the president and vice president give permissions in their own club; a head never can', async t => {
  const model = twoClubs(),
    refreshed = [];
  const session = {
    startTransaction() {},
    commitTransaction: async () => {},
    abortTransaction: async () => {},
    endSession: async () => {}
  };
  const api = await serve(t, serverPart("app.put('/api/club/heads/:email/permissions'"), {
    ClubAccount: model,
    committeeHeads,
    persistence: { startSession: async () => session },
    refreshCachedClubAccounts: async emails => refreshed.push(...emails)
  });
  const path = `/api/club/heads/${encodeURIComponent(email)}/permissions`,
    held = club => staffRoleAssignments(model.one(email)).find(item => item.clubId === club).permissions;
  assert.deepEqual((await api.call(president, 'PUT', path, { permissions: ['events'] })).body, { email, permissions: ['events'] });
  assert.equal((await api.call(vice, 'PUT', path, { permissions: ['events', 'media'], clubId: 2 })).status, 200);
  assert.deepEqual([held(1), held(2)], [['events', 'media'], undefined], 'the club comes from the session, not from the request');
  assert.equal((await api.call(vice, 'PUT', path, { permissions: ['president'] })).status, 400);
  assert.equal((await api.call(vice, 'PUT', path, {})).status, 400);
  assert.equal((await api.call(head(KEYS), 'PUT', path, { permissions: KEYS })).status, 403, 'not even a head holding every permission');
  assert.equal((await api.call({ ...president, clubId: 9 }, 'PUT', path, { permissions: ['events'] })).status, 404);
  assert.deepEqual(held(1), ['events', 'media']);
  assert.equal((await api.call(president, 'PUT', path, { permissions: [] })).status, 200);
  assert.equal(held(1), undefined);
  assert.equal(refreshed.length, 3);
});

test('club content: each kind opens with its own permission, for creating, listing, editing, rescheduling and deleting', async t => {
  const TYPES = { event: 'events', feed: 'media', sponsor: 'sponsors', booth: 'booths', entry_permit: 'entry_permits' };
  const records = Object.keys(TYPES).map((type, index) => ({
    _id: index + 1,
    id: index + 1,
    clubId: 1,
    type,
    status: 'published',
    assignedHeadEmail: ''
  }));
  records.push({ _id: 9, id: 9, clubId: 2, type: 'event', status: 'published' });
  let filter;
  const api = await serve(
    t,
    serverPart(
      "app.get('/api/club/content'",
      "app.patch('/api/club/content/:id/assignment'",
      'const refuseContentType =',
      "app.post('/api/club/content'",
      'for (const moduleType of CONTENT_TYPES) {'
    ) + serverPart("app.put('/api/club/content/:id'", "app.post('/api/club/content/:id/reschedule'", "app.delete('/api/club/content/:id'"),
    {
      CONTENT_TYPES: Object.keys(TYPES),
      isContentType: type => Object.hasOwn(TYPES, type),
      shapeClubContentRecord: record => record,
      clubFieldFor: () => 'events',
      Club: { updateOne: async () => {} },
      createContentRequest: async (req, res, type) => res.status(201).json({ type }),
      contentPublishAt: () => ({ value: null }),
      dynamicWorkflowEngine: { reschedule: async id => ({ id }) },
      contentSingularLabel: type => type,
      ContentRequest: {
        find(value) {
          filter = value;
          return query([]);
        },
        deleteOne: async () => {},
        findOne({ id, clubId }) {
          const record = records.find(item => item.id === id && item.clubId === clubId) || null;
          return Object.assign(Promise.resolve(record), query(record));
        }
      }
    }
  );
  for (const [type, permission] of Object.entries(TYPES)) {
    const granted = head([permission]),
      id = records.find(item => item.type === type).id;
    for (const [as, allowed] of [
      [president, true],
      [granted, true],
      [head(null), false],
      [head(KEYS.filter(key => key !== permission)), false]
    ]) {
      const label = `${type} as ${as.role} ${JSON.stringify(as.roleAssignments?.[0].permissions)}`;
      assert.equal((await api.call(as, 'POST', '/api/club/content', { type })).status, allowed ? 201 : 403, label);
      assert.equal((await api.call(as, 'POST', `/api/club/content/${type}`, {})).status, allowed ? 201 : 403, label);
      assert.equal((await api.call(as, 'POST', `/api/club/content/${id}/reschedule`, {})).status, allowed ? 200 : 403, label);
      assert.equal(
        (await api.call(as, 'PUT', `/api/club/content/${id}`, {})).status,
        allowed ? 409 : 403,
        label + ': 409 means allowed, but already published'
      );
      assert.equal((await api.call(as, 'DELETE', `/api/club/content/${id}`)).status, allowed ? 204 : 403, label);
    }
    assert.equal((await api.call(granted, 'DELETE', '/api/club/content/9')).status, 404, "another club's content");
  }
  await api.call(head(['media']), 'GET', '/api/club/content');
  assert.deepEqual(JSON.parse(JSON.stringify(filter.$or[1])), { clubId: 1, type: { $in: ['feed'] } });
  assert.equal(filter.$or[0].assignedHeadEmail, email);
  assert.equal(filter.$or[0].clubId, 1);
  await api.call(head(null), 'GET', '/api/club/content');
  assert.equal(filter.assignedHeadEmail, email, 'without a permission: assigned tasks only, as before');
});

test('members: a head given Members manages the whole roster but never the people who lead the club', async t => {
  const person = (id, position, committee = 'HR') => ({ id, name: id, email: `${id}@miuegypt.edu.eg`, position, committee });
  const club = {
    id: 1,
    name: 'Club',
    memberRoster: [
      person('m', 'Member'),
      person('t', 'Treasurer', 'Board'),
      person('h', 'Head of HR'),
      person('v', 'Member'),
      person('own', 'Member', 'PR')
    ]
  };
  const record = { ...club, save: async () => {} };
  const roles = { v: 'vice_president' };
  const api = await serve(
    t,
    serverPart("app.get('/api/club/members'") +
      serverPart("app.patch('/api/club/members/:memberId'") +
      slice('const vicePresidentOnlyByPresident', '// The Committee Heads change, called for a badge'),
    {
      Club: { findOne: () => Object.assign(query(club), { select: () => Object.assign(Promise.resolve(record), query(club)) }) },
      Application: { find: () => query([]) },
      ClubAccount: {
        findOne: filter => query(roles[filter.email.split('@')[0]] ? { role: roles[filter.email.split('@')[0]], clubId: 1 } : null)
      },
      clubCommittees: require('../services/clubs/club-committees'),
      clubCommitteeNames: () => ['General', 'HR', 'PR'],
      clubBadgeNames: () => ['Member'],
      buildClubMemberListing: value => ({ id: 1, members: value.memberRoster, totalCount: value.memberRoster.length }),
      saveLeader: async () => {
        throw new Error('must not change access');
      },
      saveHeadBadge: async () => {
        throw new Error('must not change access');
      }
    }
  );
  const manager = head(['members']);
  assert.deepEqual(
    [(await api.call(manager, 'GET', '/api/club/members')).body].map(body => [body.members.length, body.canManage]),
    [[5, true]]
  );
  assert.deepEqual(
    [(await api.call(head(null), 'GET', '/api/club/members')).body].map(body => [body.members.map(item => item.id), body.canManage]),
    [[['own'], false]]
  );
  const edit = (as, id, body) => api.call(as, 'PATCH', `/api/club/members/${id}`, body).then(result => result.status);
  // The committee of 'm' was removed: a new badge alone keeps them waiting, a committee does not.
  Object.assign(club.memberRoster[0], { committee: 'General', unassignedFrom: 'HR' });
  assert.equal(await edit(manager, 'm', { position: 'Writer', committee: 'General' }), 200);
  assert.equal(club.memberRoster[0].unassignedFrom, 'HR');
  assert.equal(await edit(manager, 'm', { position: 'Writer', committee: 'PR' }), 200);
  assert.equal(club.memberRoster[0].unassignedFrom, undefined);
  assert.equal(club.memberRoster[0].committee, 'PR');
  assert.equal(await edit(head(null), 't', { position: 'Writer' }), 404);
  for (const [id, position] of [
    ['m', 'Vice President'],
    ['m', 'Head of HR'],
    ['m', 'Co-Head of HR'],
    ['m', 'President'],
    ['t', 'Member'],
    ['h', 'Member'],
    ['v', 'Writer']
  ]) {
    assert.equal(await edit(manager, id, { position }), 403, `${id} -> ${position}`);
  }
  assert.equal(club.memberRoster[1].position, 'Treasurer');
  const removal = serverPart('async function removeMemberAccess(');
  assert.match(removal, /if \(!isClubOwner\(account\) && isClubLeader\(roles, position\)\) throw leadersOnlyByOwner\(\);/);
  assert.match(
    slice("app.post('/api/club/members'", 'const existingRosterMember'),
    /!isClubOwner\(req\.clubAccount\) && isClubLeader\(\[\], memberDetails\.position\)/
  );
});

test('members: every head adds and removes members of their own committee only', async t => {
  const person = (id, committee, position = 'Member') => ({ id, name: id, email: `${id}@miuegypt.edu.eg`, position, committee });
  const club = {
    id: 1,
    members: 5,
    memberRoster: [
      person('mine', 'Public Relations'),
      person('other', 'HR'),
      person('co', 'PR', 'Co-Head of PR'),
      person('moved', 'PR'),
      person('both', 'HR')
    ],
    async save() {}
  };
  const accepted = [
    { id: 7, clubId: 1, status: 'accepted', studentName: 'Moved', email: 'moved@miuegypt.edu.eg', committee: 'HR' },
    { id: 8, clubId: 1, status: 'accepted', studentName: 'Both', email: 'both@miuegypt.edu.eg', committee: 'PR' },
    { id: 9, clubId: 1, status: 'accepted', studentName: 'Both', email: 'both@miuegypt.edu.eg', committee: 'HR' }
  ];
  const live = value => ({
    select() {
      return this;
    },
    session() {
      return this;
    },
    lean: async () => structuredClone({ ...value, save: undefined }),
    then: (resolve, reject) => Promise.resolve(value).then(resolve, reject)
  });
  const api = await serve(
    t,
    serverPart('async function removeMemberAccess(', 'const removeClubMember =') +
      serverPart("app.post('/api/club/members'") +
      slice('const vicePresidentOnlyByPresident', '// Before a member'),
    {
      crypto: require('node:crypto'),
      clubs: [{ id: 1, members: 5, memberRoster: [] }],
      persistence: { startSession: async () => ({ withTransaction: work => work(), endSession: async () => {} }) },
      Club: {
        findOne: () => live(club),
        exists: async filter => club.memberRoster.some(item => item.email === filter['memberRoster.email']),
        findOneAndUpdate: (filter, change) => {
          club.memberRoster.push(change.$push.memberRoster);
          club.members += 1;
          return { select: async () => club };
        }
      },
      Application: { find: () => query(accepted), exists: async () => false, updateMany: async () => {} },
      ClubAccount: { findOne: () => query(null) },
      StudentAccount: { findOne: async () => null, updateOne: async () => {} },
      clubCommitteeNames: () => ['General', 'HR', 'Public Relations'],
      getInterviewFormScope: () => 'PR',
      getInterviewFormSections: () => [],
      refreshCachedClubAccounts: async () => {},
      applyBadgeAccess: async () => {
        throw new Error('must not change access');
      }
    }
  );
  const pr = head(null),
    add = (as, email, committee, position = 'Member') =>
      api.call(as, 'POST', '/api/club/members', {
        name: 'New Person',
        email: `${email}@miuegypt.edu.eg`,
        universityId: '2024/00001',
        major: 'Computer Science',
        phone: '01000000000',
        committee,
        position,
        interviewAnswers: []
      });
  const added = await add(pr, 'new2400001', 'PR');
  assert.equal(added.status, 201, JSON.stringify(added.body));
  assert.equal(added.body.member.committee, 'Public Relations', 'as the club writes it');
  for (const committee of ['HR', 'General', '']) assert.equal((await add(pr, 'other2400002', committee)).status, 403, committee);
  for (const position of ['Head of PR', 'Co-Head of PR', 'Vice President', 'Treasurer'])
    assert.equal((await add(pr, 'lead2400003', 'PR', position)).status, 403, position);
  assert.equal((await add(head(['members']), 'any2400004', 'HR')).status, 201, 'the permission covers every committee');
  assert.equal((await add({ role: 'member', clubId: 1 }, 'no2400005', 'PR')).status, 403);
  const remove = (as, id) => api.call(as, 'DELETE', `/api/club/members/${id}`).then(result => result.status);
  assert.equal(await remove(pr, 'other'), 403, 'another committee');
  assert.equal(await remove(pr, 'co'), 403, 'a co-head of the same committee');
  assert.equal(await remove(pr, 'moved'), 403, 'their accepted application moved them to HR');
  assert.equal(await remove(pr, 'application-8'), 403, 'also in another committee');
  assert.equal(await remove(pr, 'mine'), 200);
  assert.deepEqual(club.memberRoster.map(item => item.id).slice(0, 4), ['other', 'co', 'moved', 'both']);
  assert.equal(await remove(head(['members']), 'other'), 200);
});

test('members: an import by a head given Members refuses rows for the Board and committee heads', async () => {
  const { runMemberImport } = require('../services/admin/admin-member-import');
  const club = {
    id: 1,
    name: 'Club',
    members: 1,
    memberRoster: [{ id: 't', name: 'Tara Adel', email: 'tara@miuegypt.edu.eg', position: 'Treasurer', committee: 'Board' }]
  };
  const row = (name, position) => ({
    name: `${name} Adel`,
    email: `${name.toLowerCase()}@miuegypt.edu.eg`,
    universityId: '2024/01234',
    faculty: 'Computer Science',
    phone: '01012345678',
    committee: 'HR',
    role: position,
    clubName: 'Club'
  });
  const run = membersOnly =>
    runMemberImport({
      Club: { find: () => query([club]) },
      Graduate: require('./helpers/graduates.cjs').graduatesOf(),
      body: { dryRun: true, rows: [row('Mona', 'Member'), row('Hany', 'Head of HR'), row('Tara', 'Member')] },
      onlyClubId: 1,
      membersOnly
    });
  const statuses = result =>
    Object.fromEntries(
      (result.json.report || result.json.rows).filter(item => item.rowNumber).map(item => [item.name.split(' ')[0], item.status])
    );
  assert.deepEqual(statuses(await run(true)), { Mona: 'added', Hany: 'error', Tara: 'error' });
  assert.deepEqual(statuses(await run(false)), { Mona: 'added', Hany: 'added', Tara: 'updated' });
});

test("recruitment: every committee's applications of this club, never another club's", async t => {
  const list = [
    { id: 1, clubId: 1, committee: 'PR' },
    { id: 2, clubId: 1, committee: 'IT' }
  ];
  const api = await serve(t, slice("app.get('/api/club/applications'", "app.get('/api/club/:id/applications'"), {
    toApiRecord: value => value,
    Application: { find: () => query(list) }
  });
  assert.equal((await api.call(head(['recruitment']), 'GET', '/api/club/applications')).body.length, 2);
  assert.deepEqual(
    (await api.call(head(['members']), 'GET', '/api/club/applications')).body.map(item => item.id),
    [1]
  );
  const rules = vm.createContext({ headPermissions, sameCommittee, isItCommittee, isMediaHead });
  vm.runInContext(
    serverPart('function reviewableApplicationFilter(', 'function accountCanReviewApplication(') +
      slice('function getInterviewFormScope(', 'function getInterviewFormSections('),
    rules
  );
  assert.equal(rules.accountCanReviewApplication(head(['recruitment']), list[1]), true);
  assert.equal(rules.accountCanReviewApplication(head(['recruitment']), { ...list[1], clubId: 2 }), false);
  assert.equal(rules.accountCanReviewApplication(head(KEYS.filter(key => key !== 'recruitment')), list[1]), false);
  assert.equal(rules.getInterviewFormScope(head(['recruitment']), 'PR'), 'PR');
  assert.equal(rules.getInterviewFormScope(head(['recruitment']), 'IT'), '__president__');
  assert.equal(rules.getInterviewFormScope(head(null)), 'PR');
  assert.equal(rules.getInterviewFormScope(president), '__president__');
});

test('attendance: a head given Attendance works like the president in their own club only; the IT head chooses from the whole club', async t => {
  const assignments = { a: { _id: 'a', clubId: 1 }, b: { _id: 'b', clubId: 2 } };
  let clubFilter;
  const api = await serve(
    t,
    serverPart('function isItCommitteeHead(', 'const committeeAlready =', 'function canManageAttendance(', 'function runsClubAttendance(') +
      slice("app.get('/api/club/attendance-assignment-options'", "app.get('/api/member/attendance-assignments'"),
    {
      collaboration: require('../services/content/collaboration'),
      persistence: { isValidObjectId: () => true },
      isActivityScheduledToday: () => true,
      attendanceActivityKey: String,
      Club: {
        find(filter) {
          clubFilter = filter;
          return query([]);
        },
        findOne: () => query({ memberRoster: [{ name: 'Any', email: 'any@miuegypt.edu.eg', committee: 'HR' }] })
      },
      Application: { find: () => query([]), findOne: () => query(null) },
      AttendanceAssignment: { find: () => query([]), findOne: ({ _id }) => query(assignments[_id]), deleteOne: async () => {} }
    }
  );
  const options = '/api/club/attendance-assignment-options',
    manager = head(['attendance']),
    it = head(null, { committee: 'IT' });
  const seen = await api.call(manager, 'GET', options);
  assert.equal(seen.body.members.length, 1);
  assert.equal(JSON.stringify(clubFilter.id), '{"$in":[1]}');
  assert.equal((await api.call(head(KEYS.filter(key => key !== 'attendance')), 'GET', options)).status, 403);
  assert.equal((await api.call(it, 'GET', options)).body.members.length, 1, 'a member of another committee');
  assert.equal(clubFilter.id, undefined);
  for (const committee of ['Innovation & Technology', 'Information Technology', 'Technical', 'Software Development'])
    assert.equal((await api.call(head(null, { committee }), 'GET', options)).status, 200, committee);
  const body = { clubId: 2, eventRequestId: 5, itemType: 'event', memberEmail: 'any@miuegypt.edu.eg' };
  assert.equal((await api.call(manager, 'POST', '/api/club/attendance-assignments', body)).status, 403, "another club's event");
  assert.equal((await api.call(manager, 'DELETE', '/api/club/attendance-assignments/b')).status, 404, "another club's task");
  assert.equal((await api.call(manager, 'DELETE', '/api/club/attendance-assignments/a')).status, 200);
  assert.equal((await api.call(head(null), 'DELETE', '/api/club/attendance-assignments/a')).status, 403);
});

test('attendance: a head who runs it records their own at an event; every other leader shows their QR to be scanned', async t => {
  const saved = [],
    today = '2030-10-20';
  const api = await serve(
    t,
    serverPart('const recordedRole =', 'function isItCommitteeHead(') +
      slice('function canManageAttendance(', 'async function requireAttendanceSessionManager') +
      serverPart(
        'async function selfCheckinProfile(',
        "app.get('/api/attendance/self-profile'",
        "app.post('/api/attendance/admin-self-checkin'"
      ),
    {
      collaboration: require('../services/content/collaboration'),
      crypto: require('node:crypto'),
      studentFields: require('../public/assets/js/student-fields'),
      isActivityScheduledToday: date => date === today,
      isAttendanceActivityManuallyEnded: async () => false,
      attendanceDeviceHashes: () => ['device'],
      attendanceTokenHash: value => value,
      StudentAccount: { findOne: () => query({ name: 'Head Name', universityId: '2024/01234', major: 'Computer Science' }) },
      Club: {
        findOne: () => query({ id: 1, name: 'Club', events: [{ requestId: 5, title: 'Expo', date: today, time: '10:00' }] }),
        find: () => query([])
      },
      Application: { find: () => query([]) },
      AttendanceSession: { create: async () => ({ _id: 's' }), deleteOne: async () => {} },
      AttendanceRecord: {
        findOne: () => query(null),
        create: async row => {
          saved.push(row);
          return { _id: 'r' };
        },
        findById: () => query(saved.at(-1))
      }
    }
  );
  const own = (as, clubId = 1) =>
    api.call(as, 'POST', '/api/attendance/admin-self-checkin', { clubId, itemType: 'event', eventRequestId: 5 });
  for (const as of [president, vice, head(null), head(['events'])]) assert.equal((await own(as)).body.code, 'SUPERVISOR_SCAN_REQUIRED');
  assert.equal(saved.length, 0);
  for (const committee of ['IT', 'Technical', 'Innovation & Technology'])
    assert.equal((await own(head(null, { committee }))).status, 201, committee);
  assert.equal((await own(head(['attendance']))).status, 201);
  assert.equal((await own(head(null, { committee: 'IT' }), 2)).status, 400, 'another club');
  assert.equal(saved.length, 4);
  assert.equal(saved[0].email, 'head@miuegypt.edu.eg');
  assert.equal(saved[0].name, 'Head Name');
});

test('events and attendance: report downloads open only the kind that was given, for the club it was given in', async t => {
  const { registerReportDownloads } = require('../services/reports/report-downloads');
  const app = express();
  let as;
  registerReportDownloads(app, {
    databaseReady: () => true,
    getAccount: async () => as,
    Club: {
      find: filter =>
        query(
          [
            { id: 1, name: 'One', events: [] },
            { id: 2, name: 'Two', events: [] }
          ].filter(club => filter.id === undefined || club.id === filter.id)
        )
    },
    AttendanceRecord: { find: () => query([]) },
    EventRegistration: { find: () => query([]) },
    StudentAccount: { find: () => query([]) },
    Report: { find: () => query([]) }
  });
  const listener = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  t.after(() => new Promise(resolve => listener.close(resolve)));
  const get = async (account, path) => {
    as = account;
    const response = await fetch(`http://127.0.0.1:${listener.address().port}/api/report-downloads${path}`);
    return { status: response.status, text: await response.text() };
  };
  const reports = '/reports.csv?year=2026&clubId=',
    sheets = '/attendance.csv?year=2026&clubId=',
    events = '/events?period=all&clubId=';
  assert.deepEqual(JSON.parse((await get(head(['events']), '/clubs')).text), {
    clubs: [{ id: 1, name: 'One', events: [] }],
    reports: true,
    attendance: false
  });
  for (const [permissions, path, status] of [
    [['events'], reports, 200],
    [['events'], sheets, 403],
    [['events'], events, 403],
    [['attendance'], reports, 403],
    [['attendance'], sheets, 200],
    [['attendance'], events, 200],
    [['media'], sheets, 403],
    [null, reports, 403],
    [null, sheets, 403]
  ]) {
    assert.equal((await get(head(permissions), path + 1)).status, status, `${permissions} ${path}`);
    assert.equal((await get(head(permissions), path + 2)).status, 403, `another club: ${permissions} ${path}`);
  }
  // The IT head downloads the sheets without being given anything; reports stay closed.
  const it = head(null, { committee: 'Technical' });
  for (const [path, status] of [
    [sheets + 1, 200],
    [events + 1, 200],
    [sheets + 2, 403],
    [reports + 1, 403]
  ])
    assert.equal((await get(it, path)).status, status, 'IT ' + path);
});

test('speakers, workflow follow-up and pages open with their permission only', () => {
  const { speakerManagerIdentity } = require('../services/speakers/speaker-manager-access');
  const { canClubReviewSpeakerRequest } = require('../services/speakers/speaker-requests');
  assert.equal(speakerManagerIdentity(head(['speakers'])).role, 'president');
  assert.equal(speakerManagerIdentity(head(['events'])).role, 'head');
  const assigned = { clubId: 1, assignedHeadEmail: other };
  assert.equal(canClubReviewSpeakerRequest(head(['speakers']), assigned), true);
  assert.equal(canClubReviewSpeakerRequest(head(null), assigned), false);
  assert.equal(canClubReviewSpeakerRequest(head(['speakers']), { ...assigned, clubId: 2 }), false);
  const { owner, eligibleRoles, defaults } = require('../services/workflow/workflow-policy');
  const actor = permissions => ({ email, assignments: head(permissions).roleAssignments });
  assert.equal(owner(actor(['events']), { clubId: 1, type: 'event' }), true);
  assert.equal(owner(actor(['events']), { clubId: 1, type: 'feed' }), false);
  assert.equal(owner(actor(['events']), { clubId: 2, type: 'event' }), false);
  assert.equal(owner(actor(KEYS), { clubId: 1 }), false, 'speaker requests have no content kind');
  assert.deepEqual(
    eligibleRoles(actor(KEYS), { clubId: 1, type: 'event', workflow: { definition: defaults('event') } }, { roles: ['head'] }),
    [],
    'never a reviewer'
  );
  const { canOpenPage, heldRoles } = require('../services/staff/page-access');
  const open = (permissions, page) => canOpenPage(page, {}, heldRoles(head(permissions), staffRoleAssignments(head(permissions))));
  for (const [page, keys] of [
    ['/pages/event-reports.html', ['events']],
    ['/pages/post-event-reports.html', ['events']],
    ['/pages/report-downloads.html', ['events', 'attendance']],
    ['/pages/entry-permit-form.html', ['entry_permits']]
  ]) {
    for (const key of KEYS) assert.equal(open([key], page), keys.includes(key), `${key} ${page}`);
    assert.equal(open(null, page), false, page);
    const it = head(null, { committee: 'IT' });
    assert.equal(
      canOpenPage(page, {}, heldRoles(it, staffRoleAssignments(it))),
      page === '/pages/report-downloads.html',
      'IT head ' + page
    );
  }
});

test('owner-only parts stay with the president and vice president whatever a head was given', () => {
  for (const route of [
    "app.get('/api/club/heads', ",
    "app.post('/api/club/heads', ",
    "app.patch('/api/club/heads/:email', ",
    "app.delete('/api/club/heads/:email', ",
    "app.put('/api/club/heads/:email/permissions', ",
    "app.get('/api/club/committee-availability', ",
    "app.put('/api/club/committee-availability', "
  ]) {
    assert.ok(server.includes(`${route}requireClubAuth, requireClubPresident,`), route);
  }
  const rules = vm.createContext({ headPermissions, isMediaHead });
  vm.runInContext(PRESIDENT + RULES, rules);
  assert.equal(rules.isClubOwner(head(KEYS)), false);
  const pass = (account, key) => {
    let result = 'next';
    rules.requireClubPermission(key)(
      { clubAccount: account },
      {
        status(code) {
          result = code;
          return this;
        },
        json() {}
      },
      () => {}
    );
    return result;
  };
  assert.equal(pass(head(['events']), 'events'), 'next');
  assert.equal(pass(head(['media']), 'events'), 403);
  assert.equal(pass(vice, 'events'), 'next');
});

test('an older account without role assignments can be given permissions, and the signed-in session uses and loses them at once', async () => {
  const crypto = require('node:crypto');
  const model = accountsModel([
    { email, role: 'head', clubId: 1, committee: 'PR' },
    {
      email: other,
      role: 'head',
      clubId: 1,
      committee: 'PR',
      roleAssignments: [
        { role: 'head', clubId: 1, assignedClubIds: [], committee: 'PR' },
        { role: 'head', clubId: 2, assignedClubIds: [], committee: 'HR' }
      ]
    }
  ]);
  const context = {
    crypto,
    Buffer,
    Date,
    console,
    sessionSecret: 'head-permission-secret',
    dbReady: true,
    clubAccounts: [],
    clubs: { some: () => true },
    ensureReady: async () => {},
    secureCookieSuffix: () => '',
    ClubAccount: model,
    headPermissions,
    sameCommittee,
    require: name => require(name.startsWith('./') ? '.' + name : name)
  };
  vm.createContext(context);
  vm.runInContext(
    serverPart('function createClubSession(') +
      serverPart(
        'async function getSignedClubAccountFromRequest(',
        'async function loadMissingClubs(',
        'const withLoadedClub =',
        'async function getClubAccountFromRequest('
      ),
    context
  );
  // The same cookie is used throughout: the president changes the account, the head does not sign in again.
  const signedIn = (address, assignment = null) => {
    const cookie = 'miu_club=' + context.createClubSession(model.one(address), assignment);
    return () => context.getClubAccountFromRequest({ headers: { cookie } });
  };
  const give = (address, permissions) =>
    committeeHeads.setHeadPermissions({ ClubAccount: model, session: null, email: address, clubId: 1, permissions });
  const older = signedIn(email),
    first = signedIn(other, { role: 'head', clubId: 1 }),
    second = signedIn(other, { role: 'head', clubId: 2 });
  assert.equal(headCan(await older(), 'events'), false);
  await give(email, ['events']);
  await give(other, ['members']);
  assert.equal(headCan(await older(), 'events'), true);
  assert.equal(headCan(await first(), 'members'), true);
  assert.equal(headCan(await second(), 'members'), false, 'the same person in another club');
  await give(email, []);
  await give(other, []);
  assert.equal(headCan(await older(), 'events'), false);
  assert.equal(headCan(await first(), 'members'), false);
});

test('the heads list says what Media and IT heads already have from their committee', () => {
  const rules = vm.createContext({ headPermissions, sameCommittee, isItCommittee, isMediaHead });
  vm.runInContext(
    PRESIDENT + RULES + serverPart('function isItCommitteeHead(', 'const committeeAlready =').replace(/^const /gm, 'var '),
    rules
  );
  const already = committee => ({ ...rules.committeeAlready(committee) });
  assert.deepEqual(already('Media & Press'), { content: true, attendance: false });
  assert.deepEqual(already('IT'), { content: false, attendance: true });
  assert.deepEqual(already('HR'), { content: false, attendance: false });
});

test('a vice president and the MIU Events team are recorded with a role the database accepts', () => {
  const recordedRole = vm.runInNewContext(slice('const recordedRole =', '// Innovation & Technology is an IT') + ';recordedRole');
  const models = require('../database/app-models');
  for (const [model, field, roles] of [
    [
      'AttendanceActivityClosure',
      'endedByRole',
      ['president', 'vice_president', 'head', 'pr', 'sso', 'dean', 'miu_events', 'admin', 'software_development']
    ],
    ['SpeakerInvite', 'createdByRole', ['president', 'vice_president', 'head']]
  ]) {
    for (const role of roles) assert.ok(models[model].schema.path(field).enumValues.includes(recordedRole(role)), `${model}: ${role}`);
  }
});
