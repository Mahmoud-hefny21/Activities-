const test = require('node:test');
const assert = require('node:assert/strict');
const { wrongDetails, removePasswords, removeExpired } = require('../changed database script/remove-temporary-and-passwords.cjs');
const person = (email, phone, major = 'Pharmacy') => ({ email, phone, major });

test('swapped phones of two neighbours are put right only when all their other clubs agree', () => {
  const clubs = [
    { id: 10, memberRoster: [person('a@m.test', '1'), person('b@m.test', '2')] },
    { id: 9, memberRoster: [person('A@m.test', '2'), person('x@m.test', '7'), person('b@m.test', '1')] },
    { id: 6, memberRoster: [person('b@m.test', '1')] }
  ];
  assert.deepEqual(wrongDetails(clubs, []), [
    { club: 10, email: 'a@m.test', key: 'phone', from: '1', to: '2' },
    { club: 10, email: 'b@m.test', key: 'phone', from: '2', to: '1' }
  ]);
  assert.deepEqual(wrongDetails([...clubs, { id: 5, memberRoster: [person('b@m.test', '3')] }], []), []);
  assert.deepEqual(wrongDetails([clubs[0]], []), []);
  // two clubs that say the opposite: nobody can tell which one is wrong
  assert.deepEqual(wrongDetails([clubs[0], { id: 9, memberRoster: [person('a@m.test', '2'), person('b@m.test', '1')] }], []), []);
});

test('one club with another major follows the account and three other clubs, never fewer', () => {
  const club = (id, major) => ({ id, memberRoster: [person('a@m.test', '1', major)] }),
    account = [{ email: 'a@m.test', major: 'Pharmacy' }];
  const clubs = [club(1, 'Pharmacy'), club(2, 'Pharmacy'), club(3, 'Pharmacy'), club(4, 'Alsun')];
  assert.deepEqual(wrongDetails(clubs, account), [{ club: 4, email: 'a@m.test', key: 'major', from: 'Alsun', to: 'Pharmacy' }]);
  assert.deepEqual(wrongDetails(clubs.slice(1), account), []);
});

test('chosen passwords become unknown ones, and the administrator in .env is never deleted', async () => {
  const list = rows => ({ select: () => ({ session: () => ({ lean: async () => rows }) }) });
  const saved = [],
    deleted = [];
  const models = {
    ClubAccount: {
      find: filter => {
        assert.deepEqual(filter, { passwordChangedAt: { $ne: null } });
        return list([{ _id: 'staff' }]);
      },
      updateOne: async (filter, change) => saved.push([filter._id, change])
    },
    AdminAuthState: {
      find: () =>
        list([
          { _id: 'old', email: 'old@m.test' },
          { _id: 'now', email: 'Admin@m.test' }
        ]),
      deleteOne: async filter => deleted.push(filter._id)
    },
    session: {}
  };
  await removePasswords({ ...models, admin: 'admin@m.test' });
  assert.deepEqual(deleted, ['old']);
  assert.equal(saved[0][1].$set.passwordChangedAt, null);
  assert.match(saved[0][1].$set.passwordHash, /^[a-f\d]{128}$/);
  deleted.length = 0;
  await removePasswords({ ...models, admin: '' });
  assert.deepEqual(deleted, []);
});

test('only rows past their expiresAt are deleted', async () => {
  const sent = [];
  const request = () => ({
    query: async sql => {
      sent.push(sql);
      return { recordset: [{ n: 2 }] };
    }
  });
  const { fixed } = await removeExpired({ request, session: {} });
  assert.ok(sent.length >= 4 && sent.every(sql => /^DELETE FROM \[dbo\]\.\[\w+\] WHERE \[expiresAt\] <= SYSUTCDATETIME\(\);/.test(sql)));
  assert.equal(fixed.length, sent.length);
});
