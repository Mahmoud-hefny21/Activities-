const test = require('node:test');
const { serverPart } = require('./helpers/server-source');
const assert = require('node:assert/strict');
const express = require('express');
const { assignedIds, registerSupervisorDashboard } = require('../services/staff/supervisor-dashboard');
const { registerSupervisorAdmin } = require('../services/staff/supervisor-admin');

function query(value) {
  return {
    select() {
      return this;
    },
    sort() {
      return this;
    },
    read() {
      return this;
    },
    lean: async () => value
  };
}
async function harness(t, overrides = {}) {
  const filters = [];
  const writes = [];
  const account = { _id: '0123456789abcdef01234567', email: 'doctor@example.edu', role: 'supervisor', assignedClubIds: [1] };
  const app = express();
  app.use(express.json());
  const deps = {
    getAccount: async req =>
      req.headers['x-account'] === 'none' ? null : req.headers['x-account'] === 'president' ? { role: 'president' } : account,
    databaseReady: () => true,
    sameOrigin: () => true,
    Club: {
      find: filter => {
        filters.push(filter);
        return query([{ id: 1, name: 'Assigned' }]);
      },
      findOne: filter => {
        filters.push(filter);
        return query({ id: 1, name: 'Assigned', events: [{ title: 'Event', attendeeEmail: 'private' }] });
      }
    },
    ContentRequest: {
      aggregate: async pipeline => {
        filters.push(pipeline[0].$match);
        return [];
      },
      find: filter => {
        filters.push(filter);
        return query([]);
      },
      exists: async filter => {
        filters.push(filter);
        return filter.clubId === 1 && filter.id === 2;
      }
    },
    SpeakerRequest: {
      find: filter => {
        filters.push(filter);
        return query([]);
      },
      exists: async filter => {
        filters.push(filter);
        return false;
      }
    },
    AttendanceRecord: {
      aggregate: async filter => {
        filters.push(filter[0].$match);
        return [];
      }
    },
    EventRegistration: {
      find: filter => {
        filters.push(filter);
        return query([
          {
            eventIndex: 0,
            eventTitle: 'Event',
            name: 'Student One',
            email: 'student@example.edu',
            createdAt: new Date('2026-10-18T08:00:00Z')
          },
          { eventIndex: 0, eventTitle: 'Renamed event', name: 'Stale record', email: 'stale@example.edu' },
          { eventIndex: 3, eventTitle: 'Event', name: 'Different event', email: 'other@example.edu' }
        ]);
      }
    },
    Review: {
      find: filter => {
        filters.push(filter);
        return query([]);
      },
      findOneAndUpdate: async (filter, update) => {
        writes.push(filter);
        return { note: update.$set.note, updatedAt: new Date() };
      }
    },
    publicSpeakerRequest: value => value,
    ...overrides
  };
  registerSupervisorDashboard(app, deps);
  const server = await new Promise(resolve => {
    const server = app.listen(0, '127.0.0.1', () => resolve(server));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const request = async (path, options = {}) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/supervisor${path}`, options);
    return {
      status: response.status,
      body: response.headers.get('content-type')?.includes('application/json') ? await response.json() : await response.text()
    };
  };
  return { request, filters, writes, account };
}
// An admin acting as Faculty Advisor has a virtual account id ("site-admin:<email>"): the club still loads,
// with no review notes, and saving a note is refused instead of failing with 503.
test('admin acting as Faculty Advisor loads the club dashboard and cannot save notes under a virtual id', async t => {
  const { request, account, writes } = await harness(t);
  account._id = 'site-admin:admin@example.edu';
  const result = await request('/clubs/1');
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.reviews, []);
  const save = await request('/clubs/1/reviews/content/2', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ note: 'x' })
  });
  assert.equal(save.status, 403);
  assert.equal(writes.length, 0);
});
test('assignment scope rejects implicit ownership and malformed assignment IDs', () => {
  assert.deepEqual(assignedIds({ role: 'supervisor', clubId: 8, assignedClubIds: [1, 1, '2', -1] }), [1]);
  assert.deepEqual(assignedIds({ role: 'president', assignedClubIds: [1] }), []);
  assert.deepEqual(assignedIds({ role: 'supervisor', clubId: 8 }), []);
});
test('assigned supervisor reads scoped data without attendee personal information', async t => {
  const { request, filters } = await harness(t);
  assert.equal((await request('/clubs')).status, 200);
  assert.deepEqual(filters.shift(), { id: { $in: [1] } });
  const result = await request('/clubs/1');
  assert.equal(result.status, 200);
  assert.equal(result.body.club.events[0].attendeeEmail, undefined);
  assert.ok(filters.every(filter => filter.clubId === 1 || filter.id === 1));
});
test('the Faculty Advisor sees their private contact profile and only public fields for assigned club cards', async t => {
  const { request } = await harness(t, {
    Club: {
      find: () =>
        query([
          {
            id: 1,
            name: 'Assigned',
            officers: { supervisor: { name: 'Another advisor', email: 'other@example.edu', phone: '+201111111111' } }
          },
          {
            id: 2,
            name: 'Assigned too',
            officers: { supervisor: { name: 'Dr. Advisor', email: 'Doctor@example.edu', phone: '+201122222222' } }
          }
        ])
    }
  });
  const result = await request('/clubs');
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.profile, { name: 'Dr. Advisor', email: 'doctor@example.edu', phone: '+201122222222' });
  assert.deepEqual(result.body.clubs, [
    { id: 1, name: 'Assigned' },
    { id: 2, name: 'Assigned too' }
  ]);
});
test('assigned supervisor can view registrations grouped only under current assigned-club events', async t => {
  const { request, filters } = await harness(t);
  const result = await request('/clubs/1/registrations');
  assert.equal(result.status, 200);
  const actual = result.body.events;
  assert.equal(actual.length, 1);
  assert.equal(actual[0].clubId, 1);
  assert.equal(actual[0].attendanceAudience, 'members');
  assert.equal(actual[0].canDownloadSheets, true);
  assert.match(actual[0].eventKey, /^(?:request:\d+|legacy:[a-f0-9]{64})$/);
  assert.deepEqual(
    {
      title: actual[0].title,
      date: actual[0].date,
      time: actual[0].time,
      location: actual[0].location,
      registrations: actual[0].registrations
    },
    {
      title: 'Event',
      date: '',
      time: '',
      location: '',
      registrations: [{ name: 'Student One', email: 'student@example.edu', registeredAt: '2026-10-18T08:00:00.000Z' }]
    }
  );
  assert.deepEqual(
    filters.find(filter => filter && filter.clubId === 1),
    { clubId: 1 }
  );
});
test('managed club submissions at the supervisor stage appear in the dashboard and use workflow decisions', async t => {
  const record = {
    id: 44,
    clubId: 1,
    type: 'event',
    title: 'Test event',
    date: '2026-10-20',
    status: 'pending_pr',
    privateField: 'must not leak',
    workflow: {
      state: 'review',
      stageId: 'supervisor',
      revision: 3,
      ownerEmail: 'club@example.edu',
      approvals: [],
      assignedEmails: ['DOCTOR@EXAMPLE.EDU'],
      history: [{ action: 'submitted', actorRole: 'president', actorEmail: 'club@example.edu', at: new Date('2026-10-19T08:00:00Z') }],
      definition: {
        stages: [
          {
            id: 'supervisor',
            approvalRule: 'all_roles',
            roles: ['pr', 'supervisor'],
            permissions: { pr: ['approve'], supervisor: ['approve', 'request_changes'] },
            reviewFields: ['title', 'date'],
            editableFields: ['title']
          }
        ]
      }
    }
  };
  const calls = [];
  const { request } = await harness(t, {
    ContentRequest: { aggregate: async () => [], find: () => query([record]), findOne: () => query(record), exists: async () => true },
    workflowEngine: {
      decide: async (...args) => {
        calls.push(args);
        return { status: 'pending_pr' };
      }
    }
  });
  const dashboard = await request('/clubs/1');
  assert.equal(dashboard.status, 200);
  assert.equal(dashboard.body.requests.length, 1);
  assert.equal(dashboard.body.requests[0].title, 'Test event');
  assert.equal(dashboard.body.requests[0].workflowRevision, 3);
  assert.deepEqual(dashboard.body.requests[0].workflowEditableFields, [{ id: 'title', label: 'Title' }]);
  assert.equal(dashboard.body.requests[0].privateField, undefined);
  const decision = await request('/clubs/1/decisions/content/44', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'approve', revision: 3, comment: '' })
  });
  assert.equal(decision.status, 200);
  assert.equal(decision.body.status, 'pending_pr');
  assert.equal(calls[0][0], 'content');
  assert.equal(calls[0][1], '44');
  assert.equal(calls[0][2].role, 'supervisor');
  assert.deepEqual(calls[0][2].assignments, [{ role: 'supervisor', assignedClubIds: [1] }]);
  assert.equal(calls[0][3].revision, 3);
});
test('supervisor dashboard stops showing a multi-role stage after supervisor approval', async t => {
  const record = {
    id: 45,
    clubId: 1,
    type: 'event',
    title: 'Already reviewed',
    status: 'pending_pr',
    workflow: {
      state: 'review',
      stageId: 'combined',
      approvals: [{ role: 'supervisor', email: 'doctor@example.edu' }],
      definition: {
        stages: [
          {
            id: 'combined',
            approvalRule: 'all_roles',
            roles: ['supervisor', 'pr'],
            permissions: { supervisor: ['approve'], pr: ['approve'] },
            reviewFields: ['title'],
            editableFields: []
          }
        ]
      }
    }
  };
  const { request } = await harness(t, {
    ContentRequest: { aggregate: async () => [], find: () => query([record]), exists: async () => true }
  });
  const dashboard = await request('/clubs/1');
  assert.equal(dashboard.status, 200);
  assert.deepEqual(dashboard.body.requests, []);
});
test('anonymous, other roles, unassigned URLs and malformed IDs are denied before lookup', async t => {
  const { request, filters } = await harness(t);
  assert.equal((await request('/clubs', { headers: { 'x-account': 'none' } })).status, 401);
  assert.equal((await request('/clubs', { headers: { 'x-account': 'president' } })).status, 403);
  for (const path of ['/clubs/2', '/clubs/2/registrations', '/clubs/1e0', '/clubs/-1']) assert.equal((await request(path)).status, 404);
  assert.equal(filters.length, 0);
});
test('review writes enforce both assigned club and request ownership; do not change workflow status', async t => {
  const { request, writes, filters } = await harness(t);
  const options = {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ note: 'Please consider student accessibility.' })
  };
  assert.equal((await request('/clubs/2/reviews/content/2', options)).status, 404);
  assert.equal((await request('/clubs/1/reviews/content/999', options)).status, 404);
  assert.equal((await request('/clubs/1/reviews/content/2', options)).status, 200);
  assert.deepEqual(writes, [{ clubId: 1, supervisorId: '0123456789abcdef01234567', targetType: 'content', targetId: '2' }]);
  assert.deepEqual(filters.slice(-2), [
    { id: 999, clubId: 1 },
    { id: 2, clubId: 1 }
  ]);
  assert.equal((await request('/clubs/1/reviews/content/2', { ...options, body: '{"note":" "}' })).status, 400);
  assert.equal((await request('/clubs/1/reviews/content/2', { ...options, method: 'DELETE' })).status, 404);
});
test('missing assignments return an empty dashboard; connection and query failures return 503', async t => {
  const empty = await harness(t, {
    getAccount: async () => ({ role: 'supervisor', assignedClubIds: [] }),
    Club: { find: () => query([]) }
  });
  assert.deepEqual((await empty.request('/clubs')).body, { clubs: [] });
  assert.equal((await empty.request('/clubs/1')).status, 404);
  const unavailable = await harness(t, { databaseReady: () => false });
  assert.equal((await unavailable.request('/clubs')).status, 503);
  const failed = await harness(t, {
    Club: {
      find: () => {
        throw new Error('DB_DOWN');
      }
    }
  });
  assert.equal((await failed.request('/clubs')).status, 503);
});
test('cross-origin review writes are rejected', async t => {
  const { request, writes } = await harness(t, { sameOrigin: () => false });
  const result = await request('/clubs/1/reviews/content/2', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: '{"note":"Hi"}'
  });
  assert.equal(result.status, 403);
  assert.equal(writes.length, 0);
});

test('admin assignments require existing clubs, preserve other roles and keep sessions', async t => {
  const app = express();
  app.use(express.json());
  app.use('/api/admin', (req, res, next) =>
    req.headers['x-admin'] === 'yes' ? next() : res.status(403).json({ message: 'Admin required' })
  );
  const updates = [];
  let existing = { _id: 'doctor', email: 'doctor@example.edu', role: 'supervisor' };
  registerSupervisorAdmin(app, {
    ClubAccount: {
      findOne: async () => existing,
      findOneAndUpdate: async (filter, update) => {
        updates.push({ filter, update });
        existing = { ...existing, ...update.$set, sessionVersion: (existing.sessionVersion || 0) + 1 };
        return { ...existing, toObject: () => existing };
      }
    },
    StudentAccount: { exists: async () => false },
    Club: { countDocuments: async ({ id }) => id.$in.filter(value => value === 1).length },
    databaseReady: () => true,
    sameOrigin: () => true,
    refreshAccount: () => {}
  });
  const server = await new Promise(resolve => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const request = (ids, admin = 'yes') =>
    fetch(`http://127.0.0.1:${server.address().port}/api/admin/supervisors`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'x-admin': admin },
      body: JSON.stringify({ email: 'doctor@example.edu', assignedClubIds: ids })
    });
  assert.equal((await request([1], 'no')).status, 403);
  assert.equal((await request([])).status, 400);
  assert.equal(updates.length, 0);
  assert.equal((await request([2])).status, 400);
  assert.equal((await request([1, 1])).status, 400);
  const saved = await request([1]);
  assert.equal(saved.status, 200);
  assert.equal((await saved.json()).savedToDatabase, true);
  assert.equal(updates[0].update.$inc, undefined);
  assert.deepEqual(updates[0].update.$set.assignedClubIds, [1]);
  existing = { ...existing, role: 'dean', roleAssignments: [{ role: 'dean', clubId: 0, assignedClubIds: [], committee: '' }] };
  const savedAgain = await request([1]);
  assert.equal(savedAgain.status, 200);
  assert.equal((await savedAgain.json()).savedToDatabase, true);
  assert.deepEqual(
    updates[1].update.$set.roleAssignments.map(item => item.role),
    ['dean', 'supervisor']
  );
  assert.equal(updates.length, 2);
});

