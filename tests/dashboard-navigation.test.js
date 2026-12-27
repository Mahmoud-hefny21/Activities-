const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
function fixture(reload = false, stored = null, clickedEarly = false) {
  let listener,
    timer,
    value = stored,
    clicked = [];
  const nav = { querySelector: () => controls[0], querySelectorAll: () => controls };
  const controls = ['overview', 'events', 'reports'].map(name => ({
    tagName: 'BUTTON',
    disabled: false,
    matches: () => false,
    hasAttribute: key => key === 'data-panel',
    getAttribute: key => (key === 'data-panel' ? name : null),
    getClientRects: () => [1],
    closest: selector => (selector === '.view' ? null : nav),
    click() {
      clicked.push(name);
      listener({ target: { closest: () => this }, isTrusted: false });
    }
  }));
  const window = { navigator: { userActivation: { hasBeenActive: clickedEarly } } };
  vm.runInNewContext(fs.readFileSync(require.resolve('../public/assets/js/dashboard-navigation.js'), 'utf8'), {
    window,
    location: { pathname: '/dashboard' },
    performance: { getEntriesByType: () => [{ type: reload === true ? 'reload' : reload || 'navigate' }] },
    sessionStorage: { getItem: () => value, setItem: (key, text) => (value = text) },
    document: {
      querySelectorAll: () => [nav],
      documentElement: { classList: { contains: () => false } },
      addEventListener: (name, callback) => (listener = callback)
    },
    setInterval: callback => {
      timer = callback;
      return 1;
    },
    clearInterval() {},
    Date
  });
  return {
    window,
    clicked,
    stored: () => value,
    tick: () => timer?.(),
    card: name =>
      listener({
        target: {
          closest: () => ({
            hasAttribute: key => key === 'data-panel',
            getAttribute: () => name,
            matches: () => false,
            closest: () => null
          })
        },
        isTrusted: true
      }),
    popup: id =>
      listener({
        target: { closest: () => ({ id, tagName: 'BUTTON', matches: () => false, hasAttribute: () => false, closest: () => nav }) },
        isTrusted: true
      }),
    press: element => listener({ target: { closest: () => element }, isTrusted: true }),
    choose: index => listener({ target: { closest: () => controls[index] }, isTrusted: true })
  };
}
test('Back traverses previously selected dashboard sections in order', () => {
  const f = fixture();
  f.choose(1);
  f.choose(2);
  assert.equal(f.window.miuDashboardGoBack(), true);
  assert.deepEqual(f.clicked, ['events']);
  assert.equal(f.window.miuDashboardGoBack(), true);
  assert.deepEqual(f.clicked, ['events', 'overview']);
  assert.equal(f.window.miuDashboardGoBack(), false);
});
test('refresh restores the selected section without adding a duplicate history entry', () => {
  const f = fixture();
  f.choose(1);
  f.choose(2);
  const restored = fixture(true, f.stored());
  restored.tick();
  assert.deepEqual(restored.clicked, ['reports']);
  restored.window.miuDashboardGoBack();
  assert.deepEqual(restored.clicked, ['reports', 'events']);
});
test('a card in the page is the same step as the sidebar tool it opens, for Back and for a refresh', () => {
  const f = fixture();
  f.card('reports');
  assert.match(f.window.miuDashboardPrevious(), /data-panel=overview$/);
  const restored = fixture(true, f.stored());
  restored.tick();
  assert.deepEqual(restored.clicked, ['reports']);
  const other = fixture();
  other.card('not a section');
  assert.equal(other.window.miuDashboardCanGoBack(), false);
});
test('a user choice wins over pending refresh restoration', () => {
  const f = fixture();
  f.choose(2);
  const restored = fixture(true, f.stored());
  restored.choose(1);
  restored.tick();
  assert.deepEqual(restored.clicked, []);
});
test('a new dashboard visit clears the old saved section instead of restoring it later', () => {
  const oldState = JSON.stringify({
    current: { attribute: 'data-panel', value: 'reports' },
    stack: [{ attribute: 'data-panel', value: 'events' }]
  });
  const fresh = fixture(false, oldState);
  assert.deepEqual(JSON.parse(fresh.stored()), { current: null, stack: [] });
});
test('two tools that open the same panel are restored by their own id', () => {
  const clicked = [];
  let listener,
    timer,
    value = null;
  const nav = { querySelector: () => controls[0], querySelectorAll: () => controls };
  // PR and Dean: "Entry permits" and "All requests" both open #statusOverviewDialog.
  const controls = ['permits', 'all'].map(id => ({
    tagName: 'BUTTON',
    id,
    matches: () => false,
    hasAttribute: key => key === 'data-dashboard-panel',
    getAttribute: key => (key === 'id' ? id : key === 'data-dashboard-panel' ? 'statusOverviewDialog' : null),
    getClientRects: () => [1],
    closest: selector => (selector === '.view' ? null : nav),
    click: () => clicked.push(id)
  }));
  const run = type =>
    vm.runInNewContext(fs.readFileSync(require.resolve('../public/assets/js/dashboard-navigation.js'), 'utf8'), {
      window: {},
      location: { pathname: '/dashboard' },
      performance: { getEntriesByType: () => [{ type }] },
      sessionStorage: { getItem: () => value, setItem: (key, text) => (value = text) },
      document: {
        querySelectorAll: () => [nav],
        documentElement: { classList: { contains: () => false } },
        addEventListener: (name, callback) => (listener = callback)
      },
      setInterval: callback => {
        timer = callback;
        return 1;
      },
      clearInterval() {},
      Date
    });
  run('navigate');
  listener({ target: { closest: () => controls[1] }, isTrusted: true });
  run('reload');
  timer();
  assert.deepEqual(clicked, ['all']);
});
test('a real click on a section button, tab or card also wins over pending refresh restoration', () => {
  const f = fixture();
  f.choose(2);
  const restored = fixture(true, f.stored());
  // The section button is no tool itself: it only forwards a scripted click to one.
  const section = {
    tagName: 'BUTTON',
    matches: () => false,
    hasAttribute: () => false,
    getAttribute: () => null,
    closest: selector => (selector.includes('.staff-section-link') ? section : null)
  };
  restored.press(section);
  restored.tick();
  assert.deepEqual(restored.clicked, []);
});
test('a click made before the script loaded is not undone by refresh restoration', () => {
  const f = fixture();
  f.choose(2);
  const restored = fixture(true, f.stored(), true);
  restored.tick();
  assert.deepEqual(restored.clicked, []);
});
test('a section is kept for the swipe back as it is left, and named again when Back leads to it', () => {
  const f = fixture(),
    kept = [];
  f.window.miuKeepPage = name => kept.push(name);
  assert.equal(f.window.miuDashboardPrevious(), '');
  f.choose(1);
  f.choose(2);
  assert.deepEqual(kept, ['/dashboard#section:data-panel=overview', '/dashboard#section:data-panel=events']);
  assert.equal(f.window.miuDashboardPrevious(), kept[1]);
});
test('coming back from another page opens the section that was left, never the link that led away', () => {
  const f = fixture();
  f.choose(1);
  const back = fixture('back_forward', f.stored());
  back.tick();
  assert.deepEqual(back.clicked, ['events']);
  assert.equal(back.window.miuDashboardGoBack(), true);
  assert.deepEqual(back.clicked, ['events', 'overview']);
  const events = { attribute: 'data-panel', value: 'events' },
    link = { attribute: 'href', value: '/pages/workflow.html' };
  const left = fixture('back_forward', JSON.stringify({ current: link, stack: [events] }));
  left.tick();
  assert.deepEqual(left.clicked, ['events']);
});
test('a popup opened first does not lose the section under it', () => {
  const f = fixture();
  f.popup('openClubRequestHistoryBtn');
  f.choose(1);
  assert.equal(f.window.miuDashboardGoBack(), true);
  assert.deepEqual(f.clicked, ['overview']);
});
