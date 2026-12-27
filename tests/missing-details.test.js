// "Complete your profile": who is asked, for what, and that only empty fields are ever written.
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { registerMissingDetails } = require('../services/accounts/missing-details');

const email = 'student2406700@miuegypt.edu.eg',
  CS = 'Faculty of Computer Science';
async function serve(t, { rows, staff = null, student = null, origin = true, photo = { url: 'me.jpg' }, clubs = [] }) {
  const query = value => ({
    select() {
      return this;
    },
    sort() {
      return this;
    },
    lean: async () => value
  });
  const writes = [],
    synced = [],
    app = express(),
    advised = filter => clubs.filter(club => filter.id?.$in.includes(club.id));
  app.use(express.json());
  registerMissingDetails(app, {
    Club: {
      find: filter => query(advised(filter)),
      findOne: ({ id }) => ({
        select() {
          return this;
        },
        session: async () =>
          Object.assign(
            clubs.find(club => club.id === id),
            { save: async () => writes.push(id) }
          )
      })
    },
    persistence: { startSession: async () => ({ withTransaction: work => work(), endSession: async () => {} }) },
    Application: { findOne: () => query(null) },
    AccountPhoto: {
      findOne: () => query(photo),
      findOneAndUpdate: (filter, update) => {
        photo = { ...photo, ...update.$set };
        return query(photo);
      }
    },
    StudentAccount: {
      findOne: filter => query(rows.find(row => row.email === filter.email) || null),
      updateOne: async () => ({ matchedCount: 1 }),
      findOneAndUpdate(filter, update, options) {
        let row = rows.find(item => item.email === filter.email);
        if (!row && options.upsert) rows.push((row = { _id: 'new', ...update.$setOnInsert }));
        writes.push(update.$set);
        Object.assign(row, update.$set);
        return query({ ...row });
      }
    },
    getStaff: async () => staff,
    getStudent: async () => {
      const row = rows.find(item => item.email === student);
      return row ? { ...row } : null;
    },
    ready: () => true,
    sameOrigin: () => origin,
    afterSave: async (before, saved) => {
      synced.push([before.major || '', saved.major]);
    }
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const call = async (body, cookie = 'miu_student=x', search = '', path = 'missing') => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/my-details/${path}${search}`, {
      method: path === 'later' ? 'POST' : body ? 'PUT' : 'GET',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: body && JSON.stringify(body)
    });
    return { status: response.status, data: response.status === 204 ? null : await response.json() };
  };
  // The week between two popups: moves the saved dates back.
  const wait = days => {
    photo.detailsLater = photo.detailsLater.map(date => new Date(date - days * 864e5));
  };
  return {
    call,
    writes,
    synced,
    wait,
    later: async () => (await call({}, undefined, '', 'later')).data,
    asked: async search => (await call(null, undefined, search)).data.missing
  };
}
const record = extra => ({ _id: 's', email, name: 'Student Name', universityId: '2024/06700', major: '', phone: '01012345678', ...extra });

test('a student is asked only for what is empty, and nothing else is written', async t => {
  const rows = [record()],
    { call, writes, synced } = await serve(t, { rows, student: email });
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
  const rows = [],
    { call } = await serve(t, { rows, staff: { email, role: 'head' } });
  assert.deepEqual((await call()).data, { missing: ['name', 'major', 'phone'] });
  assert.equal((await call({ name: 'new head', major: CS, phone: '01012345678' })).status, 200);
  assert.deepEqual([rows[0].email, rows[0].name, rows[0].phone], [email, 'New Head', '01012345678']);
});

test('the photo is one more missing thing: asked once, again only from the reminder; reviewers are asked for nothing else', async t => {
  const ask = async (options, search) =>
    (await (await serve(t, { rows: [record()], student: email, ...options })).call(null, undefined, search)).data.missing;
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

test('"Later" asks again after a week, and a second "Later" is the last time', async t => {
  const { asked, later, wait } = await serve(t, { rows: [record()], student: email, photo: null });
  assert.deepEqual(await asked(), ['major', 'photo']);
  assert.deepEqual(await later(), { last: false });
  assert.deepEqual(await asked(), []);
  assert.deepEqual(await later(), { last: false }, 'a second tab is still the same Later');
  wait(6);
  assert.deepEqual(await asked(), []);
  assert.deepEqual(await asked('?photo=1'), ['major', 'photo'], 'the reminder link still opens it');
  wait(1.1);
  assert.deepEqual(await asked(), ['major', 'photo']);
  assert.deepEqual(await later(), { last: true });
  wait(400);
  assert.deepEqual(await asked(), []);
});

test('a Faculty Advisor is asked for their own name and phone; another advisor is never overwritten', async t => {
  const other = { name: 'Dr. Other', email: 'other@miuegypt.edu.eg' },
    staff = { email, role: 'supervisor', assignedClubIds: [1, 2, 3] };
  const clubs = [
    { id: 1, officers: { president: { name: 'P' }, supervisor: { name: 'Dr. Mona Ali', email } } },
    { id: 2, officers: {} },
    { id: 3, officers: { supervisor: other } },
    { id: 4, officers: {} }
  ];
  const { call, writes, asked } = await serve(t, { rows: [], staff, clubs });
  assert.deepEqual(await asked(), ['phone']);
  assert.equal((await call({ phone: '1' })).status, 422);
  assert.deepEqual((await call({ phone: '01012345678', name: 'Someone Else' })).data, { missing: [] });
  assert.deepEqual(clubs[0].officers, { president: { name: 'P' }, supervisor: { name: 'Dr. Mona Ali', email, phone: '01012345678' } });
  assert.deepEqual(clubs[1].officers, { supervisor: { phone: '01012345678', email } });
  assert.deepEqual(
    clubs[2].officers,
    { supervisor: other, otherSupervisors: [{ phone: '01012345678', email }] },
    'a second advisor is saved beside the first'
  );
  assert.deepEqual([clubs[3].officers, writes], [{}, [1, 2, 3]]);
  const fresh = [{ id: 1, officers: {} }],
    second = await serve(t, { rows: [], staff, clubs: fresh });
  assert.deepEqual(await second.asked(), ['name', 'phone']);
  assert.deepEqual((await second.call({ name: 'dr. mona ali', phone: '01012345678' })).data, { missing: [] });
  assert.equal(fresh[0].officers.supervisor.name, 'Dr. Mona Ali');
  const both = await serve(t, { rows: [], staff, clubs: [clubs[2]] });
  assert.deepEqual(await both.asked(), ['name']);
  assert.deepEqual((await both.call({ name: 'Dr. Mona Ali' })).data, { missing: [] });
  assert.deepEqual(clubs[2].officers, { supervisor: other, otherSupervisors: [{ phone: '01012345678', email, name: 'Dr. Mona Ali' }] });
});

test('an acting administrator, visitors and other sites are not served', async t => {
  assert.equal((await (await serve(t, { rows: [record()], staff: { email, role: 'president', adminActing: true } })).call()).status, 204);
  assert.equal((await (await serve(t, { rows: [record()], student: email })).call(null, 'other=1')).status, 204);
  assert.equal((await (await serve(t, { rows: [record()], student: email, origin: false })).call({ major: CS })).status, 403);
});
