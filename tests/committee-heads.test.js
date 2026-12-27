const test = require('node:test');
const { serverSource, serverPart } = require('./helpers/server-source');
const assert = require('node:assert/strict');
const heads = require('../services/clubs/committee-heads');

// In-memory ClubAccount stand-in. find() returns every account; the service
// itself filters role assignments by club, so the fake stays simple.
function fakeModel(initial = []) {
  const accounts = initial.map(account => ({ _id: account.email, sessionVersion: 0, ...account }));
  const query = value => ({
    select() {
      return this;
    },
    read() {
      return this;
    },
    session() {
      return this;
    },
    lean: async () => value && structuredClone(value)
  });
  const byEmail = email => accounts.find(account => account.email === email) || null;
  return {
    accounts,
    byEmail,
    find: () => query(accounts),
    findOne: filter => query(byEmail(filter.email)),
    async create([doc]) {
      accounts.push({ _id: doc.email, ...doc });
      return [{ toObject: () => structuredClone(doc) }];
    },
    findOneAndUpdate(filter, update) {
      const account = accounts.find(
        item => item._id === filter._id && (item.sessionVersion ?? 0) === (filter.sessionVersion ?? item.sessionVersion ?? 0)
      );
      if (account) {
        Object.assign(account, update.$set);
        if (update.$inc) account.sessionVersion += 1;
      }
      return query(account || null);
    },
    async deleteOne(filter) {
      const index = accounts.findIndex(item => item._id === filter._id);
      if (index < 0) return { deletedCount: 0 };
      accounts.splice(index, 1);
      return { deletedCount: 1 };
    }
  };
}
const base = { session: null, blockedEmail: email => email === 'admin@miuegypt.edu.eg' };
const head = 'head@miuegypt.edu.eg';

test('one MIU Google account can head committees in several clubs without a password', async () => {
  const ClubAccount = fakeModel();
  await heads.addHead({ ...base, ClubAccount, email: head, clubId: 1, committee: 'IT' });
  await heads.addHead({ ...base, ClubAccount, email: head, clubId: 2, committee: 'Media' });
  assert.deepEqual(await heads.listHeads(ClubAccount, 1), [{ clubId: 1, email: head, committee: 'IT' }]);
  assert.deepEqual(await heads.listHeads(ClubAccount, 2), [{ clubId: 2, email: head, committee: 'Media' }]);
  assert.equal(ClubAccount.accounts.length, 1);
  assert.match(ClubAccount.byEmail(head).passwordHash, /^[a-f0-9]{128}$/);
});

test('an existing president can also become a head in another club, keeping the president role', async () => {
  const ClubAccount = fakeModel([{ email: head, role: 'president', clubId: 5, committee: '' }]);
  await heads.addHead({ ...base, ClubAccount, email: head, clubId: 2, committee: 'IT' });
  assert.deepEqual(
    ClubAccount.byEmail(head).roleAssignments.map(item => [item.role, item.clubId]),
    [
      ['president', 5],
      ['head', 2]
    ]
  );
});

test('one person heads one committee per club; the president and vice presidents can head one too', async () => {
  const ClubAccount = fakeModel();
  await heads.addHead({ ...base, ClubAccount, email: head, clubId: 1, committee: 'IT' });
  await assert.rejects(heads.addHead({ ...base, ClubAccount, email: head, clubId: 1, committee: 'PR' }), { status: 409 });
  for (const role of ['president', 'vice_president']) {
    ClubAccount.accounts.push({ _id: role, email: role + '@miuegypt.edu.eg', role, clubId: 1, sessionVersion: 0 });
    await heads.addHead({ ...base, ClubAccount, email: role + '@miuegypt.edu.eg', clubId: 1, committee: 'PR' });
    assert.deepEqual(
      ClubAccount.byEmail(role + '@miuegypt.edu.eg').roleAssignments.map(item => [item.role, item.committee]),
      [
        [role, ''],
        ['head', 'PR']
      ]
    );
  }
  await assert.rejects(heads.addHead({ ...base, ClubAccount, email: 'admin@miuegypt.edu.eg', clubId: 1, committee: 'HR' }), {
    status: 400
  });
});

test('removing one club keeps the other head roles; removing the last role deletes the account', async () => {
  const ClubAccount = fakeModel();
  await heads.addHead({ ...base, ClubAccount, email: head, clubId: 1, committee: 'IT' });
  await heads.addHead({ ...base, ClubAccount, email: head, clubId: 2, committee: 'Media' });
  await heads.removeHead({ ...base, ClubAccount, email: head, clubId: 1 });
  assert.deepEqual(await heads.listHeads(ClubAccount), [{ clubId: 2, email: head, committee: 'Media' }]);
  assert.equal(ClubAccount.byEmail(head).sessionVersion, 0, 'the person stays signed in to their other roles');
  await heads.removeHead({ ...base, ClubAccount, email: head, clubId: 2 });
  assert.equal(ClubAccount.byEmail(head), null);
  await assert.rejects(heads.removeHead({ ...base, ClubAccount, email: head, clubId: 2 }), { status: 404 });
});

