// "Complete your profile": who is asked, for what, and that only empty fields are ever written.
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { registerMissingDetails } = require('../services/accounts/missing-details');

const email = 'student2406700@miuegypt.edu.eg', CS = 'Faculty of Computer Science';
async function serve(t, { rows, staff = null, student = null, origin = true, photo = { url: 'me.jpg' } }) {
  const query = value => ({ select() { return this; }, sort() { return this; }, lean: async () => value });
  const writes = [], synced = [], app = express();
  app.use(express.json());
  registerMissingDetails(app, {
    Club: { find: () => query([]) }, Application: { findOne: () => query(null) }, AccountPhoto: { findOne: () => query(photo) },
    StudentAccount: {
      findOne: filter => query(rows.find(row => row.email === filter.email) || null),
      updateOne: async () => ({ matchedCount: 1 }),
      findOneAndUpdate(filter, update, options) {
        let row = rows.find(item => item.email === filter.email);
        if (!row && options.upsert) rows.push(row = { _id: 'new', ...update.$setOnInsert });
        writes.push(update.$set); Object.assign(row, update.$set);
        return query({ ...row });
      }
    },
    getStaff: async () => staff, getStudent: async () => { const row = rows.find(item => item.email === student); return row ? { ...row } : null; },
    ready: () => true, sameOrigin: () => origin, afterSave: async (before, saved) => { synced.push([before.major || '', saved.major]); }
  });
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const call = async (body, cookie = 'miu_student=x', search = '') => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/my-details/missing${search}`, { method: body ? 'PUT' : 'GET', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: body && JSON.stringify(body) });
    return { status: response.status, data: response.status === 204 ? null : await response.json() };
  };
  return { call, writes, synced };
}
const record = extra => ({ _id: 's', email, name: 'Student Name', universityId: '2024/06700', major: '', phone: '01012345678', ...extra });

test('a student is asked only for what is empty, and nothing else is written', async t => {
  const rows = [record()], { call, writes, synced } = await serve(t, { rows, student: email });
  assert.deepEqual((await call()).data, { missing: ['major'] });
  assert.equal((await call({ major: 'Wizardry' })).status, 422);
  assert.deepEqual((await call({ major: CS, name: 'Another Name', phone: '01099999999' })).data, { missing: [] });
  assert.deepEqual(writes, [{ major: CS }]);
  assert.deepEqual(synced, [['', CS]]);
  await call({ major: 'Faculty of Pharmacy' });
  assert.equal(rows[0].major, CS, 'a saved value is never replaced here');
});

test('presidents, vice presidents and heads are asked too, also without a student record yet', async t => {
  for (const role of ['president', 'vice_president', 'head']) {
    const { call } = await serve(t, { rows: [record({ phone: '' })], staff: { email, role } });
    assert.deepEqual((await call()).data, { missing: ['major', 'phone'] });
    assert.equal((await call({ major: CS, phone: '123' })).status, 422);
    assert.deepEqual((await call({ major: CS, phone: '+20 101 234 5678' })).data, { missing: [] });
  }
  const rows = [], { call } = await serve(t, { rows, staff: { email, role: 'head' } });
  assert.deepEqual((await call()).data, { missing: ['name', 'major', 'phone'] });
  assert.equal((await call({ name: 'new head', major: CS, phone: '01012345678' })).status, 200);
  assert.deepEqual([rows[0].email, rows[0].name, rows[0].phone], [email, 'New Head', '01012345678']);
});

test('the photo is one more missing thing: asked once, again only from the reminder; reviewers are asked for nothing else', async t => {
  const ask = async (options, search) => (await (await serve(t, { rows: [record()], student: email, ...options })).call(null, undefined, search)).data.missing;
  assert.deepEqual(await ask({ photo: null }), ['major', 'photo']);
  assert.deepEqual(await ask({ photo: null, rows: [record({ major: CS })] }), ['photo']);
  assert.deepEqual(await ask({ photo: { url: '', promptDismissed: true } }), ['major']);
  assert.deepEqual(await ask({ photo: { url: '', promptDismissed: true } }, '?photo=1'), ['major', 'photo']);
  assert.deepEqual(await ask({}, '?photo=1'), ['major']);
  const { call, writes } = await serve(t, { rows: [record()], staff: { email, role: 'dean' }, photo: null });
  assert.deepEqual((await call()).data.missing, ['photo']);
  assert.deepEqual((await call({ major: CS })).data, { missing: [] });
  assert.deepEqual(writes, []);
});

test('an acting administrator, visitors and other sites are not served', async t => {
  assert.equal((await (await serve(t, { rows: [record()], staff: { email, role: 'president', adminActing: true } })).call()).status, 204);
  assert.equal((await (await serve(t, { rows: [record()], student: email })).call(null, 'other=1')).status, 204);
  assert.equal((await (await serve(t, { rows: [record()], student: email, origin: false })).call({ major: CS })).status, 403);
});
