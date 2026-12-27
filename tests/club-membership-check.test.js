const test = require('node:test');
const { serverSource } = require('./helpers/server-source');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { clubMembershipReason, findClubMembership, MESSAGES } = require('../services/clubs/club-membership-check');

const query = value => ({
  select() {
    return this;
  },
  lean: async () => value
});
function models({ roster = [], accounts = [], applications = [] } = {}) {
  return {
    Graduate: require('./helpers/graduates.cjs').graduatesOf(),
    Club: { findOne: ({ id }) => query({ id, memberRoster: roster }) },
    ClubAccount: { find: ({ email }) => query(accounts.filter(account => email.$in.includes(account.email))) },
    Application: {
      find: ({ clubId, status, email }) =>
        query(applications.filter(row => row.clubId === clubId && row.status === status && email.$in.includes(row.email)))
    }
  };
}

test('club roles, roster members and accepted members are already in the club', async () => {
  const email = 'student@miuegypt.edu.eg';
  for (const role of ['president', 'vice_president', 'head']) {
    assert.equal(await findClubMembership({ ...models({ accounts: [{ email, role, clubId: 5 }] }), clubId: 5, emails: [email] }), 'role');
  }
  assert.equal(
    await findClubMembership({
      ...models({ accounts: [{ email, role: 'pr', roleAssignments: [{ role: 'pr' }, { role: 'head', clubId: 5, committee: 'IT' }] }] }),
      clubId: 5,
      emails: [email]
    }),
    'role'
  );
  assert.equal(
    await findClubMembership({
      ...models({ roster: [{ email: 'STUDENT@miuegypt.edu.eg' }] }),
      clubId: 5,
      emails: [' Student@MIUegypt.edu.eg ']
    }),
    'member'
  );
  assert.equal(
    await findClubMembership({ ...models({ applications: [{ clubId: 5, status: 'accepted', email }] }), clubId: 5, emails: [email] }),
    'member'
  );
});

test('people outside the club can still apply', async () => {
  const email = 'student@miuegypt.edu.eg';
  const data = models({
    accounts: [
      { email, role: 'president', clubId: 6 },
      { email, role: 'supervisor', assignedClubIds: [5] },
      { email: 'other@miuegypt.edu.eg', role: 'head', clubId: 5 }
    ],
    roster: [{ email: 'other@miuegypt.edu.eg' }],
    applications: [
      { clubId: 5, status: 'pending', email },
      { clubId: 6, status: 'accepted', email }
    ]
  });
  assert.equal(await findClubMembership({ ...data, clubId: 5, emails: [email] }), null);
  assert.equal(await findClubMembership({ ...data, clubId: 5, emails: ['', null] }), null);
  assert.equal(clubMembershipReason({ club: null, clubId: 5, emails: [email] }), null);
});

test('the form asks the server before opening, and only a signed-in student gets an answer', async () => {
  const source = serverSource();
  const start = source.indexOf("app.get('/api/student/club-membership/:clubId',");
  const end = source.indexOf("app.post('/api/applications',", start);
  assert.ok(start > 0 && end > start);
  let route;
  const context = {
    require: name => require(require('node:path').resolve(__dirname, '..', name)),
    console: { error() {} },
    requireStudentAuth: 'auth',
    requireLiveDatabase: () => true,
    app: {
      get(path, auth, handler) {
        route = { path, auth, handler };
      }
    },
    ...models({ accounts: [{ email: 'head@miuegypt.edu.eg', role: 'head', clubId: 3 }] })
  };
  vm.runInNewContext(source.slice(start, end), context);
  assert.equal(route.auth, 'auth');
  const call = async (clubId, email) => {
    const res = {
      headers: {},
      code: 200,
      setHeader(k, v) {
        this.headers[k] = v;
      },
      status(c) {
        this.code = c;
        return this;
      },
      json(b) {
        this.body = b;
        return this;
      }
    };
    await route.handler({ params: { clubId }, studentAccount: { email } }, res);
    return res;
  };
  assert.deepEqual(JSON.parse(JSON.stringify((await call('3', 'head@miuegypt.edu.eg')).body)), {
    member: true,
    reason: 'role',
    message: MESSAGES.role
  });
  assert.deepEqual(JSON.parse(JSON.stringify((await call('4', 'head@miuegypt.edu.eg')).body)), { member: false });
  assert.equal((await call('x', 'head@miuegypt.edu.eg')).code, 400);
  assert.equal((await call('3', 'head@miuegypt.edu.eg')).headers['Cache-Control'], 'no-store');
});
