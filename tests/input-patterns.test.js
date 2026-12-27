const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const client = path.resolve(__dirname, '../client');

// Browsers compile pattern="" with the v flag and ignore the whole rule when it is invalid there.
test('every pattern attribute is a valid rule in the browser', () => {
  const patterns = fs
    .readdirSync(client, { recursive: true })
    .filter(file => file.endsWith('.jsx'))
    .flatMap(file =>
      [...fs.readFileSync(path.join(client, file), 'utf8').matchAll(/\spattern="([^"]+)"/g)].map(match => ({ file, pattern: match[1] }))
    );
  assert.ok(patterns.length >= 3);
  for (const { file, pattern } of patterns) {
    assert.doesNotThrow(() => new RegExp(pattern, 'v'), `${file}: ${pattern}`);
    if (!pattern.includes('miuegypt')) continue;
    const rule = new RegExp(`^(?:${pattern})$`, 'v');
    assert.ok(rule.test('first-last_1.x+y@miuegypt.edu.eg'), file);
    assert.ok(!rule.test('someone@gmail.com'), file);
  }
});
