const test = require('node:test');
const { serverSource, serverPart } = require('./helpers/server-source');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const badgesService = require('../services/clubs/member-badges');

const member = (id, position, committee) => ({ id, name: id, email: id + '@miuegypt.edu.eg', position, committee });
function world(roster, accepted = []) {
  const db = { roster: structuredClone(roster), accepted: structuredClone(accepted), saves: 0 };
  const query = value => ({
    select() {
      return this;
    },
    session() {
      return this;
    },
    lean: async () => JSON.parse(JSON.stringify(value)),
    then: (ok, no) => Promise.resolve(value).then(ok, no)
  });
  const update = (filter, change) => {
    const item = db.accepted.find(app => app.id === filter.id);
    if (item) Object.assign(item, change.$set);
    return item || null;
  };
  return {
    db,
    Club: {
      findOne: () =>
        query({
          id: 1,
          memberRoster: db.roster,
          async save() {
            db.saves += 1;
          }
        })
    },
    Application: {
      find: () => query(db.accepted),
      updateOne: async (filter, change) => update(filter, change),
      findOneAndUpdate: async (filter, change) => update(filter, change)
    }
  };
}

test('Board badges are the president, vice, co-vice and officers; heads belong to a committee', () => {
  for (const name of ['President', 'Vice President', 'Vice-President', 'Co-Vice President', 'Co-Vice', 'vice', 'Treasurer', 'Secretary'])
    assert.equal(badgesService.isBoardBadge(name), true, name);
  for (const name of ['Head of IT', 'Co-Head of PR', 'Member', 'Writer', '']) assert.equal(badgesService.isBoardBadge(name), false, name);
});

test('a committee has one Head and shares its dashboard with co-heads', async () => {
  const w = world(
    [member('a', 'Head of IT', 'IT'), member('b', 'Member', 'PR')],
    [{ id: 5, email: 'b@miuegypt.edu.eg', committee: 'PR', memberPosition: 'Member' }]
  );
  const badges = await badgesService.openBadges({ ...w, clubId: 1, session: null });
  const heads = [{ email: 'a@miuegypt.edu.eg', committee: 'IT' }];
  assert.throws(() => badgesService.requireFreeHead(heads, badges, 'it', []), { status: 409 });
  badgesService.requireFreeHead(heads, badges, 'it', ['a@miuegypt.edu.eg']);
  badgesService.requireFreeHead(heads, badges, 'PR', []);
  await badgesService.giveHeadBadge(badges, 'b@miuegypt.edu.eg', 'Co-Head', 'IT');
  assert.deepEqual([w.db.roster[1].position, w.db.roster[1].committee], ['Co-Head of IT', 'IT']);
  assert.deepEqual([w.db.accepted[0].memberPosition, w.db.accepted[0].committee], ['Co-Head of IT', 'IT']);
  assert.equal(badgesService.headTitle(badges.get('b@miuegypt.edu.eg')), 'Co-Head');
  // An existing matching badge keeps its wording.
  const saves = w.db.saves;
  await badgesService.giveHeadBadge(badges, 'a@miuegypt.edu.eg', 'Head', 'IT');
  assert.equal(w.db.saves, saves);
});

test('editing a badge: officers move to the Board, and a head cannot give Board badges', async () => {
  const source = serverPart("app.patch('/api/club/members/:memberId'");
  const w = world([member('a', 'Member', 'IT')]);
  let handler;
  vm.runInNewContext(source, {
    console,
    Number,
    app: {
      patch: (_path, _auth, run) => {
        handler = run;
      }
    },
    requireClubAuth: null,
    requireLiveDatabase: () => true,
    require: name => require(name.replace('./', '../')),
    cleanText: (value, max) =>
      String(value ?? '')
        .trim()
        .slice(0, max),
    clubs: [],
    applications: [],
    isClubOwner: account => account.role !== 'head',
    canManageMembers: account => account.role !== 'head',
    headPermissions: require('../services/clubs/head-permissions'),
    applyBadgeAccess: async () => {},
    sameCommittee: (a, b) => a === b,
    clubCommitteeNames: () => ['General', 'IT', 'PR'],
    Club: w.Club,
    Application: w.Application
  });
  const edit = async (role, body) => {
    const res = {
      code: 200,
      status(code) {
        this.code = code;
        return this;
      },
      json(value) {
        this.body = value;
        return this;
      }
    };
    await handler({ params: { memberId: 'a' }, body, clubAccount: { role, clubId: 1, committee: 'IT' } }, res);
    return res;
  };
  assert.equal((await edit('head', { position: 'Vice President' })).code, 403);
  assert.equal((await edit('head', { position: 'Writer' })).body.member.position, 'Writer');
  const vice = await edit('president', { position: 'Vice President', committee: 'IT' });
  assert.deepEqual([vice.body.member.committee, vice.body.member.position], ['Board', 'Vice President']);
  assert.equal((await edit('vice_president', { position: 'Member', committee: 'PR' })).body.member.committee, 'PR');
});