test('real session validation accepts signed supervisor accounts on another instance and rejects revoked sessions', async () => {
  const fs = require('node:fs');
  const vm = require('node:vm');
  const crypto = require('node:crypto');
  let account = { _id: 'doctor', clubId: 1, email: 'doctor@example.edu', role: 'supervisor', sessionVersion: 2, assignedClubIds: [1] };
  const context = {
    crypto,
    Buffer,
    Date,
    dbReady: true,
    sessionSecret: 'unit-test-only',
    clubAccounts: [],
    clubs: { some: () => true },
    require: name => (name === './services/staff/staff-google-auth' ? require('../services/staff/staff-google-auth') : require(name)),
    ClubAccount: { findOne: () => query(account) }
  };
  vm.createContext(context);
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
  const payload = `1.${Buffer.from(account.email).toString('base64url')}.${Date.now() + 10000}.2`;
  const cookie = `${payload}.${crypto.createHmac('sha256', context.sessionSecret).update(payload).digest('hex')}`;
  assert.equal((await context.getClubAccountFromRequest({ headers: { cookie: `miu_club=${cookie}` } })).role, 'supervisor');
  account = { ...account, sessionVersion: 3 };
  assert.equal(await context.getClubAccountFromRequest({ headers: { cookie: `miu_club=${cookie}` } }), null);
  assert.equal(await context.getClubAccountFromRequest({ headers: { cookie: `miu_club=${cookie.slice(0, -1)}x` } }), null);
});

