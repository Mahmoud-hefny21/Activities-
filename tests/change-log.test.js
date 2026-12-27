// The activity log keeps what really changed: field, before and after, and never a private value.
const test = require('node:test');
const assert = require('node:assert/strict');
const changeLog = require('../database/change-log');
const clubs = new Map([
  [3, 'Rawi'],
  [4, 'Tuners']
]);
const edits = async (...writes) => {
  const notes = changeLog.start();
  await changeLog.run(notes, async () => {
    for (const write of writes) {
      await null;
      changeLog.note(...write);
    }
  });
  return changeLog.describe(notes, clubs);
};

test('only the changed fields are kept, inside lists too', async () => {
  const club = {
    _id: 'a',
    id: 3,
    name: 'Rawi',
    seats: 10,
    status: 'opening-soon',
    image: 'x',
    memberRoster: [
      { id: 'm1', name: 'Hana', position: 'Member', phone: '0100' },
      { id: 'm2', name: 'Adam' }
    ],
    members: 2
  };
  const [edit] = await edits([
    'Club',
    club,
    {
      ...club,
      seats: 25,
      status: 'open',
      image: 'y',
      memberRoster: [{ id: 'm1', name: 'Hana', position: 'Head', phone: '0111' }],
      members: 1
    }
  ]);
  assert.deepEqual(edit, {
    kind: 'Club',
    name: 'Rawi',
    club: undefined,
    how: 'edited',
    more: undefined,
    fields: [
      { field: 'Seats', from: '10', to: '25' },
      { field: 'Status', from: 'Opening soon', to: 'Open' },
      { field: 'Image', from: 'x', to: 'y' },
      { field: 'Member roster', from: 'Adam', to: '' },
      { field: 'Member roster › Hana › Position', from: 'Member', to: 'Head' },
      { field: 'Member roster › Hana › Phone', from: '0100', to: '0111' }
    ].map(change => ({ ...change }))
  });
});
test('roles read as words, and a password is named without its value', async () => {
  const account = {
    _id: 'b',
    email: 'x@miuegypt.edu.eg',
    role: 'head',
    passwordHash: 'old-hash',
    salt: 's',
    roleAssignments: [{ role: 'head', clubId: 3, committee: 'PR' }]
  };
  const [edit] = await edits([
    'ClubAccount',
    account,
    { ...account, passwordHash: 'new-hash', roleAssignments: [{ role: 'president', clubId: 4 }] }
  ]);
  assert.deepEqual(edit.fields, [{ field: 'Roles', from: 'Head (PR, Rawi)', to: 'President (Tuners)' }, { field: 'Password' }]);
  assert.doesNotMatch(JSON.stringify(edit), /hash/);
});
test('an anonymous answer and a picture saved as data have no value', async () => {
  const [answer] = await edits(['EventEvaluation', null, { _id: 'h', comment: 'Too loud', rating: 2 }]),
    [photo] = await edits(['AccountPhoto', null, { _id: 'i', photo: 'data:image/png;base64,AAAA' }]);
  assert.deepEqual([answer.fields, photo.fields], [[{ field: 'Comment' }, { field: 'Rating' }], [{ field: 'Photo' }]]);
});
test('two writes of one record are one edit, a save without a change and visits are none', async () => {
  const saved = { _id: 'c', id: 1, clubId: 3, title: 'Trip', status: 'pending' };
  const result = await edits(
    ['ContentRequest', saved, { ...saved, status: 'approved' }],
    ['ContentRequest', { ...saved, status: 'approved' }, { ...saved, status: 'published' }],
    ['Club', { _id: 'd', name: 'Tuners' }, { _id: 'd', name: 'Tuners', updatedAt: new Date() }],
    ['SiteVisitor', null, { _id: 'e' }],
    ['ContentRequest', { ...saved, _id: 'f', title: 'Old' }, null]
  );
  assert.deepEqual(
    result.map(edit => [edit.name, edit.club, edit.how]),
    [
      ['Trip', 'Rawi', 'edited'],
      ['Old', 'Rawi', 'removed']
    ]
  );
  assert.deepEqual(result[0].fields, [{ field: 'Status', from: 'Pending', to: 'Published' }]);
  changeLog.note('Club', null, saved); // outside a request
});
test('a long change says how much is missing and stays valid', async () => {
  const [edit] = await edits([
    'UniversityContent',
    null,
    Object.fromEntries([['_id', 'g'], ['title', 'Fair'], ...Array.from({ length: 80 }, (_, i) => [`field${i}`, 'x'.repeat(900)])])
  ]);
  assert.ok(JSON.stringify(edit).length < 9000 && edit.fields.length + edit.more === 81);
});
