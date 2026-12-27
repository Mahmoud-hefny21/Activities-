const { readPublicRevision, changedPublicKeys } = require('../../database/public-revisions');

// One poller per runtime and interval: every connected SSE client shares a single
// PlatformPublicRevision read per tick. It starts with the first subscriber and
// stops (timer cleared) when the last one leaves.
function createSharedRevisionPoller({ read, interval, setTimer = setTimeout, clearTimer = clearTimeout, onIdle = () => {} }) {
  const subscribers = new Set();
  let timer = null,
    running = false,
    generation = 0;
  const tick = async () => {
    timer = null;
    const mine = generation;
    let error = null,
      revision;
    try {
      revision = await read();
    } catch (caught) {
      error = caught || new Error('revision read failed');
    }
    if (!running || mine !== generation || !subscribers.size) return;
    for (const listener of [...subscribers]) {
      try {
        listener(error, revision);
      } catch {
        /* one bad client must not stop the others */
      }
    }
    if (error) {
      subscribers.clear();
      halt();
      return;
    }
    if (running && mine === generation && subscribers.size) timer = setTimer(tick, interval);
    else if (!subscribers.size) halt();
  };
  const halt = () => {
    running = false;
    generation += 1;
    if (timer) {
      clearTimer(timer);
      timer = null;
    }
    onIdle();
  };
  return {
    subscribe(listener) {
      subscribers.add(listener);
      if (!running) {
        running = true;
        generation += 1;
        timer = setTimer(tick, interval);
      }
      return () => {
        if (!subscribers.delete(listener)) return;
        if (!subscribers.size && running) halt();
      };
    },
    get size() {
      return subscribers.size;
    },
    get active() {
      return running;
    }
  };
}

const pollers = new WeakMap();
function sharedPoller(runtime, interval) {
  let byInterval = pollers.get(runtime);
  if (!byInterval) {
    byInterval = new Map();
    pollers.set(runtime, byInterval);
  }
  let poller = byInterval.get(interval);
  if (!poller) {
    poller = createSharedRevisionPoller({
      read: () => readPublicRevision(runtime),
      interval,
      onIdle: () => {
        if (byInterval.get(interval) === poller) byInterval.delete(interval);
      }
    });
    byInterval.set(interval, poller);
  }
  return poller;
}

const revisionToken = revision => 'sql:' + Buffer.from(JSON.stringify(revision)).toString('base64url');

async function serveSqlPublicDataStream(
  req,
  res,
  { runtime = require('../../database/runtime'), duration = 25000, checkInterval = 3000 } = {}
) {
  const decode = value => {
    try {
      if (typeof value !== 'string' || value.length > 512 || !value.startsWith('sql:')) return null;
      const revision = JSON.parse(Buffer.from(value.slice(4), 'base64url').toString());
      if (
        !revision ||
        !/^[a-f0-9-]{36}$/i.test(revision.epoch) ||
        !/^\d+$/.test(revision.clubs) ||
        !/^\d+$/.test(revision.universityContent)
      )
        return null;
      return revision;
    } catch {
      return null;
    }
  };
  let previous = decode(req.get('Last-Event-ID') || req.query.since);
  let current;
  try {
    current = await readPublicRevision(runtime);
  } catch {
    return res.status(503).json({ message: 'SQL live updates require the public notification migration.' });
  }
  if (res.destroyed || res.writableEnded) return;
  if (req.query.once === '1') {
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ keys: changedPublicKeys(previous, current), token: revisionToken(current) });
  }
  let stopped = false,
    unsubscribe,
    deadline;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (unsubscribe) unsubscribe();
    clearTimeout(deadline);
    res.end();
  };
  res.on('close', stop);
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-store, no-transform');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
  res.write('retry: 1500\n\n');
  const emit = revision => {
    const keys = changedPublicKeys(previous, revision);
    const token = revisionToken(revision);
    res.write(`id: ${token}\nevent: ${keys.length ? 'invalidate' : 'ready'}\ndata: ${JSON.stringify({ keys })}\n\n`);
    previous = revision;
  };
  emit(current);
  // SQL and Azure SQL expose a committed revision row.
  // Only metadata is checked here; browsers never poll or redownload lists.
  const onRevision = (error, revision) => {
    if (stopped) return;
    if (error) {
      stop();
      return;
    }
    current = revision;
    if (changedPublicKeys(previous, current).length) emit(current);
    else res.write(': keepalive\n\n');
  };
  const remaining = req.publicStreamDeadline ? Math.max(1000, req.publicStreamDeadline - Date.now()) : duration;
  deadline = setTimeout(stop, Math.min(duration, remaining));
  unsubscribe = sharedPoller(runtime, checkInterval).subscribe(onRevision);
  if (stopped) {
    unsubscribe();
    clearTimeout(deadline);
  }
}

module.exports = { serveSqlPublicDataStream, createSharedRevisionPoller };
