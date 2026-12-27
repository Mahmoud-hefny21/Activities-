const test = require('node:test');
const { serverSource } = require('./helpers/server-source');
const assert = require('node:assert/strict');
const express = require('express');
const vm = require('node:vm');
const crypto = require('node:crypto');

async function fixture(t, options = {}) {
  const registrations = [];
  const event = {
    id: 10,
    type: 'event',
    title: 'MIU event',
    date: '2099-10-15',
    registrationEnabled: true,
    attendanceAudience: 'members',
    ...options.event
  };
  const query = value => ({
    select() {
      return this;
    },
    session() {
      return this;
    },
    then(resolve, reject) {
      return Promise.resolve(value).then(resolve, reject);
    },
    read() {
      return this;
    },
    readConcern() {
      return this;
    },
    lean: async () => value
  });
  const app = express();
  app.use(express.json());
  const records = {
    UniversityContent: { updateOne: async () => {}, findOne: () => query(options.dbFailure ? null : event) },
    Club: {
      findOne: filter => query((options.members || []).includes(filter['memberRoster.email']) ? { id: 1 } : null),
      find: filter => query((options.members || []).includes(filter['memberRoster.email']) ? [{ id: 1 }] : [])
    },
    Application: {
      findOne: filter => query((options.accepted || []).includes(filter.email) ? { clubId: 2 } : null),
      find: filter => query((options.accepted || []).includes(filter.email) ? [{ clubId: 2 }] : [])
    },
    EventRegistration: {
      findOne: filter => query(registrations.find(record => record.email === filter.email) || null),
      countDocuments: () => query(registrations.length),
      create: async ([value]) => {
        const record = { ...value, _id: String(registrations.length + 1) };
        registrations.push(record);
        return [record];
      },
      findById: id => query(registrations.find(record => record._id === id) || null)
    }
  };
  const context = {
    app,
    ...records,
    crypto,
    getStudentAccountFromRequest: async () => null,
    persistence: { startSession: async () => ({ withTransaction: async fn => fn(), endSession: async () => {} }) },
    cleanText: (value, max) =>
      String(value || '')
        .trim()
        .slice(0, max),
    requireLiveDatabase(res) {
      if (!options.databaseDown) return true;
      res.status(503).json({ message: 'Database unavailable.' });
      return false;
    },
    isSameOriginRequest: () => true,
    hydrateStudentProfile: options.hydrateStudent || (async account => account),
    requireStudentAuth(req, res, next) {
      const user = req.headers['x-student'];
      if (!user || user === 'none') return res.status(401).json({ message: 'Sign in with your MIU student account.' });
      req.studentAccount = { _id: user, name: `Account ${user}`, email: `${user}@miuegypt.edu.eg` };
      return next();
    },
    console,
    require: name => (name.startsWith('./services/') ? require('../' + name.slice(2)) : require(name))
  };
  vm.createContext(context);
  const source = serverSource();
  const start = source.indexOf('async function requireMiuMemberRegistrationAuth');
  const end = source.indexOf('// Attendance sessions are backed by the database.', start);
  assert.ok(start >= 0 && end > start);
  vm.runInContext(source.slice(start, end), context);
  const server = await new Promise(resolve => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  async function request(method, user, body = {}) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/university-content/10/registrations`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(user ? { 'x-student': user } : {}) },
      ...(method === 'GET' ? {} : { body: JSON.stringify(body) })
    });
    return { status: response.status, data: await response.json() };
  }
  return { request, registrations };
}

test('member-only MIU registration requires login, checks membership and saves verified account identity', async t => {
  const f = await fixture(t, { members: ['member@miuegypt.edu.eg'] });
  {
    const out = await f.request('GET', null);
    assert.equal(out.status, 200);
    assert.equal(out.data.signedIn, false);
    assert.equal(out.data.registered, undefined);
  }
  assert.equal((await f.request('POST', null)).status, 401);
  assert.equal((await f.request('GET', 'outsider')).data.eligible, false);
  assert.equal((await f.request('POST', 'outsider', { name: 'Forged', email: 'member@miuegypt.edu.eg' })).status, 403);
  assert.equal((await f.request('POST', 'member', { name: 'Forged', email: 'victim@miuegypt.edu.eg' })).status, 201);
  assert.equal(f.registrations[0].name, 'Account member');
  assert.equal(f.registrations[0].email, 'member@miuegypt.edu.eg');
  assert.equal((await f.request('GET', 'member')).data.registered, true);
});

test('all-student MIU registration requires student login and uses profile identity; database failure stays visible', async t => {
  const f = await fixture(t, { event: { attendanceAudience: 'all_students' } });
  {
    const out = await f.request('GET', null);
    assert.equal(out.status, 200);
    assert.equal(out.data.signedIn, false);
    assert.equal(out.data.registered, undefined);
  }
  assert.equal((await f.request('POST', null)).status, 401);
  assert.equal((await f.request('POST', null, { name: 'Guest', email: 'guest@example.edu' })).status, 401);
  assert.equal((await f.request('POST', 'student1', { name: 'Forged', email: 'forged@example.edu' })).status, 201);
  assert.equal(f.registrations[0].name, 'Account student1');
  assert.equal(f.registrations[0].email, 'student1@miuegypt.edu.eg');
  const down = await fixture(t, { databaseDown: true });
  assert.equal((await down.request('POST', 'student1', {})).status, 503);
});

test('MIU registration uses the hydrated name without accepting a different identity from the request', async t => {
  const f = await fixture(t, {
    event: { attendanceAudience: 'all_students' },
    hydrateStudent: async account => ({ ...account, name: 'Roster Student' })
  });
  assert.equal((await f.request('POST', 'student1', { name: 'Forged', email: 'forged@example.edu' })).status, 201);
  assert.equal(f.registrations[0].name, 'Roster Student');
  assert.equal(f.registrations[0].studentAccountId, 'student1');
});
