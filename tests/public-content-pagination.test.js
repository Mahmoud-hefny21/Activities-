const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const express = require('express');
const P = require('../services/content/public-content-pagination');

function data(total, requested = 1, size = 10) {
  const pagination = P.metadata(total, requested, size);
  return {
    pagination,
    items: Array.from({ length: Math.min(size, total - (pagination.page - 1) * size) }, (_, i) => ({
      id: (pagination.page - 1) * size + i + 1
    }))
  };
}

test('real counts drive empty, exact, partial and arbitrarily large page totals', () => {
  for (const [total, pages] of [
    [0, 0],
    [7, 1],
    [10, 1],
    [11, 2],
    [25, 3],
    [100, 10],
    [10001, 1001]
  ]) {
    const meta = P.metadata(total, 99999, 10);
    assert.equal(meta.totalPages, pages);
    assert.equal(meta.page, pages || 1);
  }
  assert.equal(P.options('invalid'), null);
  const opts = P.options('feed', { page: '-1', pageSize: '99999', filter: 'invalid', clubId: 'bad', post: 'no' });
  assert.equal(opts.page, 1);
  assert.equal(opts.pageSize, 50);
  assert.equal(opts.filter, 'all');
  assert.equal(opts.clubId, 0);
  assert.equal(P.options('events').pageSize, 8);
  assert.equal(P.options('feed', { post: '1790000000000', clubId: '1790000000001' }).post, 1790000000000);
  assert.equal(P.options('feed', { post: '1790000000000', clubId: '1790000000001' }).clubId, 1790000000001);
});
test('event pages rank newest publications before paging, with deterministic ties', () => {
  const opts = P.options('events', { page: 2 });
  const sql = require('../database/public-content-query').pageQuery(opts);
  assert.match(sql, /ROW_NUMBER\(\) OVER \(ORDER BY published DESC, university, clubId, collection, \[index\]\)/);
  assert.match(sql, /WHERE position>\(CAST\(@current AS BIGINT\)-1\)\*@pageSize/);
});

test('upcoming events are filtered and sorted before paging across all publications', () => {
  const opts = P.options('events', { filter: 'upcoming', pageSize: 12 });
  assert.equal(opts.filter, 'upcoming');
  assert.equal(P.options('feed', { filter: 'upcoming' }).filter, 'all');
  const sql = require('../database/public-content-query').pageQuery(opts);
  assert.match(sql, /CONVERT\(DATE,eventDate\) BETWEEN CONVERT\(DATE,@today\) AND DATEADD\(day,30,CONVERT\(DATE,@today\)\)/);
  assert.match(sql, /ROW_NUMBER\(\) OVER \(ORDER BY eventDate, published DESC, university, clubId, collection, \[index\]\)/);
});
test('public output strips private fields and preserves original indexes for media links', () => {
  const row = P.serialize({
    clubId: 4,
    clubName: 'Club',
    collection: 'sponsors',
    index: 21,
    updatedAt: '2026-10-19',
    item: { title: 'Sponsor', sponsorLogo: 'data:image/png;base64,YQ==', staffEmail: 'secret', privateBudget: 10 }
  });
  assert.match(row.item.sponsorLogo, /\/4\/sponsors\/21\/sponsorLogo\?v=/);
  assert.equal(row.item.staffEmail, undefined);
  assert.equal(row.item.privateBudget, undefined);
  const uni = P.serialize({
    university: true,
    clubId: 0,
    collection: 'events',
    index: 99,
    item: { id: 99, type: 'event', registrationEnabled: false, attendanceEnabled: true, publishedBy: 'private' }
  });
  assert.equal(uni.club.name, 'Misr International University');
  // Attendance can be taken without registration, so the stored setting is shown as is.
  assert.equal(uni.item.attendanceEnabled, true);
  assert.equal(uni.item.publishedBy, undefined);
  const off = P.serialize({
    university: true,
    clubId: 0,
    collection: 'events',
    index: 98,
    item: { id: 98, type: 'event', registrationEnabled: false, attendanceEnabled: false }
  });
  assert.equal(off.item.attendanceEnabled, false);
});
test('SQL Extended JSON dates decode exactly like database model reads', () => {
  const createdAt = new Date('2026-10-19T09:00:00Z');
  const item = require('bson').EJSON.stringify({ id: 17, type: 'event', title: 'University event', createdAt, updatedAt: createdAt });
  const row = P.serialize({ clubId: 0, collection: 'events', index: 17, university: true, item });
  assert.ok(row.item.createdAt instanceof Date);
  assert.equal(row.item.createdAt.toISOString(), createdAt.toISOString());
  assert.equal(JSON.parse(JSON.stringify(row.item)).createdAt, createdAt.toISOString());
});
// The page buttons and loading in the browser are tested in tests/react/public-content.test.jsx.
test('HTTP route validates section, normalizes parameters and returns briefly edge-cached metadata', async t => {
  const app = express();
  let captured;
  P.registerPublicContentPagination(app, {
    ensureReady: async () => {},
    requireLiveDatabase: () => true,
    readPage: async opts => {
      captured = opts;
      return data(25, opts.page, opts.pageSize);
    }
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const response = await fetch(`${base}/api/public-content/feed?page=3&pageSize=10&filter=events&q=club`);
  assert.equal(response.headers.get('cache-control'), 'public, max-age=0, s-maxage=20, stale-while-revalidate=300');
  const result = await response.json();
  assert.equal(result.pagination.totalPages, 3);
  assert.equal(result.items.length, 5);
  assert.equal(captured.filter, 'events');
  assert.equal(captured.q, 'club');
  assert.equal((await fetch(`${base}/api/public-content/unknown`)).status, 404);
});

test('the Events timeline includes MIU and faculty events; a single club page and the Feed stay club-only', () => {
  const sql = fs.readFileSync(require.resolve('../database/public-content-query'), 'utf8');
  assert.match(sql, /\['updates', 'events'\]\.includes\(o\.section\) && !o\.clubId/);
});
