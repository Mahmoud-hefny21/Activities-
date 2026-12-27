// One attendance list for an event run by several clubs: who may scan it, whose name goes in the sheet, what stays with the owner.
const test = require('node:test');
const assert = require('node:assert/strict');
const { attendanceStore } = require('./helpers/attendance-store.cjs');
const { createReverseAttendance } = require('../services/attendance/qr-attendance');
const { localInstant } = require('../services/attendance/event-attendance-context');
const { isItCommittee } = require('../services/clubs/committee-match');
const { sharedEvents, mayShow } = require('../services/content/collaboration');

const DATE = '2099-10-19',
  ref = { source: 'club', clubId: 1, eventIndex: 0, eventRequestId: 99 };
const leader = (role, clubId, extra = {}) => ({ email: `${role}${clubId}@x.test`, role, clubId, ...extra });
function setup() {
  const event = {
    title: 'Expo',
    date: DATE,
    time: '12:00',
    attendanceEnabled: true,
    registrationEnabled: false,
    attendanceAudience: 'members',
    attendanceSettings: { endTime: '14:00' }
  };
  const store = attendanceStore({
    StudentAccount: ['a', 'b', 'd'].map((name, i) => ({
      _id: String(i + 1).repeat(24),
      name,
      email: `${name}@x.test`,
      universityId: `2024/0000${i + 1}`
    })),
    Club: [
      {
        id: 1,
        name: 'Main',
        archivedAt: null,
        memberRoster: [{ email: 'a@x.test' }],
        events: [
          { ...event, requestId: 99, collaboratorIds: [2] },
          { ...event, requestId: 100 }
        ]
      },
      { id: 2, name: 'Partner', archivedAt: null, memberRoster: [{ email: 'b@x.test' }], events: [] },
      { id: 3, name: 'Other', archivedAt: null, memberRoster: [{ email: 'd@x.test' }], events: [] }
    ]
  });
  const service = createReverseAttendance({
    ...store.models,
    database: store.database,
    secret: 'collab-test-secret-with-more-than-32-chars',
    clock: () => localInstant(DATE, '12:10'),
    deviceHash: req => req.device,
    isItHead: account => isItCommittee(account.committee)
  });
  const student = name => store.rows.StudentAccount.find(item => item.name === name);
  const qr = name => service.issue(ref, student(name), { device: name }, {});
  return { store, service, qr, scan: async (actor, name) => service.scan(ref, actor, { token: (await qr(name)).token }, {}, {}) };
}
const refused = code => error => error.code === code;

test('both clubs check people in to one list, and each check-in names the club that took it', async () => {
  const { store, scan } = setup();
  assert.equal((await scan(leader('president', 1), 'a')).result, 'recorded');
  assert.equal(
    (await scan(leader('head', 2, { committee: 'Innovation & Technology' }), 'b')).result,
    'recorded',
    'a member of the partner club, in a members-only event'
  );
  assert.equal((await scan(leader('vice_president', 2), 'a').catch(error => error)).result, 'checkout_qr', 'already in, whoever scanned');
  assert.deepEqual(
    store.rows.AttendanceRecord.map(row => [row.clubId, row.email, row.reverseAttendance.scannedByClub]),
    [
      [1, 'a@x.test', 'Main'],
      [1, 'b@x.test', 'Partner']
    ]
  );
});

test('a club outside the event, another committee and a member of neither club are refused', async () => {
  const { qr, scan } = setup();
  await assert.rejects(scan(leader('president', 3), 'a'), refused('UNAUTHORIZED_SUPERVISOR'));
  await assert.rejects(scan(leader('head', 2, { committee: 'PR' }), 'a'), refused('UNAUTHORIZED_SUPERVISOR'));
  await assert.rejects(qr('d'), refused('NOT_ELIGIBLE'));
});

test('the partner cannot change capacity or times, and sees only the shared event', async () => {
  const { store, service } = setup(),
    partner = leader('president', 2);
  await assert.rejects(service.configure(ref, partner, { capacity: 1, endTime: '15:00' }), refused('CAPACITY_FORBIDDEN'));
  const events = store.rows.Club[0].events.map((event, eventIndex) => ({
    source: 'club',
    clubId: 1,
    eventIndex,
    eventRequestId: event.requestId,
    collaboratorIds: event.collaboratorIds
  }));
  assert.deepEqual(
    (await service.listManagedEvents(events, partner, {}, {})).map(item => [item.eventRequestId, item.canManageCapacity]),
    [[99, false]]
  );
  const shared = await sharedEvents(store.models.Club, [2]);
  assert.deepEqual(
    [...shared].map(([id, ids]) => [id, [...ids]]),
    [[1, [99]]]
  );
  assert.equal(mayShow(shared, 1, 'event', 100), false);
  assert.equal(mayShow(shared, 1, 'booth', 99), false);
  assert.equal(mayShow(shared, 2, 'booth', 5), true);
  assert.equal((await sharedEvents(store.models.Club, [1])).size, 0, 'the owner has it as its own event');
});

test('the owner ending attendance closes it for every club; leaving the collaboration stops the club and the members it sent', async () => {
  const { store, service, qr, scan } = setup(),
    sent = { email: 'sent@x.test' };
  store.rows.AttendanceAssignment.push({
    clubId: 1,
    itemType: 'event',
    eventRequestId: 99,
    memberEmail: sent.email,
    status: 'accepted',
    memberClub: { clubId: 2, clubName: 'Partner' }
  });
  assert.equal((await scan(sent, 'b')).result, 'recorded');
  assert.equal(store.rows.AttendanceRecord[0].reverseAttendance.scannedByClub, 'Partner');
  const { token } = await qr('a');
  store.rows.AttendanceActivityClosure.push({ clubId: 1, itemType: 'event', eventRequestId: 99, endedAt: new Date() });
  await assert.rejects(service.scan(ref, leader('president', 2), { token }, {}, {}), refused('ATTENDANCE_CLOSED'));
  store.rows.AttendanceActivityClosure.length = 0;
  delete store.rows.Club[0].events[0].collaboratorIds;
  await assert.rejects(service.scan(ref, sent, { token }, {}, {}), refused('UNAUTHORIZED_SUPERVISOR'));
  await assert.rejects(service.scan(ref, leader('president', 2), { token }, {}, {}), refused('UNAUTHORIZED_SUPERVISOR'));
});