test('Faculty Advisor profile endpoint can open one assigned club and denies any other club', async t => {
  const { request, filters } = await harness(t, {
    getAccount: async () => ({ role: 'supervisor', clubId: 1, assignedClubIds: [1, 2] }),
    Club: { find: filter => query(filter.id.$in.map(id => ({ id, name: 'Club ' + id }))) }
  });
  const first = await request('/clubs?club=1');
  const second = await request('/clubs?club=2');
  assert.deepEqual(first.body.clubs, [{ id: 1, name: 'Club 1' }]);
  assert.deepEqual(second.body.clubs, [{ id: 2, name: 'Club 2' }]);
  assert.equal((await request('/clubs?club=3')).status, 403);
  assert.equal((await request('/clubs?club=1&club=2')).status, 403);
  assert.deepEqual(filters, []);
});

test('signed dashboard choice grants only the saved role and its exact scope', async () => {
  const fs = require('node:fs');
  const vm = require('node:vm');
  const crypto = require('node:crypto');
  const account = {
    _id: 'multi',
    clubId: 1,
    email: 'staff@miuegypt.edu.eg',
    role: 'president',
    sessionVersion: 4,
    roleAssignments: [
      { role: 'president', clubId: 1, assignedClubIds: [], committee: '' },
      { role: 'supervisor', clubId: 0, assignedClubIds: [1, 2], committee: '' },
      { role: 'dean', clubId: 0, assignedClubIds: [], committee: '' }
    ]
  };
  const context = {
    crypto,
    Buffer,
    Date,
    dbReady: true,
    sessionSecret: 'unit-test-only',
    clubAccounts: [],
    clubs: { some: () => true },
    require: name => (name === './services/staff/staff-google-auth' ? require('../services/staff/staff-google-auth') : require(name)),
    ClubAccount: { findOne: () => query(account) }
  };
  vm.createContext(context);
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
  const signedCookie = (clubId, role) => context.createClubSession(account, { role, clubId });
  const supervisor = await context.getClubAccountFromRequest({ headers: { cookie: `miu_club=${signedCookie(0, 'supervisor')}` } });
  assert.equal(supervisor.role, 'supervisor');
  assert.deepEqual(supervisor.assignedClubIds, [1, 2]);
  const secondClub = await context.getClubAccountFromRequest({ headers: { cookie: `miu_club=${signedCookie(2, 'supervisor')}` } });
  assert.equal(secondClub.clubId, 2);
  assert.deepEqual(secondClub.assignedClubIds, [1, 2]);
  assert.equal(await context.getClubAccountFromRequest({ headers: { cookie: `miu_club=${signedCookie(0, 'security')}` } }), null);
  assert.equal(await context.getClubAccountFromRequest({ headers: { cookie: `miu_club=${signedCookie(7, 'supervisor')}` } }), null);
});

