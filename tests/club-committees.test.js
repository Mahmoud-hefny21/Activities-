// The president or a vice president adds and removes the club's committees: what is saved, what happens to the people,
// the applications and the questions of a removed committee, and that another club is never touched.
const test = require('node:test');
const { serverSource } = require('./helpers/server-source');
const assert = require('node:assert/strict');
const committees = require('../services/clubs/club-committees');

const server = serverSource();
const query = value => ({
  select() {
    return this;
  },
  session() {
    return this;
  },
  sort() {
    return this;
  },
  lean: async () => structuredClone(value),
  then: (done, failed) => Promise.resolve(value).then(done, failed)
});
const club = extra => ({
  id: 1,
  memberRoster: [],
  committeeAvailability: [],
  applicationFields: [],
  interviewForms: [],
  questionHistory: [],
  saved: 0,
  async save() {
    this.saved += 1;
  },
  ...extra
});
const clubModel = (...clubs) => ({ findOne: filter => query(clubs.find(item => item.id === filter.id) || null) });

test('a new committee is saved in the club once, open for applications, with the name its members already use', async () => {
  const mine = club({ committeeAvailability: [{ committee: 'PR', status: 'full' }] });
  const add = (committee, extra) =>
    committees.createCommittee({
      Club: clubModel(mine),
      session: null,
      clubId: 1,
      committee,
      known: ['General', 'PR', 'Stage Crew'],
      offered: ['PR'],
      ...extra
    });
  assert.equal((await add('  Head of Podcast ')).committee, 'Podcast');
  assert.deepEqual(mine.committeeAvailability, [
    { committee: 'PR', status: 'full' },
    { committee: 'Podcast', status: 'open', created: true }
  ]);
  assert.equal((await add('stage crew')).committee, 'Stage Crew');
  assert.equal(committees.isCreated(mine, 'podcast'), true);
  assert.equal(committees.isCreated(mine, 'PR'), false);
  const saved = mine.saved;
  for (const [name, status] of [
    ['', 400],
    ['General', 400],
    ['Board', 400],
    ['pr', 409],
    ['P.R', 409]
  ])
    await assert.rejects(add(name), { status }, name);
  await assert.rejects(add('New', { clubId: 9 }), { status: 404 });
  assert.equal(mine.saved, saved);
});

test('removing a committee keeps everyone in the club as General members who wait for a committee', async () => {
  const mail = name => `${name}@miuegypt.edu.eg`;
  const mine = club({
    memberRoster: [
      { id: 'a', name: 'A', email: mail('a'), committee: 'Podcast', position: 'Writer' },
      { id: 'h', name: 'H', email: mail('h'), committee: 'podcast', position: 'Head' },
      { id: 'p', name: 'P', email: mail('p'), committee: 'PR', position: 'Head' }
    ],
    committeeAvailability: [
      { committee: 'Podcast', status: 'open', created: true },
      { committee: 'PR', status: 'full' }
    ],
    applicationFields: [
      { key: 'why', committee: '' },
      { key: 'mic', committee: 'Podcast' }
    ],
    interviewForms: [{ scope: 'club' }, { scope: 'podcast' }]
  });
  const other = club({
      id: 2,
      memberRoster: [{ id: 'x', committee: 'Podcast' }],
      committeeAvailability: [{ committee: 'Podcast', status: 'open', created: true }]
    }),
    otherBefore = structuredClone({ ...other, save: null });
  const role = (clubId, committee) => ({ role: 'head', clubId, assignedClubIds: [], committee });
  const accounts = [
    {
      _id: 1,
      email: mail('h'),
      role: 'head',
      clubId: 1,
      committee: 'Podcast',
      sessionVersion: 0,
      roleAssignments: [role(1, 'Podcast'), role(2, 'Podcast')]
    },
    { _id: 2, email: mail('p'), role: 'head', clubId: 1, committee: 'PR', sessionVersion: 0, roleAssignments: [role(1, 'PR')] }
  ];
  const ClubAccount = {
    find: () => query(accounts),
    findOne: filter => query(accounts.find(item => item.email === filter.email) || null),
    findOneAndUpdate(filter, update) {
      const account = accounts.find(item => item._id === filter._id);
      Object.assign(account, structuredClone(update.$set));
      return query(account);
    },
    deleteOne: async () => assert.fail('the head still leads a committee in club 2')
  };
  const applications = [
    { id: 1, clubId: 1, status: 'accepted', email: mail('a'), committee: 'Podcast', memberPosition: 'Writer' },
    { id: 2, clubId: 1, status: 'accepted', email: mail('b'), committee: 'Podcast', memberPosition: 'Head of Podcast' },
    { id: 3, clubId: 1, status: 'pending', email: mail('c'), committee: 'Podcast' },
    { id: 4, clubId: 1, status: 'rejected', committee: 'Podcast' },
    { id: 5, clubId: 2, status: 'accepted', committee: 'Podcast' },
    { id: 6, clubId: 1, status: 'pending', committee: 'PR' }
  ];
  const Application = {
    find: filter => query(applications.filter(item => item.clubId === filter.clubId && filter.status.$in.includes(item.status))),
    async updateOne(filter, update) {
      Object.assign(
        applications.find(item => item.id === filter.id && item.clubId === filter.clubId),
        update.$set
      );
    }
  };
  const closed = [];
  const remove = committee =>
    committees.removeCommittee({
      Club: clubModel(mine, other),
      ClubAccount,
      Application,
      session: null,
      clubId: 1,
      committee,
      known: ['General', 'Podcast', 'PR'],
      onHeadRemoved: async previous => closed.push(previous.email)
    });
  for (const name of ['General', 'Nothing', '']) await assert.rejects(remove(name), { status: 404 });
  const result = await remove('podcast');

  assert.deepEqual([result.committee, result.moved, result.heads, closed], ['Podcast', 3, [mail('h')], [mail('h')]]); // a is on the roster and has an application: one person
  assert.deepEqual(
    mine.memberRoster.map(({ id, committee, position, unassignedFrom }) => [id, committee, position, unassignedFrom]),
    [
      ['a', 'General', 'Writer', 'Podcast'],
      ['h', 'General', 'Member', 'Podcast'],
      ['p', 'PR', 'Head', undefined]
    ]
  );
  assert.deepEqual(
    applications.map(item => [item.id, item.committee, item.memberPosition]),
    [
      [1, 'General', 'Writer'],
      [2, 'General', 'Member'],
      [3, 'General', 'Member'],
      [4, 'Podcast', undefined],
      [5, 'Podcast', undefined],
      [6, 'PR', undefined]
    ]
  );
  assert.deepEqual(
    accounts.map(item => item.roleAssignments.map(entry => [entry.clubId, entry.committee])),
    [[[2, 'Podcast']], [[1, 'PR']]]
  );
  assert.deepEqual(mine.committeeAvailability, [{ committee: 'PR', status: 'full' }]);
  assert.deepEqual([mine.applicationFields.map(item => item.key), mine.interviewForms.map(item => item.scope)], [['why'], ['club']]);
  assert.deepEqual(
    mine.questionHistory.map(item => [item.kind, item.scope, (item.applicationFields || item.interviewForms).length]),
    [
      ['application', 'Podcast', 2],
      ['interview', 'Podcast', 2]
    ]
  );
  assert.deepEqual(structuredClone({ ...other, save: null }), otherBefore);

  // They wait until someone gives them a committee.
  const overview = committees.committeeOverview({
    known: ['General', 'PR'],
    availability: mine.committeeAvailability,
    heads: [{ email: mail('p'), title: 'Head', committee: 'PR' }],
    members: mine.memberRoster
  });
  assert.deepEqual(overview, {
    committees: [{ committee: 'PR', status: 'full', heads: [{ email: mail('p'), title: 'Head' }], members: 1 }],
    general: 2,
    needCommittee: 2
  });
  assert.equal(committees.waitingFrom({ committee: 'PR', unassignedFrom: 'Podcast' }), '');
});

