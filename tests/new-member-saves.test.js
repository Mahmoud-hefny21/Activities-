const test = require('node:test');
const assert = require('node:assert/strict');
const { Club } = require('../database/app-models');
const { newMember } = require('../services/clubs/new-member');

// Adding a committee head or importing a club failed when the record still asked for a field nobody writes.
test('a person who gets a role in a club can be saved in its members list', async () => {
  const query = { select: () => query, session: () => query, lean: async () => [] };
  const member = await newMember({ Club: { find: () => query }, email: 'head@miuegypt.edu.eg', position: 'Head', committee: 'Media' });
  const club = new Club({ id: 1, name: 'Test', category: 'Test', memberRoster: [member] });
  const error = await Promise.resolve()
    .then(() => club.validate())
    .catch(problem => problem);
  assert.deepEqual(
    Object.keys(error?.errors || {}).filter(path => path.startsWith('memberRoster')),
    []
  );
});