test('existing club middleware denies supervisor access but preserves president access', async () => {
  const fs = require('node:fs');
  const vm = require('node:vm');
  let role = 'supervisor';
  let status;
  let nextCalls = 0;
  const context = { getClubAccountFromRequest: async () => ({ role }), console };
  vm.createContext(context);
  vm.runInContext(serverPart('async function requireClubAuth('), context);
  const res = {
    status(code) {
      status = code;
      return this;
    },
    json() {}
  };
  await context.requireClubAuth({}, res, () => nextCalls++);
  assert.equal(status, 403);
  assert.equal(nextCalls, 0);
  role = 'president';
  await context.requireClubAuth({}, res, () => nextCalls++);
  assert.equal(nextCalls, 1);
});

test('private speaker downloads verify current club assignments before issuing signed URLs', async () => {
  let handler;
  let clubId = 2;
  let signed = 0;
  let status;
  let body;
  const skip = () => {};
  const app = {
    post: skip,
    patch: skip,
    get: (path, callback) => {
      if (path === '/api/speaker-requests/:id/cv') handler = callback;
    }
  };
  require('../services/speakers/speaker-request-routes').registerSpeakerRequests(app, {
    requireLiveDatabase: () => true,
    cloudinaryConfigured: true,
    getClubAccountFromRequest: async () => ({ role: 'supervisor', assignedClubIds: [1] }),
    persistence: { isValidObjectId: () => true },
    SpeakerRequest: { findById: () => query({ clubId, cvPublicId: 'private/material', cvFormat: 'pdf' }) },
    cloudinary: {
      utils: {
        private_download_url: () => {
          signed++;
          return 'https://example.test/signed';
        }
      }
    }
  });
  const res = {
    status(code) {
      status = code;
      return this;
    },
    json(value) {
      body = value;
    }
  };
  await handler({ params: { id: 'a'.repeat(24) }, query: {} }, res);
  assert.equal(status, 403);
  assert.equal(signed, 0);
  clubId = 1;
  status = 200;
  await handler({ params: { id: 'a'.repeat(24) }, query: {} }, res);
  assert.equal(status, 200);
  assert.equal(body.url, 'https://example.test/signed');
  assert.equal(signed, 1);
});

