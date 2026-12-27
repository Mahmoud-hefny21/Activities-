const test = require('node:test');
const assert = require('node:assert/strict');
const { runMemberImport } = require('../services/admin/admin-member-import');
const Graduate = require('./helpers/graduates.cjs').graduatesOf();

// In-memory stand-ins for the Club and Application models (find/findOne + select + lean, save, updateOne).
function models({ roster = [], applications = [] } = {}) {
  const club = {
    id: 7,
    name: 'Tuners',
    members: roster.length + applications.length,
    memberRoster: roster.map(entry => ({ ...entry })),
    archivedAt: null
  };
  const appUpdates = [];
  const query = value => ({
    select() {
      return this;
    },
    lean: async () => JSON.parse(JSON.stringify(value)),
    then: resolve => resolve(value)
  });
  const Club = {
    find: () => query([club]),
    findOne: () => ({
      select: () =>
        Promise.resolve({
          ...club,
          memberRoster: club.memberRoster,
          save: async function () {
            club.memberRoster = this.memberRoster;
            club.members = this.members;
          }
        })
    })
  };
  const Application = {
    find: () => query(applications),
    updateOne: async (filter, update) => {
      appUpdates.push({ filter, update });
    }
  };
  return { club, Club, Application, appUpdates };
}
const header = [
  'Full Name',
  'MIU ID',
  'MIU Email Address',
  'Faculty',
  'Club Name',
  'Role / Position in the club',
  'Board Position',
  'Member Committee'
];
const row = (name, email, committee, board = '') => [
  name,
  '',
  email,
  'Engineering',
  'Tuners',
  board ? 'Board' : 'Member',
  board,
  committee
];
const same = {
  id: 'a1',
  name: 'Sara Ali',
  email: 'sara2400001@miuegypt.edu.eg',
  universityId: '2024/00001',
  major: 'Engineering',
  phone: '',
  committee: 'Media',
  position: 'Member'
};

test('identical rows are skipped, changed rows list what changes, new people are added once', async () => {
  const { Club, Application } = models({
    roster: [
      same,
      { ...same, id: 'a2', name: 'Omar Adel', email: 'omar2400002@miuegypt.edu.eg', universityId: '2024/00002', committee: 'HR' }
    ]
  });
  const grid = [
    header,
    row('Sara Ali', same.email, 'Media'),
    row('Omar Adel', 'omar2400002@miuegypt.edu.eg', 'PR'),
    row('Mona Samy', 'mona2400003@miuegypt.edu.eg', 'Media')
  ];
  const { json } = await runMemberImport({ Club, Application, Graduate, body: { grid, dryRun: true } });
  const status = email => json.rows.find(item => item.email === email);
  assert.equal(status(same.email).status, 'unchanged');
  assert.equal(status('omar2400002@miuegypt.edu.eg').status, 'updated');
  assert.match(status('omar2400002@miuegypt.edu.eg').message, /Committee: HR → PR/);
  assert.equal(status('mona2400003@miuegypt.edu.eg').status, 'added');
  assert.deepEqual([json.added, json.updated, json.unchanged], [1, 1, 1]);
});

test('members on the website but not in the file are listed and kept', async () => {
  const { Club, Application, club } = models({ roster: [same] });
  const { json } = await runMemberImport({
    Club,
    Application,
    Graduate,
    body: { grid: [header, row('Mona Samy', 'mona2400003@miuegypt.edu.eg', 'Media')] }
  });
  assert.equal(json.rows.find(item => item.email === same.email).status, 'missing');
  assert.ok(
    club.memberRoster.some(entry => entry.email === same.email),
    'not removed'
  );
  assert.equal(club.memberRoster.length, 2);
});

test('an accepted applicant is not counted twice and their badge follows the sheet', async () => {
  const applicant = {
    id: 55,
    clubId: 7,
    studentName: 'Ali Hany',
    email: 'ali2400004@miuegypt.edu.eg',
    universityId: '2024/00004',
    major: 'Engineering',
    committee: 'HR',
    memberPosition: 'Member'
  };
  const { Club, Application, club, appUpdates } = models({ applications: [applicant] });
  const before = club.members;
  await runMemberImport({ Club, Application, Graduate, body: { grid: [header, row('Ali Hany', applicant.email, 'Media')] } });
  assert.equal(club.members, before, 'member count unchanged');
  assert.equal(club.memberRoster[0].committee, 'Media');
  assert.equal(appUpdates[0].update.$set.committee, 'Media');
});

