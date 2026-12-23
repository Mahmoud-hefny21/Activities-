const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');
const express = require('express');
const security = require('../services/security/http-security');
const values = require('../database/values');
const askAi = require('../services/platform/ask-ai');

const source = fs.readFileSync(require.resolve('../server'), 'utf8').replace(/\r/g, '');
const fragment = (from, to) => {
  const start = source.indexOf(from);
  assert.ok(start >= 0, `missing ${from}`);
  const end = source.indexOf(to, start);
  assert.ok(end > start, `missing ${to}`);
  return source.slice(start, end);
};
async function listen(t, app) {
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  return `http://127.0.0.1:${server.address().port}`;
}

// Minimal in-memory stand-in for a keyed SQL document model; updates run through the real database/values engine.
function memoryModel() {
  const rows = new Map();
  const chain = value => { const promise = Promise.resolve(value); promise.lean = () => promise; promise.select = () => promise; return promise; };
  return {
    rows,
    findOne: filter => chain([...rows.values()].find(doc => values.matches(doc, filter)) || null),
    findOneAndUpdate(filter, update, options = {}) {
      const existing = rows.get(filter.sourceHash);
      if (!existing && !options.upsert) return chain(null);
      const next = values.update(existing || { sourceHash: filter.sourceHash }, update, !existing);
      rows.set(filter.sourceHash, next);
      return chain(values.clone(next));
    },
    async deleteOne(filter) { rows.delete(filter.sourceHash); }
  };
}
function fakeRes() {
  return {
    headers: {}, code: 200, body: null,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; return this; },
    status(value) { this.code = value; return this; },
    json(value) { this.body = value; return this; }
  };
}

test('L1: ValidationError and CastError reaching the global error handler return the 422 JSON response', async t => {
  let handler;
  const context = { app: { use: fn => { handler = fn; } }, console, sendHttpErrorPage: () => assert.fail('API errors must answer JSON') };
  vm.createContext(context);
  vm.runInContext(fragment('app.use((error, req, res, next) => {', 'const connectDatabase = async'), context);
  assert.equal(typeof handler, 'function');
  const app = express();
  app.get('/api/validation', () => {
    const error = new Error('invalid'); error.name = 'ValidationError';
    error.errors = { clubName: { path: 'clubName', kind: 'required' }, 'contact.email': { path: 'contact.email', kind: 'regexp' } };
    throw error;
  });
  app.get('/api/cast', () => { const error = new Error('cast'); error.name = 'CastError'; error.path = 'eventId'; throw error; });
  app.use(handler);
  const origin = await listen(t, app);

  const validation = await fetch(origin + '/api/validation');
  assert.equal(validation.status, 422);
  assert.deepEqual(await validation.json(), {
    status: 422, code: 'VALIDATION_FAILED',
    message: 'Some submitted information needs to be corrected: club Name, contact email.',
    details: [
      { field: 'clubName', message: 'This field is required.' },
      { field: 'contact.email', message: 'Check the value entered for this field.' }
    ]
  });
  const cast = await fetch(origin + '/api/cast');
  assert.equal(cast.status, 422);
  assert.deepEqual(await cast.json(), {
    status: 422, code: 'VALIDATION_FAILED', message: 'Some submitted information needs to be corrected: event Id.',
    details: [{ field: 'eventId', message: 'Use a valid value for this field.' }]
  });
});

function loginContext({ dbReady = false } = {}) {
  // A controllable clock built on this realm's Date, so database/values still recognises the dates.
  const clock = { now: Date.UTC(2026, 11, 7, 9, 0, 0) };
  class FakeDate extends Date {
    constructor(...args) { super(...(args.length ? args : [clock.now])); }
    static now() { return clock.now; }
  }
  const context = {
    crypto, httpSecurity: security, process: { env: {} }, sessionSecret: 'fixture', dbReady, console, Date: FakeDate,
    loginAttempts: new Map(), MAX_LOGIN_FAILURES: 5, LOGIN_LOCK_MS: 15 * 60 * 1000, LoginAttempt: memoryModel()
  };
  vm.createContext(context);
  vm.runInContext(fragment('function loginAttemptKey(', "app.get('/api/student-auth/google-config'"), context);
  context.advance = ms => { clock.now += ms; };
  let ip = 0;
  context.request = (email, address) => ({ headers: {}, ip: address || `198.51.100.${++ip}`, body: { email } });
  return context;
}
async function failFrom(context, req) {
  const res = fakeRes();
  const blocked = await context.checkLoginSourceLock(req, res);
  if (blocked) return res;
  await context.countLoginSourceFailure(req, res);
  return res;
}

