const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function queue(storage = new Map()) {
  const timers = new Map();
  const dialogs = [];
  let blocked = false;
  let observer;
  let timer = 0;
  const window = { dispatchEvent() {} };
  const document = {
    visibilityState: 'visible',
    documentElement: { classList: { contains: () => false } },
    querySelector: () => blocked || dialogs.some(d => d.open),
    addEventListener() {}
  };
  const code =
    fs.readFileSync(require.resolve('../public/assets/js/site-loading.js'), 'utf8').split('  const root = document.documentElement;')[0] +
    '})();';
  vm.runInNewContext(code, {
    window,
    document,
    CustomEvent: class {},
    sessionStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    setTimeout: fn => {
      timers.set(++timer, fn);
      return timer;
    },
    clearTimeout: id => timers.delete(id),
    MutationObserver: class {
      constructor(fn) {
        observer = fn;
      }
      observe() {}
    }
  });
  const dialog = () => {
    const listeners = {};
    const value = {
      open: false,
      shows: 0,
      dataset: {},
      addEventListener: (name, fn) => {
        listeners[name] = fn;
      },
      showModal() {
        assert.equal(
          dialogs.some(d => d.open),
          false
        );
        this.open = true;
        this.shows++;
      },
      close() {
        this.open = false;
        listeners.close?.();
      }
    };
    dialogs.push(value);
    return value;
  };
  const tick = () => {
    const pending = [...timers.values()];
    timers.clear();
    pending.forEach(fn => fn());
  };
  return {
    window,
    dialog,
    tick,
    timers,
    block(value) {
      blocked = value;
      observer();
    }
  };
}

test('only one automatic prompt opens per tab session and a requested prompt can still open', () => {
  const storage = new Map();
  const q = queue(storage);
  const photo = q.dialog(),
    notifications = q.dialog(),
    install = q.dialog();
  q.window.queueSitePrompt('account-photo', photo);
  q.window.queueSitePrompt('account-photo', photo);
  q.window.queueSitePrompt('notifications', notifications);
  q.window.queueSitePrompt('install', install);
  q.tick();
  assert.equal(photo.open, true);
  assert.equal(notifications.open, false);
  assert.equal(photo.dataset.startupPrompt, '', 'marked, so an open dashboard still follows a role change behind it');
  photo.close();
  q.tick();
  q.tick();
  assert.equal(notifications.shows, 0);
  assert.equal(install.shows, 0);
  assert.equal(photo.shows, 1);
  const nextPage = queue(storage);
  const automatic = nextPage.dialog(),
    requested = nextPage.dialog();
  nextPage.window.queueSitePrompt('install', automatic);
  nextPage.window.queueSitePrompt('account-photo', requested, { requested: true });
  nextPage.tick();
  assert.equal(automatic.shows, 0);
  assert.equal(requested.open, true);
});

test('a page that never stops changing does not hold a prompt back', () => {
  const q = queue(),
    prompt = q.dialog();
  q.window.queueSitePrompt('student-major', prompt, { requested: true });
  const [waiting] = q.timers.keys();
  for (let change = 0; change < 5; change++) q.block(false);
  assert.deepEqual([...q.timers.keys()], [waiting], 'the first timer keeps running');
  q.tick();
  assert.equal(prompt.open, true);
});

test('prompts wait for other modals and skip prompts that are no longer needed', () => {
  const q = queue();
  const skipped = q.dialog(),
    next = q.dialog();
  q.block(true);
  q.window.queueSitePrompt('skip', skipped, { eligible: () => false });
  q.window.queueSitePrompt('next', next);
  q.tick();
  assert.equal(next.open, false);
  q.block(false);
  q.tick();
  q.tick();
  assert.equal(skipped.shows, 0);
  assert.equal(next.open, true);
});