test('supervisor deletion is admin-only, role-scoped and preserves review records', async t => {
  const app = express();
  app.use(express.json());
  app.use('/api/admin', (req, res, next) =>
    req.headers['x-admin'] === 'yes' ? next() : res.status(403).json({ message: 'Admin required' })
  );
  let account = {
    _id: 'doctor-id',
    email: 'doctor@example.edu',
    role: 'supervisor',
    sessionVersion: 2,
    clubId: 1,
    assignedClubIds: [1],
    roleAssignments: [
      { role: 'supervisor', clubId: 1, assignedClubIds: [1], committee: '' },
      { role: 'dean', clubId: 0, assignedClubIds: [], committee: '' }
    ]
  };
  let failed = false;
  const filters = [];
  const removed = [];
  const refreshed = [];
  registerSupervisorAdmin(app, {
    ClubAccount: {
      findOne: filter => ({
        lean: async () => {
          if (failed) throw new Error('DB_DOWN');
          return account?.email === filter.email ? account : null;
        }
      }),
      findOneAndUpdate: (filter, update) => ({
        lean: async () => {
          filters.push(filter);
          if (!account || String(filter._id) !== account._id) return null;
          account = { ...account, ...update.$set, sessionVersion: account.sessionVersion + 1 };
          return account;
        }
      }),
      async findOneAndDelete(filter) {
        filters.push(filter);
        if (!account || String(filter._id) !== account._id) return null;
        const old = account;
        account = null;
        return old;
      }
    },
    databaseReady: () => true,
    sameOrigin: req => req.headers['x-origin'] !== 'invalid',
    isAdminEmail: email => email === 'admin@example.edu',
    removeAccount: email => removed.push(email),
    refreshAccount: value => refreshed.push(value)
  });
  const server = await new Promise(resolve => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const request = (email, headers = {}) =>
    fetch(`http://127.0.0.1:${server.address().port}/api/admin/supervisors`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', 'x-admin': 'yes', ...headers },
      body: JSON.stringify({ email })
    });
  assert.equal((await request('doctor@example.edu', { 'x-admin': 'no' })).status, 403);
  assert.equal((await request('doctor@example.edu', { 'x-origin': 'invalid' })).status, 403);
  assert.equal((await request('admin@example.edu')).status, 403);
  assert.equal(filters.length, 0);
  const removal = await request('doctor@example.edu');
  assert.equal(removal.status, 200);
  const removalResult = await removal.json();
  assert.equal(removalResult.savedToDatabase, true);
  assert.equal(removalResult.accountDeleted, false);
  assert.equal(account.role, 'dean');
  assert.deepEqual(
    account.roleAssignments.map(item => item.role),
    ['dean']
  );
  assert.deepEqual(removed, []);
  assert.equal(refreshed.length, 1);
  assert.equal((await request('doctor@example.edu')).status, 404);
  failed = true;
  assert.equal((await request('doctor@example.edu')).status, 503);
});

