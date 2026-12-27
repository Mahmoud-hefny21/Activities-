const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../database/values');
const { createUniversityPublisher } = require('../services/content/university-content-admin');
const payload = { type: 'announcement', title: 'Holiday notice', description: 'Campus closes early.', imageChoice: 'logo' };
const hour = 60 * 60 * 1000;

function fixture() {
  const rows = [],
    notices = [];
  const chain = run => ({
    select() {
      return this;
    },
    sort() {
      return this;
    },
    lean: async () => structuredClone(await run())
  });
  class UniversityContent {
    constructor(value) {
      Object.assign(this, structuredClone(value));
      this._id ||= String(Math.random());
    }
    async save() {
      const now = new Date();
      rows.push({ ...structuredClone({ ...this }), createdAt: now, updatedAt: now });
    }
    static findById(id) {
      return chain(() => rows.find(row => row._id === String(id)) || null);
    }
    static findOne(filter) {
      return chain(() => rows.find(row => V.matches(row, filter)) || null);
    }
    static find(filter = {}) {
      return chain(() => rows.filter(row => V.matches(row, filter)));
    }
    static findOneAndUpdate(filter, operation) {
      return chain(() => {
        const row = rows.find(item => V.matches(item, filter));
        if (!row) return null;
        Object.assign(row, V.update(row, operation, false), { updatedAt: new Date(Date.now() + rows.length) });
        return row;
      });
    }
  }
  const deps = {
    UniversityContent,
    cleanText: value => String(value || '').trim(),
    parseInteraction: () => ({ interaction: 'none', question: '', options: [] }),
    readCloudinaryAsset: async () => null,
    cloudinaryFolders: {},
    dispatchPublishedContentNotifications: async notice => {
      notices.push(notice);
    }
  };
  return { rows, notices, publisher: createUniversityPublisher(deps), UniversityContent };
}
const live = rows => rows.filter(row => V.matches(row, { publishAt: null })).map(row => row.title);

test('a scheduled MIU post stays hidden and unannounced until its time, then goes live once', async () => {
  const f = fixture();
  const { record } = await f.publisher.create({ ...payload, publishAt: new Date(Date.now() + hour).toISOString() }, 'events@miu');
  assert.ok(record.publishAt);
  assert.deepEqual(live(f.rows), []);
  assert.equal(f.notices.length, 0);
  assert.deepEqual(await f.publisher.publishDue(), { published: 0 });
  f.rows[0].publishAt = new Date(Date.now() - 1000);
  assert.deepEqual(await f.publisher.publishDue(), { published: 1 });
  assert.deepEqual(live(f.rows), ['Holiday notice']);
  assert.ok(f.rows[0].publishedAt);
  assert.equal(f.notices.length, 1);
  assert.deepEqual(await f.publisher.publishDue(), { published: 0 });
  assert.equal(f.notices.length, 1);
});
test('posts without a time, or with a past time, publish and are announced at once', async () => {
  for (const publishAt of [undefined, '', new Date(Date.now() - hour).toISOString()]) {
    const f = fixture();
    await f.publisher.create({ ...payload, ...(publishAt === undefined ? {} : { publishAt }) }, 'events@miu');
    assert.deepEqual(live(f.rows), ['Holiday notice']);
    assert.equal(f.notices.length, 1);
  }
});
test('a waiting post can be rescheduled or published now; a live post cannot be hidden again', async () => {
  const f = fixture();
  let { record } = await f.publisher.create({ ...payload, publishAt: new Date(Date.now() + hour).toISOString() }, 'events@miu');
  const later = new Date(Date.now() + 2 * hour);
  record = await f.publisher.update(record.id, { ...payload, updatedAt: record.updatedAt, publishAt: later.toISOString() });
  assert.equal(new Date(record.publishAt).getTime(), later.getTime());
  assert.deepEqual(live(f.rows), []);
  record = await f.publisher.update(record.id, { ...payload, updatedAt: record.updatedAt, publishAt: '' });
  assert.equal(record.publishAt, null);
  assert.deepEqual(live(f.rows), ['Holiday notice']);
  assert.equal(f.notices.length, 1);
  record = await f.publisher.update(record.id, { ...payload, updatedAt: record.updatedAt, publishAt: later.toISOString() });
  assert.equal(record.publishAt, null, 'a live post stays live');
  assert.equal(f.notices.length, 1);
});
