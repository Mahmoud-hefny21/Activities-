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
