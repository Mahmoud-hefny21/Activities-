const test = require('node:test');
const { serverSource, serverPart } = require('./helpers/server-source');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('delegated administrator requires a live verified modern staff session and loses access on role change', async () => {
  const method = serverPart(
    'async function isSoftwareDevelopmentSession(',
    'async function isAdminSessionValid(',
    'async function isMiuAdminCookieValid('
  );
  let account = { role: 'software_development' };
  const context = {
    dbReady: true,
    Buffer,
    crypto: require('node:crypto'),
    sessionSecret: 'test-session-secret',
    clubAccounts: [],
    persistence: { isSqlProvider: false },
    readAdminSessionData: require('../services/admin/admin-session-read').readAdminSessionData,
    getClubAccountFromRequest: async () => account,
    ensureReady: async () => {},
    loadAdminAuthState: async () => null,
    getConfiguredAdminEmail: () => 'admin@example.test',
    createAdminSession: () => 'refreshed-session',
    secureCookieSuffix: () => ''
  };
  vm.createContext(context);
  vm.runInContext(method, context);
  const request = { headers: { cookie: 'miu_club=0.email.expiry.1.signature' } };
  assert.equal(await context.isAdminSessionValid(request), true);
  account = { role: 'dean' };
  assert.equal(await context.isAdminSessionValid(request), false);
  account = null;
  assert.equal(await context.isAdminSessionValid(request), false);
  account = { role: 'software_development' };
  context.dbReady = false;
  context.ensureReady = async () => {};
  await assert.rejects(context.isAdminSessionValid(request), { code: 'DATABASE_UNAVAILABLE' });
  context.ensureReady = async () => {
    context.dbReady = true;
  };
  assert.equal(await context.isAdminSessionValid(request), true);
  assert.equal(await context.isAdminSessionValid({ headers: { cookie: 'miu_club=0.expiry.signature' } }), false);
});

