const test = require('node:test');
const { serverSource } = require('./helpers/server-source');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const crypto = require('node:crypto');
const express = require('express');
const { ClubAccount: AccountModel } = require('../database/app-models');
const { registerSupervisorAdmin } = require('../services/staff/supervisor-admin');
const { registerStaffAccountAdmin } = require('../services/staff/staff-account-admin');
const { matchesAccountPassword, hashAccountPassword } = require('../services/accounts/account-passwords');
const source = serverSource();
const firstPassword = 'Test-first-password-123';

async function fixture(t) {
  const records = new Map();
  let failConfirmation = false;
  let studentShadow = null;
  function query(value, { confirmation = false } = {}) {
    return {
      select() {
        return this;
      },
      sort() {
        return this;
      },
      async lean() {
        if (confirmation && failConfirmation) throw new Error('READ_CONFIRMATION_FAILED');
        return value?.toObject ? value.toObject() : value;
      },
      then(resolve, reject) {
        return Promise.resolve(value).then(resolve, reject);
      }
    };
  }
  const ClubAccount = {
    findOne: filter => query(records.get(filter.email) || null, { confirmation: true }),
    async create(value) {
      const account = new AccountModel(value);
      await account.validate();
      records.set(value.email, account);
      return account;
    },
    findOneAndUpdate(filter, update) {
      const account = [...records.values()].find(record => String(record._id) === String(filter._id));
      if (
        !account ||
        (filter.role && account.role !== filter.role) ||
        (filter.sessionVersion !== undefined && account.sessionVersion !== filter.sessionVersion)
      )
        return query(null);
      Object.assign(account, update.$set);
      account.sessionVersion += update.$inc?.sessionVersion || 0;
      return query(account);
    }
  };
  const app = express();
  app.use(express.json());
  const context = {
    reverseAttendanceService: { bindDevice: async () => {} },
    app,
    crypto,
    ClubAccount,
    StudentAccount: { findOne: () => query(studentShadow) },
    dbReady: true,
    clubAccounts: [],
    checkLoginSourceLock: async () => false,
    countLoginSourceFailure: async () => false,
    clearLoginSourceFailures: async () => true,
    recordSuccessfulSignIn: async () => {},
    syncPersonToClubs: async () => {},
    emailMatches: () => false,
    passwordMatches: async () => false,
    clubPasswordMatches: matchesAccountPassword,
    setClubSessionCookie: (req, res) => res.setHeader('Set-Cookie', 'test-only'),
    secureCookieSuffix: () => '',
    console: { error() {} }
  };
  vm.createContext(context);
  const start = source.indexOf("app.post('/api/auth/login',");
  const end = source.indexOf("app.post('/api/admin/setup'", start);
  vm.runInContext(source.slice(start, end), context);
  app.use('/api/admin', (req, res, next) =>
    req.headers['x-admin'] === 'yes' ? next() : res.status(403).json({ message: 'Admin required' })
  );
  const deps = {
    ClubAccount,
    Graduate: require('./helpers/graduates.cjs').graduatesOf(),
    Club: { countDocuments: async () => 1 },
    StudentAccount: { exists: async () => false },
    databaseReady: () => true,
    sameOrigin: () => true,
    refreshAccount: account => {
      context.clubAccounts = [account];
    }
  };
  registerSupervisorAdmin(app, deps);
  registerStaffAccountAdmin(app, deps);
  const server = await new Promise(resolve => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  async function request(path, body, method = 'PUT') {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'x-admin': 'yes' },
      body: JSON.stringify(body)
    });
    return { status: response.status, body: await response.json() };
  }
  return {
    records,
    request,
    fail: () => {
      failConfirmation = true;
    },
    shadow: value => {
      studentShadow = value;
    }
  };
}

test('no staff account gets a password from Admin: the one that is sent is ignored', async t => {
  const state = await fixture(t);
  for (const [path, role] of [
    ['/api/admin/supervisors', 'supervisor'],
    ['/api/admin/staff-accounts', 'pr'],
    ['/api/admin/staff-accounts', 'president']
  ]) {
    const email = `${role}@miuegypt.edu.eg`,
      payload = { email, role, assignedClubIds: role === 'pr' ? [] : [1], password: firstPassword, confirmPassword: firstPassword };
    for (const time of ['created', 'edited']) assert.equal((await state.request(path, payload)).status, 200, `${role} ${time}`);
    assert.equal(state.records.get(email).sessionVersion, 0, 'an edit signs nobody out');
    assert.equal((await state.request('/api/auth/login', { email, password: firstPassword }, 'POST')).status, 401, role);
  }
  assert.equal(
    (await state.request('/api/admin/supervisors', { email: 'someone@edu.eg', assignedClubIds: [1], password: firstPassword })).status,
    400,
    'only an MIU email can sign in'
  );
});
test('an unconfirmed database read never reports success', async t => {
  const state = await fixture(t);
  state.fail();
  assert.equal(
    (await state.request('/api/admin/staff-accounts', { email: 'staff@miuegypt.edu.eg', role: 'pr', assignedClubIds: [] })).status,
    503
  );
});
test('a student record cannot sign in to a staff account', async t => {
  const state = await fixture(t);
  const email = 'staff@miuegypt.edu.eg';
  assert.equal((await state.request('/api/admin/staff-accounts', { email, role: 'pr', assignedClubIds: [] })).status, 200);
  state.shadow({ email, ...(await hashAccountPassword(firstPassword)) });
  assert.equal((await state.request('/api/auth/login', { email, password: firstPassword }, 'POST')).status, 401);
});
