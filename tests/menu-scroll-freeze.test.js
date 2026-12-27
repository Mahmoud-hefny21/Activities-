// While any menu is open, the page behind it stays still; scrolling a long menu never moves the page.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('the page freezes behind the account menu, the top menu, the bottom-bar menu, drawers and popups', () => {
  const css = fs.readFileSync('public/assets/css/site-theme.css', 'utf8').replace(/\r\n/g, '\n');
  const start = css.indexOf('/* Freeze the page behind any open popup');
  const rule = css.slice(start, css.indexOf('}', start));
  for (const open of [
    'body.modal-open',
    'dialog[open]:modal',
    'body.dashboard-drawer-open',
    '#navLinks.open',
    '.bottom-bar-menu.is-open',
    '.nav-profile-backdrop:not([hidden])'
  ]) {
    assert.ok(rule.includes(`html:has(${open})`), open);
  }
  assert.match(rule, /overflow: hidden !important/);
  assert.match(css, /\.nav-profile-dropdown,\n\.bottom-bar-menu,\n#navLinks \{\n  overscroll-behavior: contain;/);
});