test("a club's own import only accepts its club and may leave out the club column", async () => {
  const { Club, Application } = models();
  const own = [
    ['Full Name', 'MIU Email Address', 'Member Committee'],
    ['Mona Samy', 'mona2400003@miuegypt.edu.eg', 'Media']
  ];
  const { status, json } = await runMemberImport({ Club, Application, Graduate, body: { grid: own, dryRun: true }, onlyClubId: 7 });
  assert.equal(status, 200);
  assert.equal(json.rows[0].status, 'added');
  assert.equal(json.rows[0].club, 'Tuners');
});

test('a Vice President badge in the sheet gives the access; only the president may, and a sheet never takes it away', async () => {
  const vice = { ...same, id: 'v1', email: 'vice2400004@miuegypt.edu.eg', position: 'Vice President', committee: 'Board' };
  const grid = [header, row('Sara Ali', same.email, 'Media', 'Vice President'), row('Sara Ali', vice.email, 'HR')];
  const run = async (canAddVice, add = async () => {}) => {
    const { Club, Application, club } = models({ roster: [same, vice] }),
      added = [];
    const vicePresidents = {
      emails: async () => new Set([vice.email]),
      add: async (clubId, email, badge) => {
        added.push([clubId, email, badge.position]);
        await add();
      }
    };
    const { json } = await runMemberImport({ Club, Application, Graduate, body: { grid }, vicePresidents, canAddVice });
    return {
      added,
      club,
      row: json.rows.find(item => item.email === same.email),
      kept: club.memberRoster.find(entry => entry.email === vice.email)
    };
  };
  const president = await run(true);
  assert.deepEqual(president.added, [[7, same.email, 'Vice President']]);
  assert.match(president.row.message, /Vice President dashboard/);
  assert.deepEqual([president.kept.position, president.kept.committee], ['Vice President', 'Board']);
  const other = await run(false);
  assert.deepEqual([other.added, other.row.status], [[], 'error']);
  const refused = await run(true, async () => {
    throw Object.assign(new Error('Already a vice president elsewhere.'), { status: 409 });
  });
  assert.match(refused.row.message, /not as vice president: Already/);
  assert.equal(refused.club.memberRoster.find(entry => entry.email === same.email).position, 'Member');
});

test('a Head badge in the sheet gives the committee dashboard, also when only the dashboard is missing', async () => {
  const mail = name => `${name}2400009@miuegypt.edu.eg`;
  const saved = (name, position, committee) => ({
    ...same,
    id: name,
    name: 'Sara Ali',
    email: mail(name),
    universityId: '2024/00009',
    position,
    committee
  });
  const roster = [saved('linked', 'Head of PR', 'PR'), saved('missing', 'Head of HR', 'HR'), saved('kept', 'Head of IT', 'IT')];
  const run = async (body, save = async () => {}) => {
    const { Club, Application, club } = models({ roster }),
      calls = [];
    const heads = {
      committees: async () =>
        new Map([
          [mail('linked'), 'PR'],
          [mail('kept'), 'IT']
        ]),
      save: async (clubId, email, badge, mode) => {
        calls.push([mode, email, badge.position, badge.committee]);
        await save();
      }
    };
    const { json } = await runMemberImport({ Club, Application, Graduate, heads, ...body });
    return {
      calls,
      club,
      row: name => json.rows.find(item => item.email === mail(name)),
      entry: name => club.memberRoster.find(item => item.email === mail(name))
    };
  };
  const grid = [
    header,
    row('Sara Ali', mail('linked'), 'PR', 'Head of PR'),
    row('Sara Ali', mail('missing'), 'HR', 'Head of HR'),
    row('Sara Ali', mail('new'), 'Media', 'Co-Head of Media'),
    row('Sara Ali', mail('kept'), 'IT')
  ];
  const done = await run({ body: { grid } });
  assert.deepEqual(done.calls, [
    ['add', mail('missing'), 'Head of HR', 'HR'],
    ['add', mail('new'), 'Co-Head of Media', 'Media']
  ]);
  assert.equal(done.row('linked').status, 'unchanged');
  assert.match(done.row('missing').message, /Gets the HR committee dashboard/);
  assert.deepEqual([done.entry('kept').position, done.entry('kept').committee], ['Head of IT', 'IT']);
  assert.deepEqual((await run({ body: { grid, dryRun: true } })).calls, []);
  const refused = await run({ body: { grid } }, async () => {
    throw Object.assign(new Error('Media already has a head.'), { status: 409 });
  });
  assert.match(refused.row('new').message, /not as Co-Head of Media: Media already has a head/);
  assert.equal(refused.entry('new').position, 'Member');
});
