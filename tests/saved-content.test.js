const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { registerSavedContent } = require('../services/content/saved-content');

test('Saved uses canonical event keys and persists per account', async t => {
  const posts = [{ requestId: 9, title: 'Campus photo walk' }];
  const events = [{ requestId: 8, title: 'Club workshop', date: '2030-12-05' }];
  const documents = new Map();
  const query = rows => ({
    select() {
      return this;
    },
    sort() {
      return this;
    },
    async lean() {
      return rows;
    }
  });
  const app = express();
  app.use(express.json());
  registerSavedContent(app, {
    Club: { find: () => query([{ id: 3, name: 'Media Club', posts, events }]) },
    UniversityContent: {
      find: () => query([{ id: 81, type: 'event', title: 'MIU welcome', publisherType: 'faculty', publisherKey: 'pharmacy' }])
    },
    ensureReady: async () => {},
    requireLiveDatabase: () => true,
    getEmail: req => (req.headers['x-owner'] ? req.headers['x-owner'] + '@example.test' : ''),
    sameOrigin: req => !req.headers['x-cross-origin'],
    model: {
      find: filter => query([...documents.values()].filter(row => row.accountKey === filter.accountKey)),
      async updateOne(filter, { $setOnInsert }) {
        if (!documents.has(filter._id)) documents.set(filter._id, $setOnInsert);
      },
      async deleteOne(filter) {
        documents.delete(filter._id);
      }
    }
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port + '/api/saved';
  const request = (suffix = '', owner = 'a', body, headers = {}) =>
    fetch(base + suffix, {
      method: body ? 'PUT' : 'GET',
      headers: { ...(owner ? { 'X-Owner': owner } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body && JSON.stringify(body)
    });
  const post = 'feed:3.posts.r9',
    event = 'event:3.events.r8',
    university = 'event:u81';
  for (const id of [post, event, 'feed:3.events.r8', 'event:3-0', university]) {
    assert.equal((await request('', 'a', { id, saved: true })).status, 200);
  }
  assert.equal(documents.size, 3);
  assert.deepEqual(new Set((await (await request()).json()).keys), new Set([post, event, university]));
  assert.deepEqual(await (await request('', 'b')).json(), { authenticated: true, keys: [] });
  assert.equal((await request('', '', { id: post, saved: true })).status, 401);
  assert.equal((await request('', 'a', { id: post, saved: false }, { 'X-Cross-Origin': '1' })).status, 403);
  events.unshift({ requestId: 10, title: 'Another event' });
  const hydration = await (await request('/items?' + new URLSearchParams({ entries: [post, event, university].join(',') }), '')).json();
  assert.equal(hydration.items[0].href, '/pages/feed.html?entry=3.posts.r9');
  assert.equal(hydration.items[1].href, '/pages/event.html?club=3&event=1');
  assert.equal(hydration.items[2].organizer, 'Faculty of Pharmacy');
  assert.equal((await request('', 'a', { id: event, saved: false })).status, 200);
  assert.equal((await (await request()).json()).keys.includes(event), false);
  assert.equal((await request('', 'a', { id: 'feed:3.posts.r999', saved: true })).status, 404);
});