for (const dbReady of [false, true]) {
  const label = dbReady ? 'database' : 'memory';
  test(`M2 (${label}): failures on one account from many IPs lock that account with the generic lock response`, async () => {
    const context = loginContext({ dbReady });
    for (let i = 0; i < 4; i++) assert.equal((await failFrom(context, context.request('Admin@Example.test'))).code, 200);
    const fifth = await failFrom(context, context.request(' admin@example.test '));
    assert.equal(fifth.code, 429);
    const locked = fakeRes();
    assert.equal(await context.checkLoginSourceLock(context.request('admin@example.test'), locked), true);
    assert.equal(locked.code, 429);
    assert.equal(locked.body.message, 'Too many failed login attempts. Login is temporarily blocked. Try again in 15 minutes.');
    assert.equal(locked.headers['retry-after'], String(15 * 60));
    // Other accounts from fresh IPs are unaffected.
    assert.equal(await context.checkLoginSourceLock(context.request('other@example.test'), fakeRes()), false);
    // The same response shape as the per-IP lock: an unknown email locks identically (no account lookup).
    const ipLocked = loginContext({ dbReady });
    for (let i = 0; i < 5; i++) await failFrom(ipLocked, ipLocked.request('nobody@example.test', '203.0.113.9'));
    const ipRes = fakeRes();
    await ipLocked.checkLoginSourceLock(ipLocked.request('nobody@example.test', '203.0.113.9'), ipRes);
    assert.equal(ipRes.code, locked.code);
    assert.deepEqual(Object.keys(ipRes.body).sort(), Object.keys(locked.body).sort());
    assert.equal(ipRes.body.message, locked.body.message);
  });

  test(`M2 (${label}): lockout doubles after each later failure, up to a cap, and the first lock needs 5 failures in 15 minutes`, async () => {
    const context = loginContext({ dbReady });
    const minutes = res => Number(res.headers['retry-after']) / 60;
    // Slow guessing (one failure per 16 minutes) never reaches the first lock.
    for (let i = 0; i < 6; i++) { assert.equal((await failFrom(context, context.request('slow@example.test'))).code, 200); context.advance(16 * 60 * 1000); }
    for (let i = 0; i < 4; i++) await failFrom(context, context.request('staff@example.test'));
    assert.equal(minutes(await failFrom(context, context.request('staff@example.test'))), 15);
    // Each later failure (after the previous lock ends) locks twice as long, capped at 240 minutes.
    for (const lock of [30, 60, 120, 240, 240]) {
      context.advance(4 * 60 * 60 * 1000 + 1000);
      const res = await failFrom(context, context.request('staff@example.test'));
      assert.equal(res.code, 429);
      assert.equal(minutes(res), lock);
    }
  });

  test(`M2 (${label}): a successful login resets the per-account counter`, async () => {
    const context = loginContext({ dbReady });
    for (let i = 0; i < 4; i++) await failFrom(context, context.request('club@example.test'));
    assert.equal(await context.clearLoginSourceFailures(context.request('club@example.test'), fakeRes()), true);
    for (let i = 0; i < 4; i++) assert.equal((await failFrom(context, context.request('club@example.test'))).code, 200);
    // Requests without an email (Google sign-in) never touch an account counter.
    assert.equal(await context.checkLoginSourceLock({ headers: {}, ip: '192.0.2.50', body: {} }, fakeRes()), false);
  });
}

test('L3: password reset is limited per IP across emails as well as per IP and email', async () => {
  const context = { crypto, httpSecurity: security, process: { env: {} }, sessionSecret: 'fixture', dbReady: true, console, Date, PasswordRecoveryRateLimit: memoryModel() };
  vm.createContext(context);
  vm.runInContext(fragment('function loginAttemptKey(', 'async function loginLockExpiry('), context);
  vm.runInContext(fragment('const PASSWORD_RESET_TTL_MS', '// Saves a new reset link'), context);
  const attempt = async (email, ip = '192.0.2.7') => {
    const res = fakeRes(); let passed = false;
    await context.limitPasswordResetRequests({ headers: {}, ip, body: { email } }, res, () => { passed = true; });
    return { passed, res };
  };
  for (let i = 0; i < 10; i++) assert.equal((await attempt(`person${i}@example.test`)).passed, true);
  const blocked = await attempt('person10@example.test');
  assert.equal(blocked.passed, false);
  assert.equal(blocked.res.code, 429);
  assert.deepEqual(Object.keys(blocked.res.body), ['message']);
  assert.equal(blocked.res.body.message, 'Too many password recovery requests. Please try again in 15 minutes.');
  assert.equal((await attempt('person10@example.test', '192.0.2.8')).passed, true);
});

