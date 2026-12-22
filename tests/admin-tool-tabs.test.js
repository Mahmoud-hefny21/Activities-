const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { toolIds, renderDashboardPage } = require('../services/admin-dashboard-pages');
const tools = require('../client/lib/admin-dashboard-tools.mjs').default;

// The sidebar is also what the phone menu lists, so a tool missing there cannot be reached on a phone.
test('every tool has exactly one sidebar link and one card on the overview', () => {
  const html = renderDashboardPage(path.join(__dirname, '..'));
  for (const id of toolIds) {
    assert.equal(html.split(`data-nav-tool="${id}"`).length - 1, 1, `${id} in the sidebar`);
    assert.match(html.slice(html.indexOf('id="widgetGrid"')), new RegExp(`href="/admin/${id}"`), `${id} on the overview`);
  }
});
test('every tool belongs to one group', () => {
  const grouped = tools.groups.flatMap(group => group.toolIds);
  assert.deepEqual([...grouped].sort(), [...toolIds].sort());
  assert.equal(new Set(grouped).size, grouped.length);
});
test('a tool page names its tool in the tab, the title and the sidebar', () => {
  for (const tool of ['', ...tools]) {
    const html = renderDashboardPage(path.join(__dirname, '..'), tool.id);
    const title = tool ? tool.title.replaceAll('&', '&amp;') : '';
    assert.equal(html.split('aria-current="page"').length - 1, 1);
    assert.match(html, new RegExp(`data-nav-tool="${tool.id || ''}"[^>]*aria-current="page"|aria-current="page"[^>]*data-nav-tool="${tool.id || ''}"`));
    if (tool) { assert.ok(html.includes(`<title>${title} · Admin Dashboard`)); assert.ok(html.includes(`id="toolTitle">${title}<`)); }
  }
});
