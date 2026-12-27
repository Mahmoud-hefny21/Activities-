const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { aggregate, matches, sort } = require('../database/values');
const { feedEntryKey } = require('../services/content/feed-entry');
const { registerFeedInteractions } = require('../services/content/feed-interactions');
const { options, serialize, registerPublicContentPagination } = require('../services/content/public-content-pagination');
const { pageQuery } = require('../database/public-content-query');

const post = { requestId: 9, title: 'Campus photo walk', description: 'See campus through a new lens.' };
const key = feedEntryKey(3, 'posts', post);

test('Feed keys survive reordered posts and ignore media link rewrites', () => {
  const legacy = { title: 'Old post', createdAt: new Date('2026-11-09T12:00:00Z'), image: 'data:image/png;base64,YQ==' };
  assert.equal(feedEntryKey(3, 'posts', legacy), feedEntryKey(3, 'posts', { ...legacy, image: '/api/public-club-media/3/posts/4/image' }));
  assert.notEqual(feedEntryKey(3, 'events', legacy), feedEntryKey(3, 'posts', legacy));
  const row = { clubId: 3, collection: 'posts', index: 3, item: post };
  assert.equal(serialize(row, 'feed').feedKey, serialize({ ...row, index: 17 }, 'feed').feedKey);
  assert.equal(serialize(row, 'updates').feedKey, undefined);
});

function modelFixture() {
  const rows = [];
  return {
    async updateOne(filter, { $setOnInsert: record, $set: changes }) {
      const row = rows.find(item => matches(item, filter));
      if (changes) {
        if (row) Object.assign(row, changes, { updatedAt: new Date(Date.now() + 5000) });
        return { matchedCount: Number(Boolean(row)) };
      }
      if (!row) rows.push({ ...record, createdAt: new Date(), updatedAt: new Date() });
    },
    findOne(filter) {
      return {
        select() {
          return this;
        },
        async lean() {
          return rows.find(row => matches(row, filter)) || null;
        }
      };
    },
    async deleteOne(filter) {
      const index = rows.findIndex(row => matches(row, filter));
      if (index >= 0) rows.splice(index, 1);
      return { deletedCount: Number(index >= 0) };
    },
    async deleteMany(filter) {
      for (let index = rows.length - 1; index >= 0; index--) if (matches(rows[index], filter)) rows.splice(index, 1);
    },
    rows,
    async aggregate(pipeline) {
      return aggregate(rows, pipeline);
    },
    find(filter) {
      let results = rows.filter(row => matches(row, filter));
      return {
        select() {
          return this;
        },
        sort(fields) {
          results = sort(results, fields);
          return this;
        },
        skip(count) {
          results = results.slice(count);
          return this;
        },
        limit(count) {
          results = results.slice(0, count);
          return this;
        },
        async lean() {
          return results;
        }
      };
    }
  };
}

