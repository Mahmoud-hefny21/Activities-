const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const values = require('../database/values');
const { createViewCounts } = require('../services/content/view-counts');

// The site's own update rules (database/values.js) on one record in memory.
function settings() {
  let record = null;
  return { get record() { return record; },
    findOne: ({ key }) => ({ lean: async () => record?.key === key ? record : null }),
    findOneAndUpdate: ({ key }, operation, options) => ({ lean: async () => {
      assert.ok(options.upsert && options.new);
      record = values.update(record || { key }, operation, !record);
      return record;
    } }) };
}

test('views are counted in the database and the old numbers are taken over once', async () => {
  const SiteSetting = settings(), counts = createViewCounts({ SiteSetting, oldCounts: { clubs: { 1: 98 }, events: { '1:request:8': 45 } } });
  assert.equal((await counts.read())('clubs', 1), 98, 'the old numbers show before the first new view');
  assert.equal(await counts.add('clubs', 1), 99);
  assert.equal(await counts.add('clubs', 7), 1);
  assert.equal(await counts.add('events', '1:request:8'), 46);
  assert.equal(await counts.add('events', '2:0'), 1);
  // Another server, or the same one after a restart, with an empty folder.
  const other = createViewCounts({ SiteSetting, oldCounts: { clubs: {}, events: {} } });
  assert.equal(await other.add('clubs', 1), 100);
  const views = await other.read();
  assert.deepEqual([views('clubs', 1), views('clubs', 7), views('clubs', 3), views('events', '1:request:8'), views('events', '2:0')], [100, 1, 0, 46, 1]);
  assert.ok(SiteSetting.record.title && SiteSetting.record.subtitle, 'both are required by the model');
});

test('the server no longer writes view counts to a file', () => {
  const source = fs.readFileSync(require.resolve('../server'), 'utf8');
  assert.doesNotMatch(source, /writeJsonFile\((?:club|event)ViewsFile/);
});
