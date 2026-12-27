const test = require('node:test');
const { serverSource, serverPart } = require('./helpers/server-source');
const assert = require('node:assert/strict');
require('../services/platform/async-route-errors');
const express = require('express');
const { allowAttempt } = require('../services/security/attempt-limit');
const { findApplicationConflict, MESSAGES } = require('../services/clubs/club-membership-check');
const { graduatesOf } = require('./helpers/graduates.cjs');
const source = serverSource();

test('an error in an async route, router or middleware is answered and never stops the site', async t => {
  const app = express(),
    router = express.Router();
  // What a malformed form did: Number({ valueOf: 1, toString: 1 }) throws before the route's own try.
  app.post('/route', express.json(), async (req, res) => {
    Number(req.body.clubId);
    res.end();
  });
  app.use('/middleware', async () => {
    throw new Error('middleware');
  });
  router.get('/x', async () => {
    throw undefined;
  });
  app.use('/router', router);
  app.get('/ok', async (req, res) => res.end('ok'));
  app.use((error, req, res, next) => res.status(500).end(error.name));
  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  t.after(() => server.close());
  const call = (path, options) =>
    fetch(`http://127.0.0.1:${server.address().port}${path}`, options).then(async r => [r.status, await r.text()]);
  assert.deepEqual(
    await call('/route', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"clubId":{"valueOf":1,"toString":1}}'
    }),
    [500, 'TypeError']
  );
  assert.deepEqual(await call('/middleware'), [500, 'Error']);
  assert.deepEqual(await call('/router/x'), [500, 'Error']);
  assert.deepEqual(await call('/ok'), [200, 'ok']);
});

test('server.js turns the async error handling on before it creates any route', () => {
  assert.ok(source.indexOf("require('./services/platform/async-route-errors')") < source.indexOf('const app = express()'));
  assert.ok(source.includes("require('./services/platform/async-route-errors')"));
});

test('a new application never carries a rating from the applicant, and its text is limited like an edited one', () => {
  const route = serverPart("app.post('/api/applications'");
  assert.doesNotMatch(route, /payload\.rating/);
  for (const [field, max] of [
    ['studentName', 160],
    ['major', 120],
    ['phone', 40],
    ['motivation', 2000],
    ['notes', 2000]
  ]) {
    assert.ok(route.includes(`cleanText(payload.${field}, ${max})`), field);
    assert.ok(source.includes(`['${field}', ${max}]`), `${field} has the same limit in PATCH /api/my-forms/:id`);
  }
});

test('attempts are limited per visitor, start again after the window, and old visitors are forgotten', t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000 });
  const attempts = new Map();
  assert.deepEqual(
    [1, 2, 3].map(() => allowAttempt(attempts, 'a', 2, 1000)),
    [true, true, false]
  );
  assert.equal(allowAttempt(attempts, 'b', 2, 1000), true, 'another visitor has their own limit');
  t.mock.timers.setTime(2500);
  assert.equal(allowAttempt(attempts, 'a', 2, 1000), true);
  for (let i = 0; i < 2001; i++) attempts.set('old' + i, [1000]);
  allowAttempt(attempts, 'c', 2, 1000);
  assert.deepEqual([...attempts.keys()].sort(), ['a', 'c']);
  assert.doesNotMatch(source, /attempts?\b.*req\.ip|key = req\.ip/, 'the limits use the real visitor address, also behind Vercel');
});

test('an edited form cannot take the email of a member or of someone who already applied', async () => {
  const query = value => ({
    select() {
      return this;
    },
    lean: async () => value
  });
  let filter;
  const models = ({ roster = [], existing = null } = {}) => ({
    Club: { findOne: () => query({ id: 1, memberRoster: roster }) },
    ClubAccount: { find: () => query([]) },
    Application: {
      find: () => query([]),
      findOne: value => {
        filter = value;
        return query(existing);
      }
    },
    Graduate: graduatesOf('gone@miuegypt.edu.eg')
  });
  const check = (options, extra) => findApplicationConflict({ ...models(options), clubId: 1, email: 'a@miuegypt.edu.eg', ...extra });
  assert.equal(await check({ roster: [{ email: 'A@miuegypt.edu.eg' }] }), MESSAGES.member);
  assert.match(await check({ existing: { id: 9 } }), /already applied/);
  assert.equal(await check({}, { email: 'gone@miuegypt.edu.eg', excludeId: 5 }), MESSAGES.graduate);
  assert.equal(await check({}, { excludeId: 5 }), null);
  assert.deepEqual(filter.id, { $ne: 5 }, 'the form being edited is not its own duplicate');
  await check({}, { student: { _id: 's', email: 'B@miuegypt.edu.eg' } });
  assert.deepEqual(filter.$or, [{ email: 'a@miuegypt.edu.eg' }, { studentAccountId: 's' }, { email: 'b@miuegypt.edu.eg' }]);
  assert.equal(filter.id, undefined);
});