test('Vice President and Head badges give and take their dashboard, only from those allowed to', async () => {
  for (const name of ['Vice President', 'Vice president', 'vice-president', 'Co-Vice President', 'Second Vice President', 'VP', 'vice'])
    assert.equal(badgesService.isViceBadge(name), true, name);
  for (const name of ['President', 'Assistant to the VP', 'Vice Head of IT', 'Vice President Assistant', 'Member', ''])
    assert.equal(badgesService.isViceBadge(name), false, name);
  for (const name of ['Head of IT', 'Co-Head of PR', 'Human Resource Head', 'Head'])
    assert.equal(badgesService.isHeadTitle(name), true, name);
  for (const name of ['Vice Head of IT', 'Assistant Head', 'Head to be', 'Member', ''])
    assert.equal(badgesService.isHeadTitle(name), false, name);
  const server = serverSource();
  const source = server.slice(
    server.indexOf('const vicePresidentOnlyByPresident'),
    server.indexOf('// The Committee Heads change, called for a badge')
  );
  const roles = {
    v: ['vice_president', ''],
    h: ['head', 'IT'],
    odd: ['vice_president', ''],
    p: ['president', ''],
    both: ['vice_president', '', 'HR'],
    board: ['vice_president', '', 'HR']
  };
  const w = world([
    member('a', 'Member', 'IT'),
    member('g', 'Member', 'General'),
    member('v', 'Vice President', 'Board'),
    member('h', 'Head of IT', 'IT'),
    member('odd', 'Human Resource Head', 'HR'),
    member('p', 'Head of IT', 'IT'),
    member('both', 'Head of HR', 'HR'),
    member('board', 'Vice President', 'Board')
  ]);
  const run = async (role, id, position, committee = '') => {
    const calls = [];
    const apply = vm.runInNewContext(source + '; applyBadgeAccess', {
      headPermissions: require('../services/clubs/head-permissions'),
      memberBadges: badgesService,
      Club: w.Club,
      Application: w.Application,
      isClubOwner: account => account.role !== 'head',
      sameCommittee: (a, b) => a === b,
      require: () => ({
        staffRoleAssignments: account =>
          account
            ? [
                { role: account.role[0], clubId: 1, committee: account.role[1] },
                ...(account.role[2] ? [{ role: 'head', clubId: 1, committee: account.role[2] }] : [])
              ]
            : []
      }),
      ClubAccount: {
        findOne: ({ email }) => ({
          lean: async () => {
            const held = roles[email.split('@')[0]];
            return held ? { role: held } : null;
          }
        })
      },
      saveLeader: async change => {
        calls.push(change.add ? 'vice+' : 'vice-');
      },
      saveHeadBadge: async change => {
        calls.push(`${change.mode}:${change.committee}`);
      }
    });
    await apply({ role, clubId: 1 }, id, position, committee);
    return calls;
  };
  assert.deepEqual(await run('president', 'a', 'Vice President'), ['vice+']);
  assert.deepEqual(await run('president', 'v', 'Member'), ['vice-']);
  assert.deepEqual(await run('president', 'v', 'Head of PR', 'PR'), ['vice-', 'add:PR']);
  assert.deepEqual(await run('president', 'v', 'Co-Vice President'), []);
  assert.deepEqual(await run('vice_president', 'a', 'Head of IT'), ['add:IT']);
  assert.deepEqual(await run('president', 'h', 'Head of IT'), []);
  assert.deepEqual(await run('president', 'h', 'Head of PR', 'PR'), ['update:PR']);
  assert.deepEqual(await run('president', 'h', 'Writer'), ['remove:']);
  assert.deepEqual(await run('vice_president', 'a', 'Writer'), []);
  // A role whose badge never matched it is left alone.
  assert.deepEqual(await run('president', 'odd', 'Writer'), []);
  // A vice president with a Head badge gets that committee too, and gives it up with the badge.
  assert.deepEqual(await run('president', 'odd', 'Human Resource Head', 'HR'), ['add:HR']);
  assert.deepEqual(await run('vice_president', 'both', 'Writer'), ['remove:']);
  assert.deepEqual(await run('vice_president', 'both', 'Vice President'), ['remove:']);
  // A vice president with the Board badge who also heads a committee loses both with that badge.
  assert.deepEqual(await run('president', 'board', 'Member'), ['vice-', 'remove:']);
  assert.deepEqual(await run('president', 'board', 'Head of HR', 'HR'), ['vice-']);
  assert.deepEqual(await run('president', 'p', 'Writer'), []);
  await assert.rejects(run('president', 'g', 'Head of PR'), { status: 400 });
  for (const role of ['vice_president', 'head'])
    for (const [id, position] of [
      ['a', 'Vice President'],
      ['v', 'Member']
    ])
      await assert.rejects(run(role, id, position), { status: 403 });
  for (const [id, position] of [
    ['a', 'Head of IT'],
    ['h', 'Writer']
  ])
    await assert.rejects(run('head', id, position), { status: 403 });
});