test('editing renames the committee in place, or moves the club role to a new email', async () => {
  const ClubAccount = fakeModel();
  await heads.addHead({ ...base, ClubAccount, email: head, clubId: 1, committee: 'IT' });
  await heads.addHead({ ...base, ClubAccount, email: head, clubId: 2, committee: 'Media' });
  await heads.updateHead({ ...base, ClubAccount, oldEmail: head, email: head, clubId: 1, committee: 'Tech' });
  assert.deepEqual(await heads.listHeads(ClubAccount, 1), [{ clubId: 1, email: head, committee: 'Tech' }]);
  await heads.updateHead({ ...base, ClubAccount, oldEmail: head, email: 'new@miuegypt.edu.eg', clubId: 1, committee: 'Tech' });
  assert.deepEqual(await heads.listHeads(ClubAccount, 1), [{ clubId: 1, email: 'new@miuegypt.edu.eg', committee: 'Tech' }]);
  assert.deepEqual(await heads.listHeads(ClubAccount, 2), [{ clubId: 2, email: head, committee: 'Media' }]);
});

test('an authorized co-head shares the same committee scope without replacing the existing head', async () => {
  const ClubAccount = fakeModel();
  const other = 'cohead@miuegypt.edu.eg';
  await heads.addHead({ ...base, ClubAccount, email: head, clubId: 1, committee: 'IT' });
  await heads.addHead({ ...base, ClubAccount, email: other, clubId: 1, committee: 'IT' });
  assert.deepEqual(await heads.listHeads(ClubAccount, 1), [
    { clubId: 1, email: head, committee: 'IT' },
    { clubId: 1, email: other, committee: 'IT' }
  ]);
  await heads.updateHead({ ...base, ClubAccount, oldEmail: other, email: 'new@miuegypt.edu.eg', clubId: 1, committee: 'IT' });
  assert.deepEqual(await heads.listHeads(ClubAccount, 1), [
    { clubId: 1, email: head, committee: 'IT' },
    { clubId: 1, email: 'new@miuegypt.edu.eg', committee: 'IT' }
  ]);
});

test('the president gives vice and co-vice presidents the vice_president role, and takes it back', async () => {
  const ClubAccount = fakeModel([{ email: head, role: 'head', clubId: 1, committee: 'IT' }]);
  const vice = 'vice@miuegypt.edu.eg';
  await heads.addLeader({ ...base, role: 'vice_president', ClubAccount, email: vice, clubId: 1 });
  await heads.addLeader({ ...base, role: 'vice_president', ClubAccount, email: head, clubId: 1 });
  assert.deepEqual((await heads.listLeaders(ClubAccount, 1, 'vice_president')).map(item => item.email).sort(), [head, vice]);
  // A promoted head gives up the committee.
  assert.equal(ClubAccount.byEmail(head).role, 'vice_president');
  assert.deepEqual(
    ClubAccount.byEmail(head).roleAssignments.map(item => item.role),
    ['vice_president']
  );
  assert.deepEqual(await heads.listHeads(ClubAccount, 1), []);
  await assert.rejects(heads.removeLeader({ ...base, role: 'vice_president', ClubAccount, email: vice, clubId: 2 }), { status: 404 });
  await heads.removeLeader({ ...base, role: 'vice_president', ClubAccount, email: head, clubId: 1 });
  assert.equal(ClubAccount.byEmail(head), null);
  await heads.removeLeader({ ...base, role: 'vice_president', ClubAccount, email: vice, clubId: 1 });
  assert.equal(ClubAccount.byEmail(vice), null);
});

test('a vice president must be free: not the president, advisor, admin, or already a vice president', async () => {
  const ClubAccount = fakeModel([
    { email: 'president@miuegypt.edu.eg', role: 'president', clubId: 1 },
    { email: 'advisor@miuegypt.edu.eg', role: 'supervisor', clubId: 1, assignedClubIds: [1] },
    { email: 'other-vice@miuegypt.edu.eg', role: 'vice_president', clubId: 2 }
  ]);
  for (const [email, status] of [
    ['president', 409],
    ['advisor', 409],
    ['other-vice', 409],
    ['admin', 400]
  ]) {
    await assert.rejects(
      heads.addLeader({ ...base, role: 'vice_president', ClubAccount, email: email + '@miuegypt.edu.eg', clubId: 1 }),
      { status },
      email
    );
  }
});

