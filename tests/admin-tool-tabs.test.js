const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Each "Management tools" tab filters by tool.category, so a tab key no tool uses always shows "0 tools".
test('every management tools tab names a category that tools use', async () => {
  const { default: tools } = await import('../client/lib/admin-dashboard-tools.mjs');
  const template = fs.readFileSync(path.join(__dirname, '../client/templates/admin-dashboard-v2.jsx'), 'utf8');
  const tabs = [...template.matchAll(/data-tools-tab="([^"]+)"/g)].map(match => match[1]).filter(tab => tab !== 'all');
  const categories = new Set(tools.map(tool => tool.category));
  assert.equal(tabs.length, 5);
  for (const tab of tabs) assert.ok(categories.has(tab), `tab "${tab}" matches no tool`);
});
