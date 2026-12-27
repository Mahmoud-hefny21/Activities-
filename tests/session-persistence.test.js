const test = require('node:test');
const { serverSource, serverPart } = require('./helpers/server-source');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const crypto = require('node:crypto');
const source = serverSource();
test('staff session renews during use, survives a day of inactivity, and still enforces revocation and inactivity expiry', async () => {
  let now = Date.now();
  let account = { email: 'fixture@example.test', clubId: 1, role: 'president', sessionVersion: 3 };
  const context = {
    crypto,
    Buffer,
    Date: { now: () => now },
    sessionSecret: 'fixture-stable-secret',
    dbReady: true,
    clubAccounts: [],
    clubs: { some: () => true },
    ClubAccount: { findOne: () => ({ lean: async () => account }) },
    ensureReady: async () => {
      context.dbReady = true;
    },
    secureCookieSuffix: () => '',
    require: name => (name === './services/staff/staff-google-auth' ? require('../services/staff/staff-google-auth') : require(name))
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
  const cookie = context.createClubSession(account);
  assert.equal(cookie.split('.')[0], 'c2');
  assert.equal(Number(cookie.split('.')[3]) - now, 30 * 24 * 60 * 60 * 1000);
  now += 24 * 60 * 60 * 1000;
  const req = { headers: { cookie: 'miu_club=' + cookie } };
  context.dbReady = false;
  assert.equal((await context.getClubAccountFromRequest(req)).email, account.email);
  account = { ...account, sessionVersion: 4 };
  assert.equal(await context.getClubAccountFromRequest(req), null);
  account = { ...account, sessionVersion: 3 };
  now += 24 * 24 * 60 * 60 * 1000;
  let renewedCookie = '';
  const response = {
    headersSent: false,
    append: (_name, value) => {
      renewedCookie = value;
    }
  };
  assert.equal((await context.getClubAccountFromRequest(req, response)).email, account.email);
  assert.match(renewedCookie, /Max-Age=2592000; HttpOnly; SameSite=Strict; Path=\//);
  const nextCookie = renewedCookie.match(/miu_club=([^;]+)/)[1];
  assert.equal(Number(nextCookie.split('.')[3]) - now, 30 * 24 * 60 * 60 * 1000);
  now += 30 * 24 * 60 * 60 * 1000 + 1;
  const expiredReq = { headers: { cookie: 'miu_club=' + nextCookie } };
  assert.equal(await context.getClubAccountFromRequest(expiredReq), null);
});
test('administrator tokens and persistent cookies share a thirty-day expiry and retain secure cookie flags', () => {
  const now = Date.now(),
    context = {
      crypto,
      Date: { now: () => now },
      sessionSecret: 'fixture-stable-secret',
      adminAuthState: { sessionVersion: 9 },
      getConfiguredAdminEmail: () => 'fixture@example.test',
      secureCookieSuffix: () => 'Secure;'
    };
  vm.createContext(context);
  vm.runInContext(serverPart('function createAdminSession('), context);
  vm.runInContext(serverPart('function setAdminSessionCookie('), context);
  let cookie;
  context.setAdminSessionCookie(
    {},
    {
      setHeader: (_name, value) => {
        cookie = value;
      }
    }
  );
  assert.equal(cookie.split('=')[1].split('.')[0], 'a2');
  assert.equal(Number(cookie.split('=')[1].split('.')[1]) - now, 30 * 24 * 60 * 60 * 1000);
  assert.match(cookie, /Max-Age=2592000; HttpOnly; SameSite=Strict; Path=\/;Secure;/);
});

test('active administrator sessions renew before expiry and retain the same revocation version', async () => {
  let now = Date.now();
  const context = {
    crypto,
    Buffer,
    Date: { now: () => now },
    sessionSecret: 'fixture-stable-secret',
    adminAuthState: { sessionVersion: 9 },
    getConfiguredAdminEmail: () => 'fixture@example.test',
    secureCookieSuffix: () => '',
    loadAdminAuthState: async () => ({ sessionVersion: 9 })
  };
  vm.createContext(context);
  vm.runInContext(
    serverPart(
      'function createAdminSession(',
      'async function isSoftwareDevelopmentSession(',
      'async function isAdminSessionValid(',
      'async function isMiuAdminCookieValid(',
      'function setAdminSessionCookie('
    ),
    context
  );
  const original = context.createAdminSession();
  now += 24 * 24 * 60 * 60 * 1000;
  const req = { headers: { cookie: `miu_admin=${original}` } };
  let renewedCookie = '';
  const response = {
    headersSent: false,
    append: (_name, value) => {
      renewedCookie = value;
    }
  };
  assert.equal(await context.isAdminSessionValid(req, response), true);
  assert.match(renewedCookie, /Max-Age=2592000; HttpOnly; SameSite=Strict; Path=\//);
  const token = renewedCookie.match(/miu_admin=([^;]+)/)[1];
  assert.equal(Number(token.split('.')[1]) - now, 30 * 24 * 60 * 60 * 1000);
  assert.equal(Number(token.split('.')[2]), 9);
});

test('a club created by another server instance is loaded once, when it is first needed', async () => {
  const vm = require('node:vm');
  const source = serverSource();
  const start = source.indexOf('async function loadMissingClubs');
  const queries = [],
    clubs = [{ id: 1 }];
  const context = {
    dbReady: true,
    clubs,
    toApiRecord: ({ _id, ...record }) => record,
    Club: {
      find: ({ id }) => {
        queries.push([...id.$in]);
        return { lean: async () => id.$in.filter(value => value === 2).map(value => ({ _id: 'x', id: value, name: 'New club' })) };
      }
    }
  };
  vm.createContext(context);
  vm.runInContext(source.slice(start, source.indexOf('const withLoadedClub', start)), context);
  await context.loadMissingClubs([1, 0, undefined, 'abc']);
  assert.deepEqual(queries, []);
  await Promise.all([context.loadMissingClubs([2, 2, 1]), context.loadMissingClubs(['2'])]);
  assert.deepEqual(clubs, [{ id: 1 }, { id: 2, name: 'New club' }]);
  await context.loadMissingClubs([2]);
  assert.deepEqual(queries, [[2], [2]]);
});
