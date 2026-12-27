const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { staticAssetHeaders } = require('../services/platform/static-assets');
const { createSharedRevisionPoller, serveSqlPublicDataStream } = require('../services/platform/sql-public-data-stream');

function headersFor(requestPath, hostname = 'miu.example.edu') {
  const set = {};
  const res = {
    req: { hostname, path: requestPath },
    setHeader: (name, value) => {
      set[name] = value;
    }
  };
  staticAssetHeaders(res, path.join('/srv/public', requestPath));
  return set;
}

test('hashed chunks are immutable and CDN-cacheable', () => {
  for (const url of [
    '/assets/react/chunks/client-BqV-FI-Z.js',
    '/assets/react/chunks/booths-CVQSxKEm.js',
    '/assets/react/chunks/style-AbCd1234.css'
  ]) {
    assert.deepEqual(headersFor(url), { 'Cache-Control': 'public, max-age=31536000, immutable' });
  }
});

test('every real chunk on disk gets the immutable policy', () => {
  const dir = path.join(__dirname, '../public/assets/react/chunks');
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir).filter(file => /\.(js|css)$/.test(file))) {
    assert.match(headersFor('/assets/react/chunks/' + name)['Cache-Control'], /immutable/, name);
  }
});

test('unhashed code, ?v= assets, the service worker and the manifest keep revalidating', () => {
  for (const url of [
    '/assets/react/home-page.js',
    '/assets/js/shared.js',
    '/assets/js/pwa-register.js',
    '/assets/css/base.css',
    '/assets/react/modal-controls.css',
    '/assets/react/pages/applicant-login.js',
    '/assets/js/calendar.js',
    '/assets/manifest.webmanifest',
    '/assets/x.json'
  ]) {
    // express.static strips the query string from req.path, so ?v= requests look like these.
    assert.deepEqual(headersFor(url), { 'Cache-Control': 'no-cache, must-revalidate', 'CDN-Cache-Control': 'no-store' }, url);
  }
});

test('service worker and root pwa files are never given a long cache', () => {
  for (const url of ['/sw.js', '/manifest.webmanifest', '/offline.html']) {
    assert.deepEqual(headersFor(url), {}, url);
    assert.doesNotMatch(JSON.stringify(headersFor(url)), /immutable|max-age/);
  }
  assert.doesNotMatch(headersFor('/assets/js/pwa-register.js')['Cache-Control'], /immutable|max-age/);
});

test('images under /assets/img are cached for a day with background revalidation', () => {
  for (const url of ['/assets/img/brand/miu-logo-dark.webp', '/assets/img/brand/miu-logo-print.png']) {
    assert.deepEqual(headersFor(url), { 'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800' });
  }
});

test('localhost keeps no-store for everything, including chunks and images', () => {
  for (const host of ['localhost', '127.0.0.1', '::1']) {
    for (const url of ['/assets/react/chunks/client-BqV-FI-Z.js', '/assets/img/brand/miu-logo-dark.webp', '/assets/css/base.css']) {
      assert.deepEqual(headersFor(url, host), { 'Cache-Control': 'no-store, no-cache, must-revalidate' });
    }
  }
});

test('vercel.json agrees with the server policy for chunks', () => {
  const rules = JSON.parse(fs.readFileSync(path.join(__dirname, '../vercel.json'), 'utf8')).headers;
  const chunk = rules.find(rule => rule.source === '/assets/react/chunks/(.*)');
  assert.equal(chunk.headers[0].value, 'public, max-age=31536000, immutable');
  assert.ok(
    rules.indexOf(chunk) > rules.findIndex(rule => rule.source === '/assets/(.*)'),
    'chunk rule must come after the generic /assets rule'
  );
});

function fakeClock() {
  let now = 0,
    seq = 0;
  const timers = new Map();
  return {
    setTimer: (fn, ms) => {
      const id = ++seq;
      timers.set(id, { fn, at: now + ms });
      return id;
    },
    clearTimer: id => timers.delete(id),
    get pending() {
      return timers.size;
    },
    async advance(ms) {
      now += ms;
      for (const [id, timer] of [...timers])
        if (timer.at <= now && timers.delete(id)) {
          await timer.fn();
        }
      await new Promise(resolve => setImmediate(resolve));
    }
  };
}

