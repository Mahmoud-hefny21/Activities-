// A malformed application or form number is a wrong address (404), never "the data store is unavailable" (503).
const test = require('node:test');
const { serverSource, serverPart } = require('./helpers/server-source');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const express = require('express');

const source = serverSource();

test('malformed application ids answer 404 before any database lookup; real ids and the code form pass', async t => {
  const app = express();
  vm.runInNewContext(
    serverPart(
      'const requireNumericId =',
      "app.use(['/api/my-forms/:id'",
      "app.use('/api/club/content/:id'",
      "app.use(['/api/committee/status/:id'"
    ),
    { app, Number, isContentType: id => id === 'feed' }
  );
  app.use((req, res) => res.sendStatus(200));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const status = async path => (await fetch(`http://127.0.0.1:${server.address().port}${path}`)).status;
  for (const id of ['undefined', 'abc', '1e30', '9'.repeat(30), "1'--"]) {
    for (const path of [
      `/api/my-forms/${id}`,
      `/api/applications/${id}/status`,
      `/api/admin/applications/${id}/status`,
      `/api/club/content/${id}`,
      `/api/committee/status/${id}`,
      `/api/committee/requests/${id}/action`
    ])
      assert.equal(await status(path), 404, path);
  }
  for (const path of [
    '/api/my-forms/access',
    '/api/my-forms/12',
    '/api/applications/12/status',
    '/api/admin/applications/12',
    '/api/applications',
    '/api/club/content',
    '/api/club/content/feed',
    '/api/club/content/12/reschedule',
    '/api/committee/requests',
    '/api/committee/requests/12/action'
  ])
    assert.equal(await status(path), 200, path);
});

test('a submission that loses the race for an id takes the next one; other failures are not retried', async () => {
  const start = source.indexOf('async function createWithNextContentId'),
    end = source.indexOf('\n}\n', start) + 2;
  assert.ok(start >= 0 && end > start);
  const used = new Set([1]);
  let highest = 1;
  const ContentRequest = { findOne: () => query(() => ({ id: highest })) };
  // Number 2 was deleted: it is never given again.
  const query = value => ({ sort: () => query(value), select: () => query(value), session: () => query(value), lean: async () => value() });
  const AuditLog = { find: () => query(() => [{ targetId: '2' }]) };
  const lastStart = source.indexOf('async function lastContentId'),
    context = { ContentRequest, AuditLog, Promise, Math, Number, setTimeout: run => setImmediate(run) };
  context.lastContentId = vm.runInNewContext(`(${source.slice(lastStart, source.indexOf('\n}\n', lastStart) + 2)})`, context);
  const createWithNextContentId = vm.runInNewContext(`(${source.slice(start, end)})`, context);
  const duplicate = keyPattern => Object.assign(new Error('Duplicate database key.'), { code: 11000, keyPattern });
  const create = async id => {
    await null;
    if (used.has(id)) throw duplicate({ id: 1 });
    used.add(id);
    highest = Math.max(highest, id);
    return id;
  };
  assert.deepEqual((await Promise.all([1, 2, 3].map(() => createWithNextContentId(create)))).sort(), [3, 4, 5]);
  let calls = 0;
  await assert.rejects(
    createWithNextContentId(async () => {
      calls++;
      throw duplicate({ email: 1 });
    }),
    { code: 11000 }
  );
  assert.equal(calls, 1);
  calls = 0;
  await assert.rejects(
    createWithNextContentId(async () => {
      calls++;
      throw duplicate({ id: 1 });
    }),
    { code: 11000 }
  );
  assert.equal(calls, 8);
});

test('old club addresses open the club or the directory instead of a missing page', async t => {
  const app = express();
  const start = source.indexOf("app.get(['/club.html'"),
    end = source.indexOf('\n});', start) + 4;
  vm.runInNewContext(source.slice(start, end), { app, Number });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const target = async path =>
    (await fetch(`http://127.0.0.1:${server.address().port}${path}`, { redirect: 'manual' })).headers.get('location');
  assert.equal(await target('/club.html?id=5'), '/index.html?club=5');
  assert.equal(await target('/club-details.html?id=5'), '/index.html?club=5');
  for (const path of ['/club.html', '/club-details.html?id=//evil.example']) assert.equal(await target(path), '/clubs');
});
