const test = require('node:test');
const assert = require('node:assert/strict');
const { publishApprovedContent } = require('../services/workflow/workflow-content-publisher');

test('final approval updates an archived club request without making the club public', async () => {
  const club = {
    id: 8,
    archivedAt: new Date('2026-10-01T00:00:00Z'),
    events: [
      { requestId: 31, title: 'Old version', capacity: 40, attendanceSettings: { enabled: true } },
      { requestId: 99, title: 'Another event' }
    ],
    async save(options) {
      this.savedWith = options;
    }
  };
  let query, session;
  const Club = {
    findOne(filter) {
      query = filter;
      return {
        session(value) {
          session = value;
          return Promise.resolve(club);
        }
      };
    }
  };
  const record = { id: 31, clubId: 8, type: 'event', title: 'Approved event' };
  const transaction = {};

  await publishApprovedContent(record, transaction, {
    Club,
    contentClubField: { event: 'events' },
    buildPublishedItem: request => ({ requestId: request.id, title: request.title })
  });

  assert.deepEqual(query, { id: 8 }, 'archivedAt is deliberately not part of the lookup');
  assert.equal(session, transaction);
  assert.equal(club.events.length, 2);
  assert.deepEqual(
    club.events.find(item => item.requestId === 31),
    {
      requestId: 31,
      title: 'Approved event',
      capacity: 40,
      attendanceSettings: { enabled: true }
    }
  );
  assert.equal(club.events.find(item => item.requestId === 99).title, 'Another event');
  assert.equal(club.archivedAt.toISOString(), '2026-10-01T00:00:00.000Z');
  assert.deepEqual(club.savedWith, { session: transaction });
});

test('final approval gives a clear recovery error if the club record was deleted', async () => {
  const Club = {
    findOne() {
      return {
        session() {
          return Promise.resolve(null);
        }
      };
    }
  };
  await assert.rejects(
    publishApprovedContent(
      { id: 31, clubId: 8, type: 'event' },
      {},
      {
        Club,
        contentClubField: { event: 'events' },
        buildPublishedItem: () => ({})
      }
    ),
    error => error.status === 409 && /Restore or recreate it/.test(error.message)
  );
});

test('entry permits do not publish club content', async () => {
  let queried = false;
  const Club = {
    findOne() {
      queried = true;
      throw new Error('should not query');
    }
  };
  await publishApprovedContent(
    { id: 31, clubId: 8, type: 'entry_permit' },
    {},
    {
      Club,
      contentClubField: {},
      buildPublishedItem: () => ({})
    }
  );
  assert.equal(queried, false);
});

test('legacy final event approval saves the club and request in the same transaction', async () => {
  const { publishLegacyEvent } = require('../services/workflow/workflow-content-publisher');
  const writes = [];
  const session = {
    async withTransaction(run) {
      writes.push('begin');
      await run();
      writes.push('commit');
    },
    async endSession() {
      writes.push('end');
    }
  };
  const record = {
    id: 31,
    clubId: 8,
    type: 'event',
    title: 'Approved event',
    toObject() {
      return { id: this.id, clubId: this.clubId, type: this.type, title: this.title };
    },
    async save(options) {
      assert.equal(options.session, session);
      writes.push('request');
    }
  };
  const club = {
    events: [{ requestId: 31, capacity: 40 }],
    async save(options) {
      assert.equal(options.session, session);
      writes.push('club');
    }
  };
  let pending = true;
  const deps = {
    database: { startSession: async () => session },
    ContentRequest: {
      findOne(filter) {
        assert.deepEqual(filter, { id: 31, status: 'pending_dean' });
        return {
          session: value => {
            assert.equal(value, session);
            return { lean: async () => (pending ? { id: 31 } : null) };
          }
        };
      }
    },
    Club: { findOne: () => ({ session: async () => club }) },
    contentClubField: { event: 'events' },
    buildPublishedItem: item => ({ requestId: item.id, title: item.title })
  };
  assert.deepEqual(await publishLegacyEvent(record, 'pending_dean', deps), { public: true });
  assert.deepEqual(writes, ['begin', 'club', 'request', 'commit', 'end']);
  assert.equal(club.events.length, 1);
  assert.equal(club.events[0].capacity, 40);

  writes.length = 0;
  club.archivedAt = new Date('2026-12-01');
  assert.deepEqual(await publishLegacyEvent(record, 'pending_dean', deps), { public: false });
  assert.match(record.clubNotice, /when the club is restored/);

  writes.length = 0;
  deps.Club.findOne = () => ({ session: async () => null });
  await assert.rejects(publishLegacyEvent(record, 'pending_dean', deps), { status: 409 });
  assert.deepEqual(writes, ['begin', 'end']);

  writes.length = 0;
  pending = false;
  await assert.rejects(publishLegacyEvent(record, 'pending_dean', deps), /request changed/);
  assert.deepEqual(writes, ['begin', 'end']);
});
