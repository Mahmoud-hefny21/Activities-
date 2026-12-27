(() => {
  const keys = { clubs: 'miu-public-clubs-v1', universityContent: 'miu-public-university-content-v1' };
  const urls = { '/api/clubs?media=links': 'clubs', '/api/university-content': 'universityContent' };
  const tokenKey = 'miu:public-live-token';
  const dirtyKey = name => 'miu:public-dirty:' + name;
  const pending = new Map(),
    watchers = new Set();
  // When each list last arrived from the network. Several parts of one page ask for the same
  // list with no-cache moments apart; a copy this recent (and not since invalidated) is fresh.
  const fetchedAt = new Map();
  const REUSE_MS = 5000;
  const nativeFetch = window.fetch.bind(window);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  let source, notification, fallbackTimer, reconnectTimer;
  let revisionRequest;
  let reconnectDelay = 1500;
  let initialConnectionEstablished = false;
  let failed = false; // a refresh did not work: it is tried again when the server next answers
  const retryFailed = () => {
    if (failed) notify();
  };
  // The first visit has nothing old to refresh: what the page shows was loaded a moment ago.
  const firstVisit = () => !get(tokenKey) && Object.keys(keys).every(name => fetchedAt.has(name) || !snapshot(name));
  const get = key => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  const set = (key, value) => {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* Storage is optional. */
    }
  };
  const memoryDirty = new Map();
  const dirty = name => memoryDirty.get(name) || get(dirtyKey(name)) || '';
  const snapshot = name => {
    try {
      return JSON.parse(get(keys[name]) || 'null')?.data;
    } catch {
      return null;
    }
  };
  const notify = () => {
    clearTimeout(notification);
    failed = false;
    notification = setTimeout(() => watchers.forEach(run => void run()), 100);
  };
  // The version becomes part of the refresh URL, so a refresh skips Vercel's cached copy of the list.
  // Server-sent changes and the timed fallback use a version shared by every visitor (one fresh copy
  // is cached for all of them); a change made in this browser uses its own.
  const invalidate = (names = Object.keys(keys), shared = '') => {
    for (const name of names) {
      if (!keys[name]) continue;
      const version = shared || Date.now() + ':' + Math.random();
      memoryDirty.set(name, version);
      set(dirtyKey(name), version);
    }
    notify();
  };
  const stopFallback = () => {
    clearTimeout(fallbackTimer);
    fallbackTimer = null;
  };
  const closeStream = () => {
    source?.close();
    source = null;
    revisionRequest?.abort();
    revisionRequest = null;
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  };
  const startFallback = () => {
    if (fallbackTimer || document.visibilityState !== 'visible' || navigator.onLine === false) return;
    fallbackTimer = setTimeout(() => {
      fallbackTimer = null;
      invalidate(undefined, 't' + Math.floor(Date.now() / 30000));
      startFallback();
    }, 30000);
  };
  window.fetch = async (input, options = {}) => {
    const url = new URL(input instanceof Request ? input.url : input, location.href);
    const method = options.method || (input instanceof Request ? input.method : 'GET');
    const name = url.origin === location.origin && method === 'GET' ? urls[url.pathname + url.search] : null;
    if (!name) return nativeFetch(input, options);
    const saved = snapshot(name);
    const force = ['no-store', 'no-cache', 'reload'].includes(options.cache || (input instanceof Request ? input.cache : ''));
    const recent = Date.now() - (fetchedAt.get(name) || 0) < REUSE_MS;
    if ((!force || recent) && !dirty(name) && Array.isArray(saved))
      return new Response(JSON.stringify(saved), { headers: { 'Content-Type': 'application/json' } });
    if (pending.has(name)) return (await pending.get(name)).clone();
    const generation = dirty(name);
    const request = (async () => {
      const networkUrl = new URL(url);
      if (generation) networkUrl.searchParams.set('fresh', generation);
      const response = await nativeFetch(generation ? networkUrl.href : input, { ...options, cache: 'no-store' });
      failed = !response.ok;
      if (response.ok) {
        const data = await response.clone().json();
        if (Array.isArray(data)) {
          set(keys[name], JSON.stringify({ savedAt: Date.now(), data }));
          fetchedAt.set(name, Date.now());
          if (dirty(name) === generation) {
            memoryDirty.delete(name);
            set(dirtyKey(name), '');
          } else notify();
        }
      }
      return response;
    })();
    pending.set(name, request);
    try {
      return (await request).clone();
    } finally {
      pending.delete(name);
    }
  };
  const watch = task => {
    let busy = false,
      again = false;
    const run = async () => {
      if (document.visibilityState !== 'visible' || navigator.onLine === false) return;
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      try {
        do {
          again = false;
          await task();
        } while (again);
      } catch {
        failed = true;
      } finally {
        busy = false;
      }
    };
    watchers.add(run);
    if (Object.keys(keys).some(name => dirty(name))) notify();
    return () => watchers.delete(run);
  };
  const revisionUrl = () => '/api/site/public-data-stream?since=' + encodeURIComponent(get(tokenKey) || '');
  async function pollRevision() {
    if (revisionRequest) return;
    const controller = new AbortController();
    revisionRequest = controller;
    let delay = 3000;
    try {
      const response = await nativeFetch(revisionUrl() + '&once=1', { cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error('Public data revision is unavailable');
      const revision = await response.json();
      if (controller.signal.aborted) return;
      if (!Array.isArray(revision.keys) || typeof revision.token !== 'string') throw new Error('Invalid public data revision');
      stopFallback();
      reconnectDelay = 1500;
      if (revision.keys.length && !firstVisit()) invalidate(revision.keys, 'e' + revision.token);
      else retryFailed();
      set(tokenKey, revision.token);
    } catch {
      if (controller.signal.aborted) return;
      startFallback();
      delay = reconnectDelay;
      reconnectDelay = Math.min(30000, reconnectDelay * 2);
    } finally {
      if (revisionRequest === controller) {
        revisionRequest = null;
        reconnectTimer = setTimeout(() => {
          reconnectTimer = null;
          connect(true);
        }, delay);
      }
    }
  }
  const connect = (retrying = false) => {
    if (document.visibilityState !== 'visible' || navigator.onLine === false) {
      closeStream();
      stopFallback();
      return;
    }
    if (source || reconnectTimer) return;
    // The local watch process is replaced during builds. A short revision read
    // leaves no open stream for Windows to reset when that happens.
    if (local) {
      void pollRevision();
      return;
    }
    const isReconnect = initialConnectionEstablished;
    initialConnectionEstablished = true;
    if (typeof EventSource !== 'undefined') {
      const stream = (source = new EventSource(revisionUrl()));
      const connected = () => {
        reconnectDelay = 1500;
        stopFallback();
      };
      stream.addEventListener('invalidate', event => {
        connected();
        const shared = event.lastEventId ? 'e' + event.lastEventId : '';
        if (!firstVisit())
          try {
            invalidate(JSON.parse(event.data).keys, shared);
          } catch {
            invalidate(undefined, shared);
          }
        if (event.lastEventId) set(tokenKey, event.lastEventId);
      });
      stream.addEventListener('ready', event => {
        connected();
        if (event.lastEventId) set(tokenKey, event.lastEventId);
        retryFailed(); // nothing changed since the last connection
      });
      stream.addEventListener('error', () => {
        if (source !== stream) return;
        closeStream();
        startFallback();
        reconnectTimer = setTimeout(() => {
          reconnectTimer = null;
          connect(true);
        }, reconnectDelay);
        reconnectDelay = Math.min(30000, reconnectDelay * 2);
      });
    }
    if (typeof EventSource === 'undefined') startFallback();
    // Each page already starts its own initial data reads. Watchers should
    // refresh on invalidations or later reconnects, not repeat those reads.
    if (isReconnect && retrying !== true) notify();
  };
  window.miuLiveData = { watch, invalidate };
  document.addEventListener('visibilitychange', connect);
  window.addEventListener('online', connect);
  window.addEventListener('offline', connect);
  window.addEventListener('pagehide', () => {
    closeStream();
    stopFallback();
  });
  window.addEventListener('pageshow', connect);
  window.addEventListener('storage', event => {
    if (Object.values(keys).includes(event.key) || event.key?.startsWith('miu:public-dirty:')) {
      // Another tab can provide a fresh snapshot without a second download.
      for (const name of Object.keys(keys)) memoryDirty.delete(name);
      notify();
    }
  });
  connect();
})();
