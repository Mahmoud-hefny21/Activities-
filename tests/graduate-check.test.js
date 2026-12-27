// A graduate cannot come back into a club through any door of the website (services/graduates/graduate-check.js).
const test = require('node:test');
const { serverSource, serverPart } = require('./helpers/server-source');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { graduatedAmong, refuseGraduates } = require('../services/graduates/graduate-check');
const { findClubMembership, MESSAGES } = require('../services/clubs/club-membership-check');
const { runMemberImport } = require('../services/admin/admin-member-import');
const { graduatesOf } = require('./helpers/graduates.cjs');

const server = serverSource();
const slice = (from, to) => {
  const start = server.indexOf(from),
    end = server.indexOf(to, start);
  assert.ok(start >= 0 && end > start, from);
  return server.slice(start, end);
};
const email = 'nour2100001@miuegypt.edu.eg',
  other = 'ali2100002@miuegypt.edu.eg',
  Graduate = graduatesOf(email);
const query = value => ({
  select() {
    return this;
  },
  session() {
    return this;
  },
  lean: async () => value
});
const reply = () => ({
  code: 200,
  setHeader() {},
  status(code) {
    this.code = code;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  }
});

test('graduates are found whatever the case, and other people pass', async () => {
  assert.deepEqual([...(await graduatedAmong(Graduate, [` ${email.toUpperCase()} `, other, '', null]))], [email]);
  await assert.rejects(refuseGraduates(Graduate, [other, email]), { status: 409, message: new RegExp(email) });
  await refuseGraduates(Graduate, [other, undefined]);
});

test('a graduate cannot apply to any club', async () => {
  const models = {
    Club: { findOne: () => query({ id: 5, memberRoster: [] }) },
    ClubAccount: { find: () => query([]) },
    Application: { find: () => query([]) },
    Graduate
  };
  assert.equal(await findClubMembership({ ...models, clubId: 5, emails: [email] }), 'graduate');
  assert.ok(MESSAGES.graduate);
  assert.equal(await findClubMembership({ ...models, clubId: 5, emails: [other] }), null);
});

test('a members sheet skips a graduate with a reason and still adds the others', async () => {
  const club = { id: 7, name: 'Tuners', members: 0, memberRoster: [] };
  const row = (name, address) => ({
    name,
    email: address,
    universityId: address.match(/\d+/)[0],
    phone: '01000000000',
    major: 'Computer Science',
    clubName: 'Tuners',
    position: 'Member',
    committee: 'Media'
  });
  const { json } = await runMemberImport({
    Club: { find: () => query([club]) },
    Graduate,
    body: { dryRun: true, rows: [row('Nour Hassan', email), row('Ali Omar', other)] }
  });
  assert.deepEqual(
    json.rows.map(item => [item.email, item.status]),
    [
      [email, 'error'],
      [other, 'added']
    ]
  );
  assert.match(json.rows[0].message, /graduated/);
});

test('a graduate cannot be made head or vice president, and the change is rolled back', async () => {
  let aborted = 0;
  const context = vm.createContext({
    Graduate,
    refuseGraduates,
    ClubAccount: {},
    StudentAccount: {},
    Club: {},
    Application: {},
    console,
    MIU_GOOGLE_EMAIL: /@miuegypt\.edu\.eg$/,
    emailMatches: () => false,
    cleanText: value => String(value || ''),
    requireLiveDatabase: () => true,
    require: name => require(name.replace(/^\.\//, '../')),
    memberBadges: {
      isBoardBadge: () => false,
      openBadges: async () => {
        throw Object.assign(new Error('allowed'), { status: 418 });
      }
    },
    persistence: {
      startSession: async () => ({
        startTransaction() {},
        abortTransaction: async () => {
          aborted++;
        },
        endSession: async () => {}
      })
    }
  });
  vm.runInContext(
    serverPart('async function changeCommitteeHead(') + slice('async function saveLeader(', 'async function changeVicePresident('),
    context
  );
  const head = async address => {
    const res = reply();
    await context.changeCommitteeHead({ params: {}, body: { email: address, committee: 'PR' } }, res, { clubId: 1, mode: 'add' });
    return res.code;
  };
  assert.deepEqual([await head(email), await head(other)], [409, 418]);
  await assert.rejects(context.saveLeader({ clubId: 1, email, add: true }), { status: 409 });
  await assert.rejects(context.saveLeader({ clubId: 1, email: other, add: true }), { status: 418 });
  await assert.rejects(context.saveLeader({ clubId: 1, email, add: false }), { status: 418 }, 'a role can always be taken away');
  assert.equal(aborted, 5);
});

test('a closed application of a graduate cannot be accepted or opened again', async () => {
  for (const [from, to] of [
    ["app.patch('/api/admin/applications/:id/status'", "app.delete('/api/admin/applications/:id'"],
    ["app.patch('/api/applications/:id/status'", "app.delete('/api/applications/:id'"]
  ]) {
    let handler,
      address,
      saved = 0;
    const record = () => ({ id: 1, email: address, status: 'removed' });
    vm.runInNewContext(slice(from, to), {
      Graduate,
      refuseGraduates,
      console,
      applications: [],
      requireClubAuth: null,
      requireLiveDatabase: () => true,
      dispatchAcceptedApplicationPush: async () => {},
      toApiRecord: value => value,
      app: {
        patch: (...args) => {
          handler = args.at(-1);
        }
      },
      findReviewedApplication: async () => record(),
      accountCanReviewApplication: () => true,
      reviewableApplicationFilter: () => ({ id: 1 }),
      Application: {
        findOne: () => query(record()),
        findOneAndUpdate: () => {
          saved++;
          return query(record());
        }
      }
    });
    const change = async (who, status) => {
      address = who;
      const res = reply();
      await handler({ params: { id: '1' }, body: { status }, clubAccount: {} }, res);
      return res.code;
    };
    assert.deepEqual([await change(email, 'accepted'), await change(email, 'pending'), saved], [409, 409, 0], from);
    assert.deepEqual([await change(other, 'accepted'), saved], [200, 1], from);
  }
});
