const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { toolIds, renderDashboardPage } = require('../services/admin/admin-dashboard-pages');
const tools = require('../client/lib/admin-dashboard-tools.mjs').default;
const root = path.join(__dirname, '..'),
  text = value => value.replaceAll('&', '&amp;');

// The sidebar is also what the phone menu lists, so a page missing there cannot be reached on a phone.
test('every tool belongs to one page, and every page has one sidebar link (the own account is in the header)', () => {
  assert.deepEqual(tools.pages.flatMap(page => page.toolIds).sort(), [...toolIds].sort());
  const html = renderDashboardPage(root),
    sidebar = html.slice(html.indexOf('id="dashboardNavigation"'), html.indexOf('</aside>'));
  for (const {
    key,
    section,
    toolIds: [first]
  } of tools.pages) {
    assert.equal(sidebar.split(`data-nav-page="${key}"`).length - 1, section === null ? 0 : 1, key);
    assert.ok(html.includes(`href="/admin/${first}"`), key);
  }
});
test('a tool page marks its page in the sidebar and its tab, and names both', () => {
  for (const tool of tools) {
    const html = renderDashboardPage(root, tool.id),
      page = tools.pages.find(item => item.key === tool.page);
    assert.equal(html.split('aria-current="page"').length - 1, page.section === null ? 0 : 1, tool.id);
    assert.ok(html.includes(`<title>${text(tool.title)} · Admin Dashboard`), tool.id);
    assert.ok(html.includes(`id="toolTitle">${text(page.title)}<`), tool.id);
    if (page.toolIds.length < 2) assert.ok(!html.includes('class="ad-tabs"'), tool.id);
    else
      for (const id of page.toolIds)
        assert.ok(html.includes(`<a href="/admin/${id}"${id === tool.id ? ' aria-current="true"' : ''}>`), `${id} on ${tool.id}`);
  }
});
test('the address of a merged tool leads to the tool that took it over', () => {
  for (const [old, target] of Object.entries(tools.moved)) {
    assert.ok(!toolIds.includes(old), old);
    assert.ok(toolIds.includes(target.split('?')[0].replace('/admin/', '')), `${old} -> ${target}`);
  }
});