test('only the president reaches the vice president routes', () => {
  const server = serverSource();
  const routes = server.match(/^app\.\w+\('\/api\/club\/vice-presidents.*$/gm);
  assert.equal(routes?.length, 3);
  for (const route of routes) assert.match(route, /requireClubAuth, requirePresidentOnly,/);
  const guard = serverPart(
    'function requirePresidentOnly(',
    'const vicePresidentOnlyByPresident =',
    'const leadersOnlyByOwner =',
    'const isClubLeader =',
    'const clubRolesOf =',
    'async function applyBadgeAccess(',
    'async function saveHeadBadge(',
    'async function syncBadgesWithRoles(',
    'async function revokeLeader(',
    'async function saveLeader('
  );
  const run = role => {
    let result = 'next';
    new Function(guard + 'return requirePresidentOnly;')()(
      { clubAccount: { role } },
      {
        status: code => ({
          json: () => {
            result = code;
          }
        })
      },
      () => {}
    );
    return result;
  };
  assert.equal(run('president'), 'next');
  for (const role of ['vice_president', 'head', undefined]) assert.equal(run(role), 403);
});

test('head titles are read as their committee, and board positions are refused as committees', () => {
  const { sameCommittee, withoutHeadTitle } = require('../services/clubs/committee-match');
  assert.deepEqual(['Head of HR', 'Co-Head of HR', 'HR Head', 'HR'].map(withoutHeadTitle), ['HR', 'HR', 'HR', 'HR']);
  assert.equal(sameCommittee('HR', 'Head of HR'), true);
  assert.equal(sameCommittee('PR', 'Head of HR'), false);
});

test('a person whose last staff role was removed continues as a student only with the session that role had', async () => {
  const vm = require('node:vm');
  const source = serverSource();
  const start = source.indexOf('async function formerStaffStudent');
  const query = value => ({
    sort() {
      return this;
    },
    lean: async () => value
  });
  const cookies = [];
  let studentVersion = 1;
  const context = {
    dbReady: true,
    STAFF_ACCOUNT_CLOSED: 'staff_account_closed',
    secureCookieSuffix: () => '',
    AuditLog: { findOne: ({ actorEmail }) => query(actorEmail === head ? { details: '{"version":3,"student":1}' } : null) },
    StudentAccount: { findOne: ({ email }) => query({ email, sessionVersion: studentVersion }) },
    setStudentSessionCookie: (req, res, student) => cookies.push(student.email)
  };
  vm.createContext(context);
  vm.runInContext(source.slice(start, source.indexOf('async function getGoogleStudentAccountFromRequest', start)), context);
  const res = { headersSent: false, append: (name, value) => cookies.push(value.split(';')[0]) };
  const open = closedStaffSession => context.formerStaffStudent({ closedStaffSession }, res);
  assert.equal(await open(undefined), null);
  assert.equal(await open({ email: head, version: 2 }), null, 'a session ended earlier is not revived');
  assert.equal(await open({ email: 'never.staff@miuegypt.edu.eg', version: 3 }), null);
  assert.deepEqual(cookies, []);
  assert.equal((await open({ email: head, version: 3 })).email, head);
  assert.deepEqual(cookies, [head, 'miu_club=']);
  studentVersion = 2;
  assert.equal(await open({ email: head, version: 3 }), null, 'logging out ends every copy of the old staff session');
});

test('a promoted vice president keeps the account with one leading role, and a president of another club is refused', async () => {
  const vice = 'vice@miuegypt.edu.eg',
    other = 'other@miuegypt.edu.eg';
  const ClubAccount = fakeModel([
    { email: vice, role: 'vice_president', clubId: 1 },
    { email: other, role: 'president', clubId: 2 },
    { email: 'advisor@miuegypt.edu.eg', role: 'supervisor', clubId: 1, assignedClubIds: [1] }
  ]);
  await heads.addLeader({ ...base, role: 'president', ClubAccount, email: vice, clubId: 1 });
  assert.deepEqual(
    ClubAccount.byEmail(vice).roleAssignments.map(item => item.role),
    ['president']
  );
  for (const email of [vice, other, 'advisor@miuegypt.edu.eg'])
    await assert.rejects(heads.addLeader({ ...base, role: 'president', ClubAccount, email, clubId: 1 }), { status: 409 }, email);
  await heads.removeLeader({ ...base, role: 'president', ClubAccount, email: vice, clubId: 1 });
  assert.equal(ClubAccount.byEmail(vice), null);
});
