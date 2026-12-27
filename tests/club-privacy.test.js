// What a club sees of another club's events: only the ones both run together, with the people registered for them.
const test = require('node:test');
const { serverSource } = require('./helpers/server-source');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const collaboration = require('../services/content/collaboration');

const source = serverSource();
const start = source.indexOf("app.get('/api/club/event-registrations'");
const route = source.slice(start, source.indexOf('\n});', start) + 4);
const query = value => ({
  select() {
    return this;
  },
  sort() {
    return this;
  },
  lean: async () => structuredClone(value)
});
const event = (requestId, title, more) => ({ requestId, title, date: '2099-01-01', time: '12:00', location: 'Hall', ...more });
const clubs = [
  { id: 1, name: 'Owner', events: [event(10, 'Expo', { collaboratorIds: [2] }), event(11, 'Private')] },
  { id: 2, name: 'Partner', events: [event(20, 'Own')] },
  { id: 3, name: 'Other', events: [event(30, 'Elsewhere')] }
];
const registrations = [
  [1, 0, 10, 'Expo'],
  [1, 1, 11, 'Private'],
  [2, 0, 20, 'Own'],
  [3, 0, 30, 'Elsewhere']
].map(([clubId, eventIndex, eventRequestId, eventTitle]) => ({
  clubId,
  eventIndex,
  eventRequestId,
  eventTitle,
  name: `Student of ${eventTitle}`,
  email: 's@x.test'
}));

async function read(account) {
  let handler,
    status = 200,
    body;
  const res = {
    status(code) {
      status = code;
      return this;
    },
    json(value) {
      body = value;
    },
    setHeader() {}
  };
  vm.runInNewContext(route, {
    app: {
      get: (path, guard, callback) => {
        handler = callback;
      }
    },
    requireClubAuth: null,
    console,
    require: name => require(name.replace('./services', '../services')),
    collaboration,
    requireLiveDatabase: () => true,
    cleanText: value => String(value || ''),
    canManageAttendance: () => true,
    isClubOwner: item => ['president', 'vice_president'].includes(item.role),
    headPermissions: { headCan: () => false },
    Club: { find: filter => query(clubs.filter(club => !filter.id || filter.id.$in.includes(club.id))) },
    EventRegistration: { find: filter => query(registrations.filter(item => filter.clubId.$in.includes(item.clubId))) }
  });
  await handler({ clubAccount: account }, res);
  return {
    status,
    events: body.map?.(item => [item.clubId, item.title, item.clubName, item.registrations.map(person => person.name)].flat())
  };
}

test('registrations: a club reads its own events and the shared one, never another event of the owner', async () => {
  assert.deepEqual((await read({ role: 'president', clubId: 2 })).events, [
    [2, 'Own', undefined, 'Student of Own'],
    [1, 'Expo', 'Owner', 'Student of Expo']
  ]);
  assert.deepEqual((await read({ role: 'vice_president', clubId: 1 })).events, [
    [1, 'Expo', undefined, 'Student of Expo'],
    [1, 'Private', undefined, 'Student of Private']
  ]);
  assert.deepEqual((await read({ role: 'president', clubId: 3 })).events, [[3, 'Elsewhere', undefined, 'Student of Elsewhere']]);
  assert.equal((await read({ role: 'head', clubId: 2 })).status, 403);
});
