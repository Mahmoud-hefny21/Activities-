// The service worker precaches the shared stylesheets and scripts by version. When page-head.jsx bumps a version
// and sw.js does not, offline visitors keep the old file: both must name the same version.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('every versioned file the service worker precaches has the version page-head.jsx serves', () => {
  const head = fs.readFileSync('client/components/shared/page-head.jsx', 'utf8');
  const sw = fs.readFileSync('public/sw.js', 'utf8');
  const versions = new Map([...head.matchAll(/'(\/assets\/[^']+)': '([^']+)'/g)].map(match => [match[1], match[2]]));
  const precached = [...sw.matchAll(/'(\/assets\/[^'?]+)\?v=([^']+)'/g)];
  assert.ok(precached.length > 3);
  for (const [, file, version] of precached) {
    if (versions.has(file)) assert.equal(version, versions.get(file), `${file} in sw.js`);
  }
});

// These stylesheets are added when a tool opens inside a dashboard, so they are not in the page's own <head>.
test('panels opened inside a dashboard load the same stylesheet versions as the full pages', () => {
  const head = fs.readFileSync('client/components/shared/page-head.jsx', 'utf8');
  const panels = fs.readFileSync('client/lib/report-dashboard-panels.mjs', 'utf8');
  const versions = new Map([...head.matchAll(/'(\/assets\/[^']+)': '([^']+)'/g)].map(match => [match[1], match[2]]));
  const loaded = [...panels.matchAll(/'(\/assets\/css\/[^'?]+)\?v=([^']+)'/g)];
  assert.ok(loaded.length > 0);
  for (const [, file, version] of loaded) assert.equal(version, versions.get(file), file);
});