test('a vice president who headed a removed committee goes back to the Board', async () => {
  const email = 'v@miuegypt.edu.eg';
  const mine = club({ memberRoster: [{ id: 'v', email, committee: 'IT', position: 'Head of IT' }] });
  const account = {
    _id: 1,
    email,
    role: 'vice_president',
    clubId: 1,
    sessionVersion: 0,
    roleAssignments: [
      { role: 'vice_president', clubId: 1 },
      { role: 'head', clubId: 1, committee: 'IT' }
    ]
  };
  const ClubAccount = {
    find: () => query([account]),
    findOne: () => query(account),
    findOneAndUpdate(filter, update) {
      Object.assign(account, structuredClone(update.$set));
      return query(account);
    }
  };
  await committees.removeCommittee({
    Club: clubModel(mine),
    ClubAccount,
    Application: { find: () => query([]) },
    session: null,
    clubId: 1,
    committee: 'IT',
    known: ['General', 'IT'],
    onHeadRemoved: async () => {}
  });
  assert.deepEqual(
    [mine.memberRoster[0].position, mine.memberRoster[0].committee, mine.memberRoster[0].unassignedFrom],
    ['Vice President', 'Board', undefined]
  );
  assert.deepEqual(
    account.roleAssignments.map(item => item.role),
    ['vice_president']
  );
});

test('a committee that was added takes a new name with its members and its settings', async () => {
  const mine = club({
    memberRoster: [
      { id: 'a', committee: 'Podcast' },
      { id: 'b', committee: 'PR' }
    ],
    committeeAvailability: [{ committee: 'Podcast', status: 'full', created: true }]
  });
  await committees.renameCreated({ Club: clubModel(mine), session: null, clubId: 1, from: 'podcast', to: 'Audio' });
  assert.deepEqual(
    [mine.memberRoster.map(item => item.committee), mine.committeeAvailability],
    [['Audio', 'PR'], [{ committee: 'Audio', status: 'full', created: true }]]
  );
});

test('only the president and vice president reach the committees, always in their own club', () => {
  const routes = server.match(/^app\.\w+\('\/api\/club\/committees[\s\S]*?^\S/gm);
  assert.equal(routes.length, 3);
  for (const route of routes) assert.match(route, /requireClubAuth,\s+requireClubPresident,\s+committeeRoute\(/);
  assert.match(server, /const committeeRoute[\s\S]{0,200}Number\(req\.clubAccount\.clubId\)/);
});
