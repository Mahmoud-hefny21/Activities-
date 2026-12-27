const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function browser(storage = new Map(), fetcher = async () => new Response('[]'), origin = 'https://example.test') {
  const timers = new Map(),
    events = {},
    documentEvents = {},
    sources = [];
  let id = 0;
  const listen = target => (key, fn) => {
    (target[key] ||= []).push(fn);
  };
  class EventSource {
    constructor(url) {
      this.url = url;
      this.events = {};
      this.addEventListener = listen(this.events);
      sources.push(this);
    }
    close() {
      this.closed = true;
    }
    send(type, keys = [], token = 'resume-token') {
      for (const fn of this.events[type] || []) fn({ data: JSON.stringify({ keys }), lastEventId: token });
    }
  }
  const location = new URL('/pages/feed.html', origin);
  const document = { visibilityState: 'visible', addEventListener: listen(documentEvents) };
  const navigator = { onLine: true };
  const window = { fetch: fetcher, addEventListener: listen(events) };
  vm.runInNewContext(fs.readFileSync('public/assets/js/public-live-data.js', 'utf8'), {
    window,
    document,
    navigator,
    location,
    Request,
    Response,
    URL,
    EventSource,
    AbortController,
    localStorage: { getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value) },
    setTimeout: (fn, delay = 0) => {
      timers.set(++id, { fn, delay });
      return id;
    },
    clearTimeout: key => timers.delete(key)
  });
  return {
    window,
    sources,
    storage,
    document,
    navigator,
    emit: (type, event = {}) => (events[type] || []).forEach(fn => fn(event)),
    visibility(value) {
      document.visibilityState = value;
      (documentEvents.visibilitychange || []).forEach(fn => fn());
    },
    async flush() {
      for (let turn = 0; turn < 20; turn++) {
        const tasks = [...timers.values()];
        timers.clear();
        tasks.forEach(task => task.fn());
        await new Promise(resolve => setImmediate(resolve));
      }
    },
    runTimer(delay) {
      const [key, task] = [...timers].find(([, value]) => value.delay === delay) || [];
      if (key === undefined) return false;
      timers.delete(key);
      task.fn();
      return true;
    },
    timers
  };
}
const seed = () =>
  new Map([
    ['miu-public-clubs-v1', JSON.stringify({ data: [{ id: 1, name: 'Saved' }] })],
    ['miu-public-university-content-v1', JSON.stringify({ data: [{ id: 2 }] })],
    ['miu:public-live-token', 'old-token']
  ]);

test('cached public data survives navigation and reopening without another download', async () => {
  let downloads = 0;
  const storage = seed();
  for (let visit = 0; visit < 2; visit++) {
    const app = browser(storage, async () => {
      downloads++;
      return new Response('[]');
    });
    assert.equal((await (await app.window.fetch('/api/clubs?media=links')).json())[0].name, 'Saved');
    app.sources[0].send('ready');
    await app.flush();
    assert.equal(app.timers.size, 0, 'There is no periodic refresh timer');
  }
  assert.equal(downloads, 0);
});

test('initial stream connection does not repeat initial reads, while a reconnect refreshes watchers', async () => {
  const downloads = [];
  const app = browser(seed(), async url => {
    downloads.push(url);
    return new Response('[]');
  });
  app.window.miuLiveData.watch(() => app.window.fetch('/api/clubs?media=links', { cache: 'no-store' }));
  await app.flush();
  assert.deepEqual(downloads, [], 'The page owns its first public-data read');

  app.visibility('hidden');
  app.visibility('visible');
  await app.flush();
  assert.deepEqual(downloads, ['/api/clubs?media=links'], 'A later connection still refreshes public data');
});

test('a change downloads only the affected dataset and coalesces simultaneous reads', async () => {
  const downloads = [];
  const app = browser(seed(), async url => {
    downloads.push(url);
    return new Response('[{"id":1,"name":"Updated"}]');
  });
  app.window.miuLiveData.watch(async () => {
    await Promise.all([
      app.window.fetch('/api/clubs?media=links'),
      app.window.fetch('/api/clubs?media=links'),
      app.window.fetch('/api/university-content')
    ]);
  });
  app.sources[0].send('invalidate', ['clubs']);
  await app.flush();
  // A live change skips Vercel's cached copy with a version every visitor shares (the stream event id).
  assert.deepEqual(downloads, ['https://example.test/api/clubs?media=links&fresh=eresume-token']);
  assert.equal((await (await app.window.fetch('/api/clubs?media=links')).json())[0].name, 'Updated');
  assert.equal(app.storage.get('miu:public-live-token'), 'resume-token');
});

