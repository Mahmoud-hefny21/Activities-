const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const http = require('node:http');
const zlib = require('node:zlib');
const express = require('express');
const compression = require('compression');

const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};

function loader(fetch, referrer = '', { safari = false, type = 'navigate' } = {}) {
  const classes = new Set();
  const timers = new Map();
  const frames = [];
  let nextTimer = 0;
  let now = 0;
  const elements = [];
  const classList = {
    add: value => classes.add(value),
    remove: value => classes.delete(value),
    contains: value => classes.has(value)
  };
  const document = {
    referrer,
    documentElement: { classList },
    readyState: safari ? 'loading' : 'complete',
    body: { append() {} },
    addEventListener: (type, run) => {
      if (type === 'DOMContentLoaded') document.built = run;
    },
    getElementById: () => null,
    querySelector: () => null,
    createElement: () => {
      const element = {
        classList: { toggle() {}, remove() {} },
        setAttribute() {},
        remove() {
          this.removed = true;
        }
      };
      elements.push(element);
      return element;
    }
  };
  const window = {
    fetch: async (...request) => {
      const response = await fetch(...request);
      response.clone ||= () => response;
      return response;
    },
    history: {},
    CSS: { supports: name => safari && name === '-webkit-hyphens' },
    addEventListener() {},
    location: { href: 'https://example.test/', origin: 'https://example.test' },
    innerHeight: 800,
    scrollY: 0,
    removeEventListener() {},
    setTimeout: (callback, delay = 0) => {
      timers.set(++nextTimer, { callback, at: now + delay });
      return nextTimer;
    },
    clearTimeout: id => timers.delete(id),
    requestAnimationFrame: callback => frames.push(callback),
    cancelAnimationFrame() {},
    scrollTo({ top }) {
      window.scrollY = top;
    }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/assets/js/site-loading.js'), 'utf8'), {
    window,
    document,
    Request,
    URL,
    Promise,
    setTimeout: window.setTimeout,
    clearTimeout: window.clearTimeout,
    MutationObserver: class {
      observe() {}
    },
    performance: { now: () => now, getEntriesByType: () => [{ type }] },
    location: { hash: '' },
    decodeURIComponent
  });
  return {
    window,
    built: () => document.built(),
    root: document.documentElement,
    quiet: () => classes.has('site-startup-quiet'),
    pending: () => classes.has('site-startup-pending'),
    covers: () => elements.filter(e => e.className === 'site-startup-cover' && !e.removed).length,
    async settle(milliseconds = 200) {
      now += milliseconds;
      // Flush promise consumers, the quiet timer, then both paint frames.
      for (let i = 0; i < 12; i++) {
        await Promise.resolve();
        for (const [id, timer] of [...timers])
          if (timer.at <= now) {
            timers.delete(id);
            timer.callback();
          }
        frames.splice(0).forEach(callback => callback());
      }
    }
  };
}

test('a session check that the server could not answer is asked again, and nothing else is', async () => {
  const asked = [];
  const app = loader(async url => {
    asked.push(url);
    return { status: asked.length < 3 ? 503 : 200, ok: asked.length >= 3 };
  });
  const session = app.window.fetch('/api/site/account-session', { siteStartupNonBlocking: true });
  await app.settle(0);
  await app.settle(700);
  await app.settle(1500);
  assert.equal((await session).status, 200);
  assert.equal(asked.length, 3);
  const other = loader(async () => ({ status: 503, ok: false }));
  assert.equal((await other.window.fetch('/api/clubs')).status, 503);
});

test('one answer serves the parts of a page that ask together, and a save makes the next question new', async () => {
  let asked = 0;
  const app = loader(async () => ({ status: 200, ok: true, number: ++asked }));
  const both = [app.window.fetch('/api/club-auth/session'), app.window.fetch('/api/club-auth/session')];
  await app.settle(0);
  assert.deepEqual(
    (await Promise.all(both)).map(response => response.number),
    [1, 1]
  );
  const save = app.window.fetch('/api/x', { method: 'POST' });
  await app.settle(0);
  await save;
  const after = app.window.fetch('/api/club-auth/session');
  await app.settle(0);
  assert.equal((await after).number, 3);
});

test('a page opened again goes to where it was left only when its content is there, and never waits for ever', async () => {
  const app = loader(async () => ({ status: 200 }));
  await app.settle(200);
  let done = 0;
  app.root.scrollHeight = 900;
  app.window.siteStartup.settleAt({ y: 500, height: 1400 }, () => {
    done += 1;
  });
  await app.settle(200);
  assert.deepEqual([app.window.scrollY, done], [0, 0]);
  app.root.scrollHeight = 1400;
  for (let i = 0; i < 4; i++) await app.settle(40);
  assert.deepEqual([app.window.scrollY, done], [500, 1]);
  app.root.scrollHeight = 900;
  app.window.siteStartup.settleAt(
    { y: 500, height: 1400 },
    () => {
      done += 1;
    },
    300
  );
  for (let i = 0; i < 12; i++) await app.settle(40);
  assert.equal(done, 2);
});

