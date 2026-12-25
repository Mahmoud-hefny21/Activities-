const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { topOfHomePage } = require('../services/clubs/home-order');

test('a club that opens gets a place before every other club, and never 0', async () => {
  const top = sortOrder => topOfHomePage({ findOne: () => ({ sort() { return this; }, select() { return this; }, lean: async () => sortOrder === undefined ? null : { sortOrder } }) });
  assert.deepEqual([await top(1), await top(0), await top(-1), await top(-7), await top(undefined)], [-1, -1, -2, -8, -1]);
});

test('every way to open a club puts it first', () => {
  const server = fs.readFileSync(require.resolve('../server.js'), 'utf8');
  assert.equal(server.split('await topOfHomePage(Club)').length - 1, 3, 'its president, the administrator, and a new club');
});