test('private APIs always use the network and failed refreshes remain dirty for reconnection', async () => {
  const downloads = [];
  const app = browser(seed(), async url => {
    downloads.push(url);
    return new Response('[]', { status: 503 });
  });
  await app.window.fetch('/api/student/my-forms');
  await app.window.fetch('/api/clubs?media=links', { method: 'POST' });
  app.window.miuLiveData.watch(() => app.window.fetch('/api/clubs?media=links'));
  app.sources[0].send('invalidate', ['clubs']);
  await app.flush();
  assert.ok(app.storage.get('miu:public-dirty:clubs'));
  app.visibility('hidden');
  assert.equal(app.sources[0].closed, true);
  app.visibility('visible');
  await app.flush();
  assert.equal(app.sources.length, 2);
  assert.ok(app.sources[1].url.includes('since=resume-token'));
  const path = url => {
    const parsed = new URL(url, 'https://example.test');
    parsed.searchParams.delete('fresh');
    return parsed.pathname + parsed.search;
  };
  assert.equal(downloads.filter(url => path(url) === '/api/clubs?media=links').length, 3);
});

test('explicit fresh reads bypass saved university data even before a live invalidation arrives', async () => {
  let downloads = 0;
  const app = browser(seed(), async () => {
    downloads++;
    return new Response('[{"id":3,"title":"Current university event"}]');
  });
  const result = await (await app.window.fetch('/api/university-content', { cache: 'no-store' })).json();
  assert.equal(result[0].id, 3);
  assert.equal(downloads, 1);
  assert.equal(JSON.parse(app.storage.get('miu-public-university-content-v1')).data[0].id, 3);
});

test('transient stream reconnects keep the cache; bounded fallback refreshes only after the stream stays down', async () => {
  const app = browser(seed());
  await app.flush();
  app.sources[0].send('error');
  assert.equal(
    app.storage.get('miu:public-dirty:universityContent'),
    undefined,
    'A short reconnect gap does not invalidate usable cached content'
  );
  assert.equal(app.sources[0].closed, true, 'Browser automatic reconnect is replaced by controlled retries');
  assert.equal(app.timers.size, 2, 'One reconnect and one fallback are scheduled');
  assert.ok(app.runTimer(1500), 'The first reconnect is quick');
  app.sources[1].send('error');
  assert.ok(app.runTimer(3000), 'Consecutive failures back off');
  assert.ok(app.runTimer(30000), 'Fallback waits for the live stream to remain down');
  assert.ok(app.storage.get('miu:public-dirty:clubs'));
  assert.ok(app.storage.get('miu:public-dirty:universityContent'));
  assert.ok(app.timers.size >= 1, 'Fallback remains bounded and will refresh again if the stream is still down');
  app.sources[2].send('ready');
  await app.flush();
  assert.equal(app.timers.size, 0, 'A healthy live stream needs no polling timer');
  app.sources[2].send('error');
  assert.ok(app.runTimer(1500), 'A healthy connection clears the retry delay');
  app.sources[3].send('error');
  app.visibility('hidden');
  assert.equal(app.timers.size, 0, 'Hidden pages stop their retries and polling');
});

test('localhost checks revisions with short requests and preserves the cursor after a failure', async () => {
  const urls = [];
  const storage = seed();
  const app = browser(
    storage,
    async url => {
      urls.push(url);
      if (urls.length === 2) throw new TypeError('Connection reset');
      return Response.json({ keys: urls.length === 3 ? ['clubs'] : [], token: `revision-${urls.length}` });
    },
    'http://localhost:1111'
  );
  const settle = () => new Promise(resolve => setImmediate(resolve));
  await settle();
  assert.equal(app.sources.length, 0);
  assert.match(urls[0], /since=old-token&once=1$/);
  assert.ok(app.runTimer(3000));
  await settle();
  assert.match(urls[1], /since=revision-1&once=1$/);
  assert.ok(app.runTimer(1500));
  await settle();
  assert.equal(urls[2], urls[1]);
  assert.equal(storage.get('miu:public-live-token'), 'revision-3');
  assert.equal(storage.get('miu:public-dirty:clubs'), 'erevision-3');
  assert.equal(storage.get('miu:public-dirty:universityContent'), undefined);
  app.visibility('hidden');
  assert.equal(app.runTimer(3000), false);
});