test('a refresh shows the page once, with its data, and never waits for ever', async () => {
  const body = deferred();
  const app = loader(async () => ({ json: () => body.promise }), '', { type: 'reload' });
  const data = app.window.fetch('/api/clubs').then(response => response.json());
  await app.settle(300);
  assert.equal(app.pending(), true);
  body.resolve([]);
  await data;
  await app.settle(60);
  assert.equal(app.pending(), false);

  const stuck = loader(() => new Promise(() => {}), '', { type: 'reload' });
  void stuck.window.fetch('/api/clubs');
  await stuck.settle(1500);
  assert.equal(stuck.pending(), false);
});

test('the page appears after first paint while JSON continues loading', async () => {
  const body = deferred();
  const app = loader(async () => ({ json: () => body.promise }));
  const response = await app.window.fetch('/api/clubs');
  const consuming = response.json();
  await app.settle();
  assert.equal(app.pending(), false);
  assert.equal(app.covers(), 0);
  body.resolve([{ id: 1 }]);
  assert.deepEqual(await consuming, [{ id: 1 }]);
  await app.settle();
  assert.equal(app.pending(), false);
});

test('the loading screen stays away between two pages of the site, and shows on a first visit', async () => {
  const inside = loader(async () => new Response('{}'), 'https://example.test/pages/help.html');
  assert.equal(inside.quiet(), true);
  await inside.settle();
  assert.equal(inside.quiet() || inside.pending(), false);
  for (const referrer of ['', 'https://example.test.other.com/'])
    assert.equal(loader(async () => new Response('{}'), referrer).quiet(), false);
});

test("Safari's engine cannot hold the old page, so the new one shows as soon as it is built", () => {
  const app = loader(async () => new Response('{}'), 'https://example.test/pages/help.html', { safari: true });
  assert.equal(app.quiet(), true);
  app.built();
  assert.equal(app.quiet() || app.pending(), false);
  assert.equal(app.covers(), 0);
});

test('slow dashboard rendering does not hold the startup cover over the page', async () => {
  const render = deferred();
  const app = loader(async () => new Response('{"ok":true}'));
  const ready = app.window.siteStartup.track(
    (async () => {
      await (await app.window.fetch('/api/session')).json();
      await (await app.window.fetch('/api/requests')).json();
      await render.promise;
    })()
  );
  await app.settle();
  assert.equal(app.pending(), false);
  assert.equal(app.covers(), 0);
  render.resolve();
  await ready;
  await app.settle();
  assert.equal(app.pending(), false);
});

test('stalled data stays in the background without blocking the first view', async () => {
  const data = deferred();
  const app = loader(() => data.promise);
  const pending = app.window.fetch('/api/club-auth/session');
  await app.settle(200);
  assert.equal(app.pending(), false);
  await app.settle(1300);
  assert.equal(app.pending(), false);
  assert.equal(app.covers(), 0);
  data.resolve(new Response('{}'));
  await pending;
  await app.settle();
  assert.equal(app.pending(), false);
});

test('background requests never recreate a full-screen cover after initial release', async () => {
  const data = deferred();
  const app = loader(() => data.promise);
  await app.settle();
  assert.equal(app.pending(), false);
  const pending = app.window.fetch('/api/notifications');
  await app.settle();
  assert.equal(app.covers(), 0);
  data.resolve(new Response('{}'));
  await pending;
});

test('failed reads release startup after the page can display its error', async () => {
  const app = loader(async () => new Response('invalid JSON'));
  await assert.rejects((await app.window.fetch('/api/requests')).json());
  await app.settle();
  assert.equal(app.pending(), false);
});

test('notification setup does not hold page data or pass custom options to fetch', async () => {
  const notification = deferred();
  let received;
  const app = loader((input, init) => {
    received = init;
    return notification.promise;
  });
  const pending = app.window.fetch('/api/notifications/config', { siteStartupNonBlocking: true, cache: 'no-store' });
  await app.settle();
  assert.equal(app.pending(), false);
  assert.equal(received.siteStartupNonBlocking, undefined);
  assert.equal(received.cache, 'no-store');
  notification.resolve(new Response('{}'));
  await pending;
});