test('Software Development team receives the full admin guard even without global password setup', async () => {
  const source = serverSource();
  const method = source.slice(
    source.indexOf('async function requireAdmin(req, res, next) {'),
    source.indexOf('function clubPasswordMatches')
  );
  let delegated = true;
  let nextCalled = false;
  let statusCode = 0;
  const context = {
    isSoftwareDevelopmentSession: async () => delegated,
    hasAdminPassword: () => false,
    isAdminSessionValid: async () => false,
    console
  };
  vm.createContext(context);
  vm.runInContext(method, context);
  const response = {
    status(code) {
      statusCode = code;
      return this;
    },
    json() {
      return this;
    }
  };
  await context.requireAdmin({ headers: { cookie: 'signed-staff-session' } }, response, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
  delegated = false;
  nextCalled = false;
  statusCode = 0;
  await context.requireAdmin({ headers: {} }, response, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(statusCode, 503);
});

function navigation(referrer, stored = null, type = 'navigate', inner = () => null) {
  const code = fs.readFileSync(require.resolve('../public/assets/js/layout.js'), 'utf8').split('window.formatSiteTime')[0];
  const calls = [];
  const location = {
    origin: 'https://clubs.example',
    href: 'https://clubs.example/current',
    pathname: '/current',
    search: '',
    hash: '',
    assign: value => calls.push(value)
  };
  const context = {
    URL,
    location,
    window: { performance: { getEntriesByType: () => [{ type }] } },
    history: { length: 4, back: () => calls.push('history-back') },
    document: { referrer, addEventListener() {} },
    sessionStorage: { getItem: () => JSON.stringify(stored), setItem() {} }
  };
  vm.runInNewContext(code, context);
  context.window.miuInnerView = inner(calls);
  context.window.miuGoBack('/fallback');
  return calls;
}
test('Back returns to same-site context and excludes external or login pages', () => {
  assert.deepEqual(navigation('https://clubs.example/events'), ['history-back']);
  assert.deepEqual(navigation('https://outside.example/'), ['/fallback']);
  assert.deepEqual(
    navigation('https://clubs.example/pages/applicant-login.html', { current: '/pages/applicant-login.html', stack: ['/events'] }),
    ['/events']
  );
  // The browser restored the sign-in page from memory and it left again: never to the dashboard just left.
  assert.deepEqual(navigation('https://clubs.example/pages/applicant-login.html', { current: '/dashboard', stack: ['/events'] }), [
    '/events'
  ]);
  assert.deepEqual(navigation('https://clubs.example/pages/applicant-login.html', { current: '/dashboard', stack: [] }), ['/fallback']);
  // Back opened this page as a new one: the next Back goes further, not to the page it came from.
  assert.deepEqual(navigation('https://clubs.example/dashboard', { returning: '/current', stack: ['/events'] }), ['/events']);
  assert.deepEqual(navigation('https://clubs.example/dashboard', { returning: '/current', stack: [] }), ['/fallback']);
  assert.deepEqual(navigation('https://clubs.example/dashboard', { signedOut: true }), ['/fallback']);
  assert.deepEqual(navigation('', { current: '/current', previous: '/events' }), ['/events']);
  assert.deepEqual(navigation(''), ['/fallback']);
  // One report open over its list: Back closes it and leaves the page alone.
  assert.deepEqual(
    navigation('https://clubs.example/events', null, 'navigate', calls => ({ url: '/list', back: () => calls.push('list') })),
    ['list']
  );
  // After the browser's Back: never forward again to the page just left.
  assert.deepEqual(navigation('', { current: '/left', stack: ['/current'] }, 'back_forward'), ['/fallback']);
  assert.deepEqual(navigation('', { current: '/left', stack: ['/events', '/current'] }, 'back_forward'), ['/events']);
});

test('descriptive Exit buttons return to the single saved previous page', () => {
  const source = fs.readFileSync(require.resolve('../public/assets/js/layout.js'), 'utf8').split('window.formatSiteTime')[0];
  const calls = [];
  let clickListener;
  const location = {
    origin: 'https://clubs.example',
    href: 'https://clubs.example/current',
    pathname: '/current',
    search: '',
    hash: '',
    assign: value => calls.push(value)
  };
  const context = {
    URL,
    location,
    window: {},
    history: { length: 8, back: () => calls.push('history-back') },
    document: {
      referrer: '',
      addEventListener: (name, callback) => {
        if (name === 'click') clickListener = callback;
      }
    },
    sessionStorage: { getItem: () => JSON.stringify({ current: '/current', previous: '/immediate' }), setItem() {} }
  };
  vm.runInNewContext(source, context);
  const control = { textContent: 'Exit to dashboard', hasAttribute: () => false, getAttribute: () => '/fallback', closest: () => null };
  const event = { button: 0, target: { closest: () => control }, preventDefault() {}, stopImmediatePropagation() {} };
  clickListener(event);
  assert.deepEqual(calls, ['/immediate']);
});

test('Back buttons with a leading arrow go back to the previous page, and multi-step Back never bounces forward', () => {
  const source = fs.readFileSync(require.resolve('../public/assets/js/layout.js'), 'utf8').split('window.formatSiteTime')[0];
  const calls = [];
  let clickListener;
  const storage = new Map();
  const location = {
    origin: 'https://clubs.example',
    href: 'https://clubs.example/page-a',
    pathname: '/page-a',
    search: '',
    hash: '',
    assign: value => calls.push(value)
  };
  const context = {
    URL,
    location,
    window: {},
    history: { length: 5, back: () => calls.push('history-back') },
    document: {
      referrer: '',
      addEventListener: (name, callback) => {
        if (name === 'click') clickListener = callback;
      }
    },
    sessionStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) }
  };
  vm.runInNewContext(source, context);

  // Navigate A -> B -> C via SPA push, then POP back to B, then click "← Back" on B -> must go back toward A, never forward to C.
  location.pathname = '/page-b';
  location.href = 'https://clubs.example/page-b';
  context.window.MiuLayout.recordNavigation('/page-a', true);
  location.pathname = '/page-c';
  location.href = 'https://clubs.example/page-c';
  context.window.MiuLayout.recordNavigation('/page-b', true);
  location.pathname = '/page-b';
  location.href = 'https://clubs.example/page-b';
  context.window.MiuLayout.recordNavigation('/page-c', false);

  const arrowBack = { textContent: '← Back', hasAttribute: () => false, getAttribute: () => '/', closest: () => null };
  clickListener({ button: 0, target: { closest: () => arrowBack }, preventDefault() {}, stopImmediatePropagation() {} });
  assert.deepEqual(calls, ['history-back']);

  // Quiz step-back button ([data-fq-back]) must not be hijacked by page-level Back.
  let prevented = false;
  const quizBack = { textContent: '← Back', hasAttribute: name => name === 'data-fq-back', getAttribute: () => null, closest: () => null };
  clickListener({
    button: 0,
    target: { closest: () => quizBack },
    preventDefault() {
      prevented = true;
    },
    stopImmediatePropagation() {}
  });
  assert.equal(prevented, false);
});