test('club members: live list with activity, and only the assigned advisor changes who leads', async t => {
  const person = (id, extra = {}) => ({ id, name: id, email: `${id}@miuegypt.edu.eg`, committee: 'HR', position: 'Member', ...extra });
  const members = [person('ali'), person('mona', { unassignedFrom: 'Old' }), person('sara')],
    calls = [];
  const record = (email, eventRequestId, extra = {}) => ({
    clubId: 1,
    itemType: 'event',
    eventRequestId,
    eventTitle: 'E' + eventRequestId,
    eventDate: '2026-12-01',
    email: `${email}@miuegypt.edu.eg`,
    approvalStatus: 'approved',
    ...extra
  });
  const clubs = {
    find: () => query([{ id: 2, events: [{ requestId: 50, collaboratorIds: [1] }, { requestId: 51 }] }]),
    findOne: () => query({ id: 1, name: 'Assigned', memberRoster: members })
  };
  let origin = true;
  const { request } = await harness(t, {
    Club: clubs,
    sameOrigin: () => origin,
    AttendanceRecord: {
      find: () =>
        query([
          record('mona', 10),
          record('mona', 11, { itemType: 'booth' }),
          record('mona', 50, { clubId: 2 }),
          record('ali', 51, { clubId: 2 }),
          record('ali', 10),
          record('sara', 10, { approvalStatus: 'rejected' }),
          record('stranger', 10)
        ])
    },
    clubMembers: {
      Application: { find: () => query([]) },
      buildClubMemberListing: club => ({ members: club.memberRoster }),
      leaders: async (clubId, role) => (role === 'president' ? [{ email: 'ali@miuegypt.edu.eg' }] : []),
      saveLeader: async change => {
        if (change.email.startsWith('mona')) throw Object.assign(new Error('graduated'), { status: 409 });
        calls.push(change);
      },
      remove: (req, res) => {
        calls.push({ ...req.clubAccount, id: req.params.memberId });
        res.json({ deleted: true });
      },
      sendWorkbook: (req, res) => res.json({ club: req.clubAccount.clubId, first: req.memberActivity.get('mona@miuegypt.edu.eg').rank })
    }
  });
  const list = (await request('/clubs/1/members')).body.members;
  assert.deepEqual(
    list.map(member => [member.id, member.leads, member.unassignedFrom, member.activity]),
    [
      ['ali', 'president', undefined, { events: 1, booths: 0, organized: 0, rank: 2 }],
      ['mona', '', undefined, { events: 2, booths: 1, organized: 0, rank: 1 }],
      ['sara', '', undefined, null]
    ]
  );
  const lead = (email, role, club = 1) =>
    request(`/clubs/${club}/leaders/${email}%40miuegypt.edu.eg`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role })
    }).then(result => result.status);
  assert.deepEqual(
    [await lead('sara', 'president'), await lead('ali', ''), await lead('sara', ''), await lead('mona', 'vice_president')],
    [200, 200, 409, 409]
  );
  assert.deepEqual([await lead('sara', 'head'), await lead('stranger', 'president'), await lead('sara', 'president', 2)], [400, 404, 404]);
  assert.equal((await request('/clubs/1/members/ali', { method: 'DELETE' })).status, 200);
  assert.deepEqual((await request('/clubs/1/members.xlsx')).body, { club: 1, first: 1 });
  for (const path of ['/clubs/2/members', '/clubs/2/members.xlsx']) assert.equal((await request(path)).status, 404);
  assert.equal((await request('/clubs/1/members', { headers: { 'x-account': 'president' } })).status, 403);
  origin = false;
  assert.deepEqual([await lead('sara', 'president'), (await request('/clubs/1/members/ali', { method: 'DELETE' })).status], [403, 403]);
  assert.deepEqual(calls, [
    { clubId: 1, email: 'sara@miuegypt.edu.eg', role: 'president', add: true },
    { clubId: 1, email: 'ali@miuegypt.edu.eg', role: 'president', add: false },
    { role: 'supervisor', clubId: 1, email: 'doctor@example.edu', id: 'ali' }
  ]);
});