test('serverless public pages bypass DB wait; data and protected admin routes wait', async () => {
  const ready = deferred();
  const delivered = [];
  const app = req => delivered.push(req.url);
  app.ensureReady = () => ready.promise;
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../api/index.js'), 'utf8'), {
    module,
    URL,
    require: () => app
  });
  for (const url of ['/pages/feed.html', '/dashboards/dean-dashboard.html', '/assets/css/base.css', '/api/pwa/version']) {
    await module.exports({ url }, {});
    assert.ok(delivered.includes(url));
  }
  const requests = ['/api/clubs', '/api/club-auth/session', '/admin/global', '/admin/club-credentials'];
  const waiting = requests.map(url => module.exports({ url }, {}));
  assert.ok(requests.every(url => !delivered.includes(url)));
  ready.resolve();
  await Promise.all(waiting);
  assert.ok(requests.every(url => delivered.includes(url)));
});

test('compressed public pages and shared assets preserve bytes while reducing transfer', async t => {
  const app = express();
  app.use(compression({ threshold: 1024, level: 4 }));
  app.get('/api/fixture', (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({ records: Array.from({ length: 100 }, (_, id) => ({ id, title: `Example ${id}`, status: 'pending' })) });
  });
  app.use(require('../services/platform/react-pages').servePages);
  app.use(
    express.static(path.join(__dirname, '../public'), {
      setHeaders: require('../services/platform/static-assets').staticAssetHeaders
    })
  );
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const get = (url, encoding) =>
    new Promise((resolve, reject) => {
      http
        .get({ hostname: '127.0.0.1', port: server.address().port, path: url, headers: { 'Accept-Encoding': encoding } }, res => {
          const chunks = [];
          res.on('data', chunk => chunks.push(chunk));
          res.on('end', () => resolve({ body: Buffer.concat(chunks), headers: res.headers, status: res.statusCode }));
          res.on('error', reject);
        })
        .on('error', reject);
    });
  for (const url of [
    '/index.html',
    '/pages/feed.html',
    '/dashboards/dean-dashboard.html',
    '/assets/css/base.css',
    '/assets/js/shared.js',
    '/api/fixture'
  ]) {
    const plain = await get(url, 'identity');
    const packed = await get(url, 'gzip');
    assert.equal(packed.status, 200);
    assert.equal(packed.headers['content-encoding'], 'gzip');
    assert.deepEqual(zlib.gunzipSync(packed.body), plain.body);
    if (url.startsWith('/api/')) assert.equal(packed.headers['cache-control'], 'private, no-store');
    assert.ok(packed.body.length < plain.body.length * 0.6);
    t.diagnostic(`${url}: ${plain.body.length} -> ${packed.body.length} bytes`);
  }
  const versionedScript = await get('/assets/js/site-loading.js?v=20261201perf1', 'identity');
  assert.match(versionedScript.headers['cache-control'], /no-cache, must-revalidate/);
  const stylesheet = await get('/assets/css/base.css', 'identity');
  assert.match(stylesheet.headers['cache-control'], /no-cache, must-revalidate/);
  for (const url of ['/index.html', '/sw.js', '/assets/js/site-loading.js']) {
    assert.match((await get(url, 'identity')).headers['cache-control'], /no-store, no-cache, must-revalidate/);
  }
});

test('a lost connection and an error page of the hosting become a plain sentence for the person', async () => {
  const code = require('node:fs')
    .readFileSync(require('node:path').join(__dirname, '../public/assets/js/site-loading.js'), 'utf8')
    .replaceAll('\r', '');
  const body = code.slice(code.indexOf('  const networkFetch = async'), code.indexOf('  const browserFetch ='));
  const using = realFetch => new Function('realFetch', `${body}\nreturn networkFetch;`)(realFetch);
  await assert.rejects(
    using(async () => {
      throw new TypeError('Failed to fetch');
    })('/api/x'),
    { name: 'TypeError', message: 'Could not connect. Check your internet and try again.' }
  );
  await assert.rejects(
    using(async () => {
      throw new DOMException('stopped', 'AbortError');
    })('/api/x'),
    { name: 'AbortError' }
  );
  const answer = (text, status, type) => using(async () => new Response(text, { status, headers: { 'Content-Type': type } }));
  const page = await answer('<h1>502</h1>', 502, 'text/html')('/api/x');
  assert.equal(page.status, 502);
  assert.deepEqual(await page.json(), { message: 'The website did not answer. Try again.' });
  assert.deepEqual(await (await answer('{"message":"Full."}', 409, 'application/json')('/api/x')).json(), { message: 'Full.' });
  assert.equal(await (await answer('<p>ok</p>', 200, 'text/html')('/api/x')).text(), '<p>ok</p>');
});
