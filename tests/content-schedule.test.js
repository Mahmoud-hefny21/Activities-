const test = require('node:test');
const assert = require('node:assert/strict');
const { contentPublishAt } = require('../services/content/content-schedule');

test('publication time: absent keeps the saved value, empty means on approval, a valid time is kept', () => {
  assert.deepEqual(contentPublishAt('event', undefined), {});
  assert.deepEqual(contentPublishAt('event', ''), { value: null });
  assert.deepEqual(contentPublishAt('feed', null), { value: null });
  const at = new Date(Date.now() + 3600000).toISOString();
  assert.equal(contentPublishAt('booth', at).value.toISOString(), at);
  assert.deepEqual(contentPublishAt('entry_permit', at), { value: null }, 'only public content can be scheduled');
});
test('publication time: bad values and times more than a year away are refused', () => {
  for (const value of ['tomorrow', 123, {}, 'x'.repeat(41)]) assert.match(contentPublishAt('event', value).error, /valid publication/);
  assert.match(contentPublishAt('event', new Date(Date.now() + 400 * 86400000).toISOString()).error, /next year/);
});
