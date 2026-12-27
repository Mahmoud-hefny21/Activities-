const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs');
const { JSDOM } = require('jsdom');
const read = name => fs.readFileSync(require.resolve('../public/assets/js/' + name), 'utf8');

function page(t, storage, saved) {
  const dom = new JSDOM('<p></p>', { url: 'https://activities.example.test/', runScripts: 'outside-only', pretendToBeVisual: true });
  t.after(() => dom.window.close());
  const { window } = dom;
  for (const [key, value] of Object.entries(storage)) window.localStorage.setItem(key, value);
  Object.assign(window, { Request, Response, Headers });
  window.fetch = async (url, options) => ({ ok: true, json: async () => (options?.method === 'PUT' ? JSON.parse(options.body) : saved) });
  window.eval(read('shared.js'));
  window.eval(read('saved-content.js'));
  return { window, shown: () => window.document.documentElement.classList.contains('has-saved') };
}

test('the bookmark in the header appears with the first saved item and leaves with the last', async t => {
  const { window, shown } = page(t, {}, { authenticated: true, keys: [] });
  assert.equal(shown(), false);
  await window.MiuSaved.set('event:u1', true);
  assert.equal(shown(), true);
  assert.equal(window.localStorage.getItem('miu:has-saved'), '1');
  await window.MiuSaved.set('event:u1', false);
  assert.equal(shown(), false);
});

test('it is right before the server answers, and items kept on the device count too', async t => {
  assert.equal(page(t, { 'miu:has-saved': '1' }, {}).shown(), true);
  const { window, shown } = page(t, { 'miu-saved-posts': '["u3"]' }, { authenticated: false });
  await window.MiuSaved.load();
  assert.equal(shown(), true);
});

test('the stylesheet hides the bookmark while nothing is saved', () => {
  const css = fs.readFileSync(require.resolve('../public/assets/css/base.css'), 'utf8');
  assert.match(css, /html:not\(\.has-saved\) #site-header \[data-nav="saved"\]\s*\{\s*display: none !important;\s*\}/);
});