test('the badge follows the roles the administrator gives, and a Board badge comes back', async () => {
  const role = (name, committee = '') => ({ role: name, clubId: 1, committee });
  const follow = async (position, committee, before, after) => {
    const w = world([member('a', position, committee)]);
    await badgesService.followRoles(await badgesService.openBadges({ ...w, clubId: 1, session: null }), 'a@miuegypt.edu.eg', before, after);
    return [w.db.roster[0].position, w.db.roster[0].committee];
  };
  const vice = role('vice_president'),
    it = role('head', 'IT');
  assert.deepEqual(await follow('Member', 'PR', [], [it]), ['Head of IT', 'IT']);
  assert.deepEqual(await follow('Head of IT', 'IT', [it], []), ['Member', 'IT']);
  assert.deepEqual(await follow('Head of IT', 'IT', [it, vice], [vice]), ['Vice President', 'Board']);
  assert.deepEqual(await follow('Head of IT', 'IT', [it, role('president')], [role('president')]), ['President', 'Board']);
  assert.deepEqual(await follow('Vice President', 'Board', [vice], [vice, it]), ['Vice President', 'Board']);
  assert.deepEqual(await follow('Member', 'PR', [], [vice]), ['Vice President', 'Board']);
  assert.deepEqual(await follow('Vice President', 'Board', [vice], []), ['Member', 'General']);
  const president = role('president');
  assert.deepEqual(await follow('Vice President', 'Board', [vice], [president]), ['President', 'Board']);
  assert.deepEqual(await follow('Vice President', 'Board', [vice], [it]), ['Head of IT', 'IT']);
  assert.deepEqual(await follow('Vice President', 'Board', [vice, it], [it]), ['Head of IT', 'IT']);
  assert.deepEqual(await follow('Member', 'PR', [], [president]), ['President', 'Board']);
  assert.deepEqual(await follow('President', 'Board', [president], [vice]), ['Vice President', 'Board']);
  assert.deepEqual(await follow('President', 'Board', [president], []), ['Member', 'General']);
  assert.deepEqual(await follow('President', 'Board', [president], [president, vice]), ['President', 'Board']);
  // Nothing about the badge changed: it keeps its own words.
  assert.deepEqual(await follow('Human Resource Head', 'HR', [role('head', 'HR')], [role('head', 'HR'), vice]), [
    'Human Resource Head',
    'HR'
  ]);
  assert.deepEqual(await follow('Writer', 'PR', [vice], []), ['Writer', 'PR']);
});

test('whoever gets a role in a club without being in it joins its members list, with the details the site knows', async () => {
  const email = 'maria2306564@miuegypt.edu.eg',
    w = world([member('a', 'Member', 'IT')]);
  const query = value => ({
    select() {
      return this;
    },
    session() {
      return this;
    },
    lean: async () => value
  });
  const StudentAccount = {
    findOne: filter => query(filter.email === email ? { email, name: 'maria2306564', major: 'Pharmacy', phone: '' } : null)
  };
  const open = extra =>
    badgesService.openBadges({
      ...w,
      Club: { ...w.Club, find: () => query([{ memberRoster: [{ email, name: 'Maria Adel', phone: '01012345678' }] }]) },
      ...extra,
      clubId: 1,
      session: null
    });
  const badges = await open({ StudentAccount });
  await badgesService.giveHeadBadge(badges, email, 'Head', 'Media');
  const { id, createdAt, ...added } = w.db.roster[1];
  assert.ok(id && createdAt);
  assert.deepEqual(added, {
    name: 'Maria Adel',
    email,
    universityId: '2023/06564',
    major: 'Faculty of Pharmacy',
    phone: '01012345678',
    committee: 'Media',
    position: 'Head of Media'
  });
  assert.equal(badges.members, 2);
  await badgesService.giveHeadBadge(badges, email, 'Head', 'Media');
  assert.equal(w.db.roster.length, 2, 'never twice');
  // Nothing known yet: the name waits for the sign-in. A co-head and a president join too, and losing a role adds nobody.
  await badgesService.giveHeadBadge(badges, 'new@miuegypt.edu.eg', 'Co-Head', 'PR');
  assert.deepEqual([w.db.roster[2].name, w.db.roster[2].position], ['new', 'Co-Head of PR']);
  const president = [
    { role: 'president', clubId: 1 },
    { role: 'head', clubId: 1, committee: 'PR' }
  ];
  await badgesService.followRoles(badges, 'boss@miuegypt.edu.eg', [], president);
  assert.deepEqual([w.db.roster[3].position, w.db.roster[3].committee], ['President', 'Board']);
  await badgesService.followRoles(badges, 'gone@miuegypt.edu.eg', president, []);
  assert.equal(w.db.roster.length, 4);
});