test('Likes and comments persist per account and post, including retried writes and share links', async t => {
  const account = { _id: 'a'.repeat(24), name: 'Mona Example', email: 'mona@example.test' };
  const secondAccount = { _id: 'b'.repeat(24), name: 'Nour Example' };
  const app = express();
  app.use(express.json());
  const club = { id: 3, name: 'Media Club', posts: [{ title: 'A newer post' }, post] };
  registerFeedInteractions(app, {
    Club: {
      findOne(filter) {
        return {
          select() {
            return this;
          },
          read() {
            return this;
          },
          async lean() {
            return filter.id === club.id ? club : null;
          }
        };
      }
    },
    ensureReady: async () => {},
    requireLiveDatabase: () => true,
    getStudentAccount: req => ({ first: account, second: secondAccount })[req.headers['x-fixture-user']],
    sameOrigin: () => true,
    isAdminSessionValid: async req => req.headers['x-fixture-user'] === 'admin',
    model: modelFixture()
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api/feed-interactions`;
  const request = (suffix, method = 'GET', body, user = 'first') =>
    fetch(base + suffix, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-Fixture-User': user },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
  assert.equal((await request(`/${key}/like`, 'PUT', { liked: true }, 'guest')).status, 401);
  const like = () => request(`/${key}/like`, 'PUT', { liked: true }).then(response => response.json());
  await Promise.all([like(), like()]);
  assert.deepEqual(await like(), { likes: 1, comments: 0, liked: true });
  const summary = await request(`?entries=${key}`, 'GET', null, 'second');
  assert.equal(summary.headers.get('cache-control'), 'no-store');
  assert.deepEqual((await summary.json()).entries[key], { likes: 1, comments: 0, liked: false });

  const body = { body: 'Great photos!', requestId: '12345678-1234-1234-1234-123456789abc' };
  let postedId;
  for (let attempt = 0; attempt < 2; attempt++) {
    const posted = await request(`/${key}/comments`, 'POST', body).then(response => response.json());
    assert.equal(posted.comments, 1);
    assert.match(posted.comment.id, /^[a-f0-9]{24}$/);
    if (postedId) assert.equal(posted.comment.id, postedId);
    postedId = posted.comment.id;
  }
  assert.equal((await request(`/${key}/comments`, 'GET', null, 'guest')).status, 401);
  const { comments } = await request(`/${key}/comments`, 'GET', null, 'second').then(response => response.json());
  assert.equal(comments.length, 1);
  assert.equal(comments[0].displayName, 'Mona');
  assert.equal(comments[0].body, 'Great photos!');
  assert.equal(comments[0].canDelete, false);
  assert.doesNotMatch(JSON.stringify(comments), /example\.test|accountKey/);
  assert.equal(comments[0].canEdit, false);
  // Another student cannot edit or delete the comment, even by calling the API directly.
  assert.equal((await request(`/${key}/comments/${comments[0].id}`, 'PATCH', { body: 'Hijacked' }, 'second')).status, 403);
  assert.equal((await request(`/${key}/comments/${comments[0].id}`, 'DELETE', null, 'second')).status, 403);
  assert.equal((await request(`/${key}/comments/${comments[0].id}`, 'DELETE', null, 'guest')).status, 401);
  // The author can edit (empty edits are rejected) and sees the change persisted.
  assert.equal((await request(`/${key}/comments/${comments[0].id}`, 'PATCH', { body: '   ' })).status, 400);
  assert.equal((await request(`/${key}/comments/${comments[0].id}`, 'PATCH', { body: 'Great photos, thanks!' })).status, 200);
  const edited = (await request(`/${key}/comments`).then(response => response.json())).comments[0];
  assert.deepEqual([edited.body, edited.canEdit, edited.canDelete, Boolean(edited.editedAt)], ['Great photos, thanks!', true, true, true]);
  const deleted = await request(`/${key}/comments/${comments[0].id}`, 'DELETE').then(response => response.json());
  assert.equal(deleted.comments, 0);
  assert.equal(deleted.deleted, true);
  // Moderators (admin session) can delete anyone's comment; students only their own.
  await request(`/${key}/comments`, 'POST', { body: 'Off-topic', requestId: '22345678-1234-1234-1234-123456789abc' }, 'second');
  const [offTopic] = (await request(`/${key}/comments`, 'GET', null, 'admin').then(response => response.json())).comments;
  assert.deepEqual([offTopic.canDelete, offTopic.canEdit], [true, false]);
  const removed = await request(`/${key}/comments/${offTopic.id}`, 'DELETE', null, 'admin');
  assert.equal(removed.status, 200);
  assert.equal((await removed.json()).comments, 0);
  assert.equal((await request(`/${key}/like`, 'PUT', { liked: false }).then(response => response.json())).likes, 0);

  const shared = await request(`/${key}/post`, 'GET', null, 'guest').then(response => response.json());
  assert.equal(shared.index, 1);
  assert.equal(shared.feedKey, key);
  club.posts = [post];
  assert.equal((await request(`/${key}/post`, 'GET', null, 'guest').then(response => response.json())).index, 0);
  club.posts = [];
  assert.equal((await request(`/${key}/like`, 'PUT', { liked: true })).status, 404);
});

test('My Clubs limits results to the signed-in roster and disables public caching', async t => {
  const app = express();
  const calls = [];
  registerPublicContentPagination(app, {
    ensureReady: async () => {},
    requireLiveDatabase: () => true,
    getMemberClubIds: req => (req.headers['x-fixture-user'] ? [3, 7] : null),
    readPage: async options => {
      calls.push(options);
      return { items: [], pagination: { page: 1, totalPages: 0 } };
    }
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}/api/public-content/feed?filter=my-clubs&clubId=4`;
  assert.equal((await fetch(url)).status, 401);
  assert.equal(calls.length, 0);
  const response = await fetch(url, { headers: { 'X-Fixture-User': 'student' } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(calls[0].memberClubIds, []);
  const config = { ...options('feed', { filter: 'my-clubs' }), memberClubIds: [3, 7] };
  assert.match(pageQuery(config), /OPENJSON\(@memberClubIds\)/);
});

test('Comments: replies thread under the top comment, hearts count per account, deleting a comment removes its thread', async t => {
  const users = { first: { _id: 'a'.repeat(24), name: 'Mona Example' }, second: { _id: 'b'.repeat(24), name: 'Nour Example' } };
  const app = express();
  app.use(express.json());
  const model = modelFixture();
  const club = { id: 3, name: 'Media Club', posts: [post] };
  registerFeedInteractions(app, {
    Club: {
      findOne(filter) {
        return {
          select() {
            return this;
          },
          read() {
            return this;
          },
          async lean() {
            return filter.id === club.id ? club : null;
          }
        };
      }
    },
    ensureReady: async () => {},
    requireLiveDatabase: () => true,
    sameOrigin: () => true,
    getStudentAccount: req => users[req.headers['x-fixture-user']],
    model
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api/feed-interactions/${key}`;
  const call = (suffix, method = 'GET', body, user = 'first') =>
    fetch(base + suffix, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-Fixture-User': user },
      ...(body ? { body: JSON.stringify(body) } : {})
    }).then(async response => ({ status: response.status, data: await response.json() }));
  const id = n => `${n}2345678-1234-1234-1234-123456789abc`;

  await call('/comments', 'POST', { body: 'Top comment', requestId: id(1) });
  const [top] = (await call('/comments')).data.comments;
  assert.equal(
    (await call('/comments', 'POST', { body: 'A reply', requestId: id(2), parentId: top.id }, 'second')).data.comments,
    1,
    'replies do not count as top-level comments'
  );
  let [thread] = (await call('/comments')).data.comments;
  assert.equal(thread.replies.length, 1);
  // Replying to a reply joins the same thread.
  await call('/comments', 'POST', { body: '@Nour thanks', requestId: id(3), parentId: thread.replies[0].id });
  [thread] = (await call('/comments')).data.comments;
  assert.deepEqual(
    thread.replies.map(reply => reply.body),
    ['A reply', '@Nour thanks']
  );
  assert.equal((await call('/comments', 'POST', { body: 'x', requestId: id(4), parentId: 'f'.repeat(24) })).status, 404);

  // Hearts: one per account, on comments and replies.
  assert.equal((await call(`/comments/${top.id}/like`, 'PUT', { liked: true }, 'guest')).status, 401);
  await call(`/comments/${top.id}/like`, 'PUT', { liked: true });
  assert.deepEqual((await call(`/comments/${top.id}/like`, 'PUT', { liked: true }, 'second')).data, { likes: 2, liked: true });
  await call(`/comments/${thread.replies[0].id}/like`, 'PUT', { liked: true });
  [thread] = (await call('/comments', 'GET', null, 'second')).data.comments;
  assert.deepEqual([thread.likes, thread.liked, thread.replies[0].likes, thread.replies[0].liked], [2, true, 1, false]);
  // The post's like count is unaffected by comment hearts.
  assert.equal(
    (await fetch(`http://127.0.0.1:${server.address().port}/api/feed-interactions?entries=${key}`).then(r => r.json())).entries[key].likes,
    0
  );

  // Only the author edits a reply; deleting the top comment removes its replies and every heart.
  assert.equal((await call(`/comments/${thread.replies[0].id}`, 'PATCH', { body: 'Hijack' })).status, 403);
  assert.equal((await call(`/comments/${thread.replies[0].id}`, 'PATCH', { body: 'Edited reply' }, 'second')).status, 200);
  assert.equal((await call(`/comments/${top.id}`, 'DELETE')).data.comments, 0);
  assert.equal(model.rows.length, 0);
});
