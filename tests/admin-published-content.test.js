const test = require('node:test');
const assert = require('node:assert/strict');
const { registerAdminPublishedContent } = require('../services/admin/admin-published-content');

function setup({ events, record = null, origin = true }) {
  const routes = {};
  const app = {
    put: (path, fn) => {
      routes.put = fn;
    },
    delete: (path, fn) => {
      routes.delete = fn;
    }
  };
  const club = {
    id: 7,
    events,
    saved: 0,
    async save() {
      this.saved++;
    }
  };
  const history = [];
  if (record)
    record.save = async () => {
      record.saved = true;
    };
  registerAdminPublishedContent(app, {
    Club: { findOne: async query => (query.id === 7 ? club : null) },
    ContentRequest: { findOne: async query => (record && query.id === record.id ? record : null) },
    sameOrigin: () => origin,
    ready: () => true,
    adminEmail: () => 'admin@miu',
    removePublishedItem: (target, rec) => {
      target.events = target.events.filter(item => Number(item.requestId) !== rec.id);
    },
    appendWorkflowEvent: (rec, role, action) => history.push([role, action]),
    contentNotice: (who, action) => `${who} ${action}`
  });
  const call = async (method, index, body, query = {}) => {
    const res = {
      statusCode: 200,
      headers: {},
      setHeader() {},
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(value) {
        this.body = value;
        return this;
      },
      end() {
        return this;
      }
    };
    await routes[method]({ params: { clubId: '7', kind: 'events', index: String(index) }, body, query }, res);
    return res;
  };
  return { club, history, call };
}

test('delete removes the exact item and keeps the linked request as deleted', async () => {
  const record = { id: 55, status: 'published', type: 'event' };
  const { club, history, call } = setup({
    events: [{ title: 'Keep' }, { title: '[UI Test] Walk', requestId: 55 }, { title: 'Also keep' }],
    record
  });
  const res = await call('delete', 1, { expectedTitle: '[UI Test] Walk' });
  assert.equal(res.statusCode, 204);
  assert.deepEqual(
    club.events.map(item => item.title),
    ['Keep', 'Also keep']
  );
  assert.equal(record.status, 'deleted');
  assert.equal(record.saved, true);
  assert.deepEqual(history, [['admin', 'deleted']]);
});

test('a title that no longer matches the index changes nothing', async () => {
  const { club, call } = setup({ events: [{ title: 'A' }, { title: 'B' }] });
  const res = await call('delete', 1, { expectedTitle: 'A' });
  assert.equal(res.statusCode, 409);
  assert.equal(club.events.length, 2);
  assert.equal(club.saved, 0);
});

test('edit changes only fields the item has, validates them, and updates the request', async () => {
  const record = { id: 9, status: 'published', title: 'Old' };
  const { club, call } = setup({ events: [{ title: 'Old', date: '2026-12-10', requestId: 9 }], record });
  const res = await call('put', 0, { expectedTitle: 'Old', title: ' New ', date: '2026-12-11', sponsorName: 'ignored' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(club.events[0], { title: 'New', date: '2026-12-11', requestId: 9 });
  assert.equal(record.title, 'New');
  assert.equal((await call('put', 0, { expectedTitle: 'New', date: 'tomorrow' })).statusCode, 400);
});

test('cross-origin writes are refused', async () => {
  const { club, call } = Object.assign(setup({ events: [{ title: 'A' }], origin: false }));
  assert.equal((await call('delete', 0, { expectedTitle: 'A' })).statusCode, 403);
  assert.equal(club.events.length, 1);
});

test('delete also accepts expectedTitle in the query string when DELETE body is empty', async () => {
  const { club, call } = setup({ events: [{ title: 'AI & Cloud Hackathon 2026' }] });
  const res = await call('delete', 0, undefined, { expectedTitle: 'AI & Cloud Hackathon 2026' });
  assert.equal(res.statusCode, 204);
  assert.equal(club.events.length, 0);
  assert.equal(club.saved, 1);
});