test('shared poller: two clients cause one read per tick and the last leaver stops the timer', async () => {
  const clock = fakeClock();
  let reads = 0,
    idle = 0;
  const poller = createSharedRevisionPoller({
    read: async () => ++reads,
    interval: 3000,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    onIdle: () => {
      idle++;
    }
  });
  assert.equal(clock.pending, 0, 'nothing is scheduled before the first client');
  const a = [],
    b = [];
  const leaveA = poller.subscribe((error, value) => a.push(value));
  const leaveB = poller.subscribe((error, value) => b.push(value));
  assert.equal(clock.pending, 1, 'one timer for two clients');
  await clock.advance(3000);
  assert.equal(reads, 1);
  assert.deepEqual([a, b], [[1], [1]]);
  await clock.advance(3000);
  assert.equal(reads, 2);
  leaveA();
  await clock.advance(3000);
  assert.equal(reads, 3);
  assert.deepEqual([a.length, b.length], [2, 3]);
  leaveB();
  assert.equal(clock.pending, 0, 'timer cleared when the last client disconnects');
  assert.equal(idle, 1);
  await clock.advance(30000);
  assert.equal(reads, 3);
  leaveB();
  assert.equal(idle, 1, 'unsubscribing twice is harmless');
  poller.subscribe(() => {});
  assert.equal(clock.pending, 1, 'restarts for a new client');
});

test('shared poller: a failed read reaches every client once, stops polling and does not throw', async () => {
  const clock = fakeClock();
  let reads = 0;
  const poller = createSharedRevisionPoller({
    read: async () => {
      reads++;
      throw new Error('db down');
    },
    interval: 10,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer
  });
  const seen = [];
  poller.subscribe(error => seen.push(error && error.message));
  poller.subscribe(error => seen.push(error && error.message));
  await clock.advance(10);
  assert.deepEqual(seen, ['db down', 'db down']);
  assert.equal(clock.pending, 0);
  assert.equal(poller.active, false);
  await clock.advance(100);
  assert.equal(reads, 1);
});

test('shared poller: a client leaving during an in-flight read leaves no timer behind', async () => {
  const clock = fakeClock();
  let release;
  const poller = createSharedRevisionPoller({
    read: () =>
      new Promise(resolve => {
        release = resolve;
      }),
    interval: 10,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer
  });
  const leave = poller.subscribe(() => assert.fail('must not be called'));
  const tick = clock.advance(10);
  await new Promise(resolve => setImmediate(resolve));
  leave();
  release(1);
  await tick;
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(clock.pending, 0);
});

const revision = { epoch: '12345678-1234-1234-1234-123456789012', clubs: '1', universityContent: '1' };
function stream(runtime, duration) {
  let end;
  const done = new Promise(resolve => {
    end = resolve;
  });
  const output = [];
  const res = {
    destroyed: false,
    writableEnded: false,
    status() {
      return this;
    },
    json() {
      end();
    },
    on() {},
    setHeader() {},
    flushHeaders() {},
    write: text => output.push(text),
    end
  };
  const started = serveSqlPublicDataStream({ get: () => undefined, query: {} }, res, { runtime, duration, checkInterval: 5 });
  return { started, done, output };
}

test('SSE: concurrent clients share one SELECT per tick and the poller goes idle afterwards', async () => {
  let selects = 0;
  const runtime = {
    request: () => ({
      query: async () => {
        selects++;
        return { recordset: [revision] };
      }
    })
  };
  const clients = [stream(runtime, 400), stream(runtime, 400), stream(runtime, 400)]; // long enough for a busy computer
  await Promise.all(clients.map(client => client.started));
  assert.equal(selects, 3, 'one initial read per client, unchanged');
  await Promise.all(clients.map(client => client.done));
  const ticks = selects - 3;
  assert.ok(ticks >= 3, 'ticks ran: ' + ticks);
  // Without sharing, three clients would have produced about three reads per tick.
  const keepalives = clients[0].output.filter(chunk => chunk.startsWith(': keepalive')).length;
  assert.ok(Math.abs(ticks - keepalives) <= 1, `reads per tick ${ticks} vs keepalives per client ${keepalives}`);
  const after = selects;
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.equal(selects, after, 'no polling once every client has closed');
  assert.ok(
    clients.every(client => client.output[0] === 'retry: 1500\n\n' && /^id: sql:.*\nevent: (?:ready|invalidate)\n/.test(client.output[1]))
  );
});