test('Password reset: the emailed link works, and is taken back when the email cannot be sent', async () => {
  const saved = [], removed = [], sent = [];
  const context = { crypto, URL, Date, console: { error() {} }, process: { env: { EMAIL_FROM: 'site@example.test' } }, PASSWORD_RESET_TTL_MS: 60000,
    hashResetToken: token => crypto.createHash('sha256').update(token).digest('hex'),
    PasswordResetToken: {
      findOneAndUpdate: async (filter, update) => { saved.push(update.$set); },
      findOne: filter => ({ lean: async () => saved.find(item => item.tokenHash === filter.tokenHash && item.email === filter.email) }),
      deleteOne: async filter => { removed.push(filter.tokenHash); }
    } };
  vm.createContext(context);
  vm.runInContext(fragment('async function sendPasswordResetLink(', 'async function requestClubPasswordReset('), context);
  const send = transporter => context.sendPasswordResetLink({ email: 'head@example.test', transporter, baseUrl: 'https://example.test', mail: url => ({ subject: 'Reset', text: url }) });
  await send({ sendMail: async message => { sent.push(message); } });
  const link = new URL(sent[0].text);
  assert.equal(link.pathname, '/pages/reset-password.html');
  assert.equal(saved[0].tokenHash, context.hashResetToken(link.searchParams.get('token')), 'only the hash is stored');
  assert.deepEqual([sent[0].from, sent[0].to, sent[0].subject, removed.length], ['site@example.test', 'head@example.test', 'Reset', 0]);
  await assert.rejects(send({ sendMail: async () => { throw new Error('SMTP down'); } }), /SMTP down/);
  assert.deepEqual(removed, [saved[1].tokenHash]);
});

test('M1: Ask AI stops paid model calls after the daily limit and answers from site data instead', async t => {
  const saved = { key: process.env.OPENAI_API_KEY, limit: process.env.ASK_AI_DAILY_LIMIT, fetch: global.fetch };
  t.after(() => {
    for (const [name, value] of [['OPENAI_API_KEY', saved.key], ['ASK_AI_DAILY_LIMIT', saved.limit]]) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
    global.fetch = saved.fetch;
    askAi.resetDailyAiBudget();
  });
  process.env.OPENAI_API_KEY = 'test-key';
  process.env.ASK_AI_DAILY_LIMIT = '2';
  askAi.resetDailyAiBudget();
  let modelCalls = 0;
  global.fetch = async (url, init) => {
    if (String(url).startsWith('https://api.openai.com/')) {
      modelCalls++;
      return new Response(JSON.stringify({ output: [{ content: [{ type: 'output_text', text: 'Model answer.' }] }] }), { status: 200 });
    }
    return saved.fetch(url, init);
  };
  const app = express();
  app.use(express.json());
  app.use('/api/ask-ai', askAi.createAskAiRouter({ getPublicClubs: async () => [] }));
  const origin = await listen(t, app);
  const ask = () => saved.fetch(origin + '/api/ask-ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'Which clubs are open?' }) });
  for (let i = 0; i < 2; i++) {
    const res = await ask();
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.mode, 'ai'); assert.equal(body.answer, 'Model answer.');
  }
  const over = await ask();
  assert.equal(over.status, 200);
  const body = await over.json();
  assert.equal(body.mode, 'site-data');
  assert.equal(body.notice, '');
  assert.ok(body.answer.length > 0);
  assert.equal(modelCalls, 2);
});

test('M1: the Ask AI budget resets each UTC day and falls back to 500 for invalid limits', t => {
  const saved = process.env.ASK_AI_DAILY_LIMIT;
  t.after(() => { if (saved === undefined) delete process.env.ASK_AI_DAILY_LIMIT; else process.env.ASK_AI_DAILY_LIMIT = saved; askAi.resetDailyAiBudget(); });
  askAi.resetDailyAiBudget();
  process.env.ASK_AI_DAILY_LIMIT = '1';
  assert.equal(askAi.takeDailyAiBudget(new Date('2026-12-07T23:59:00Z')), true);
  assert.equal(askAi.takeDailyAiBudget(new Date('2026-12-07T23:59:30Z')), false);
  assert.equal(askAi.takeDailyAiBudget(new Date('2026-12-08T00:00:01Z')), true);
  process.env.ASK_AI_DAILY_LIMIT = '0';
  assert.equal(askAi.takeDailyAiBudget(new Date('2026-12-09T00:00:00Z')), false);
  process.env.ASK_AI_DAILY_LIMIT = 'lots';
  askAi.resetDailyAiBudget();
  let allowed = 0;
  for (let i = 0; i < 600; i++) if (askAi.takeDailyAiBudget(new Date('2026-12-10T12:00:00Z'))) allowed++;
  assert.equal(allowed, 500);
});
