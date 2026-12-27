const test = require('node:test');
const assert = require('node:assert/strict');
const {
  decidedName,
  committeeOnBadge,
  oneName,
  extraHeads,
  planSpellings,
  standardMajor,
  tidyPerson,
  checkStaff,
  fixSavedMajors
} = require('../changed database script/fix-club-data.cjs');

test('the data script joins only two spellings of the same committee name, and asks about the rest', () => {
  const plan = (people, used = []) => {
    const { rename, ask } = planSpellings(new Map(Object.entries(people)), new Set(used));
    return [Object.fromEntries(rename), ask];
  };
  assert.deepEqual(plan({ AC: 32, 'A.C': 1, PR: 4, General: 3, general: 1, '': 2 }), [{ 'A.C': 'AC' }, []]);
  assert.deepEqual(plan({ 'H.R': 1, HR: 1 }), [{ 'H.R': 'HR' }, []]);
  // The name a head or the club's settings use wins, however few people have it; two used names are never joined.
  assert.deepEqual(plan({ 'Creative design': 9, 'Creative & Design': 1 }, ['Creative & Design']), [
    { 'Creative design': 'Creative & Design' },
    []
  ]);
  assert.deepEqual(plan({ AC: 5, 'A.C': 1 }, ['AC', 'A.C'])[0], {});
  // Same initials is not the same name.
  assert.deepEqual(plan({ PR: 1, 'Psychology & Research': 1 }), [{}, [['PR', 'Psychology & Research']]]);
});

test('the data script joins the committees the owner decided, only in their own club', () => {
  assert.equal(decidedName('DIMAS', 'DI'), 'Drug information');
  assert.equal(decidedName('DIMAS', 'drug info '), 'Drug information');
  assert.equal(decidedName('Kinetic Ground', 'PR'), 'Psychology & Research');
  assert.equal(decidedName('MIU-MUNAL', 'IT'), 'Innovation & Technology');
  assert.deepEqual(
    [decidedName('DIMAS', 'PR'), decidedName('MIU-MUNAL', 'PR'), decidedName('Kinetic Ground', 'Psychology & Research')],
    ['', '', '']
  );
});

test('the data script writes majors like the site and leaves unclear ones', () => {
  for (const [typed, name] of [
    ['2023-Pharmacy', 'Faculty of Pharmacy'],
    ['BI', 'Department of Business Intelligence'],
    ['(2023-Business Administration)', 'Faculty of Business Administration and International Trade'],
    ['Alsun 2 year', 'Faculty of Al-Alsun'],
    ['24/dentistry', 'Faculty of Oral and Dental Medicine'],
    ['Faculty of Pharmacy', 'Faculty of Pharmacy'],
    ['2024 - Architecture', 'Faculty of Engineering Sciences & Arts'],
    ['Al-Alsun (Applied Linguistics)', 'Faculty of Al-Alsun'],
    ['Faculty of Business intelligence', 'Department of Business Intelligence'],
    ['24/bussiness', 'Faculty of Business Administration and International Trade'],
    ['pharmacy (pharm-D) - year 4', 'Faculty of Pharmacy'],
    ['Clinical pharmacy - year 3.', 'Faculty of Pharmacy'],
    ['faculty of al- alsun 4th year', 'Faculty of Al-Alsun'],
    ['Computer science / Senior (fourth  year)', 'Faculty of Computer Science'],
    ['Computer Science / Third year (Junior)', 'Faculty of Computer Science'],
    ['Undecided', 'Undecided'],
    ['', '']
  ])
    assert.equal(standardMajor(typed), name, typed);
});

test('the data script writes saved majors the standard way and touches nothing else', async () => {
  const saved = [],
    rows = [
      { _id: 1, major: 'Architecture' },
      { _id: 2, major: 'Faculty of Pharmacy' },
      { _id: 3, major: '' },
      { _id: 4, major: 'Undecided' }
    ];
  const Model = {
    find: () => ({ select: () => ({ session: () => ({ lean: async () => rows }) }) }),
    updateOne: async (filter, change) => {
      saved.push([filter._id, change]);
    }
  };
  const { fixed } = await fixSavedMajors({ models: { applications: Model }, session: {} });
  assert.deepEqual(saved, [[1, { $set: { major: 'Faculty of Engineering Sciences & Arts' } }]]);
  assert.deepEqual(fixed, ['1 applications: major written the standard way']);
});

test('the data script follows the MIU email for the ID and fills only what is missing', () => {
  const person = { email: 'a2599999@miuegypt.edu.eg', universityId: '2025/99998', major: '', phone: '010' };
  assert.deepEqual(tidyPerson(person, { major: 'Faculty of Pharmacy', phone: '011' }), {
    universityId: '2025/99999',
    major: 'Faculty of Pharmacy'
  });
  assert.deepEqual(tidyPerson({ email: 'staff@miuegypt.edu.eg', universityId: '', major: 'Faculty of Pharmacy', phone: '' }), {});
});

test('the data script lists staff roles that lead nowhere and clubs without a Faculty Advisor', () => {
  const role = (name, clubId, extra) => ({ role: name, clubId, assignedClubIds: [], committee: '', ...extra });
  const ask = checkStaff(
    [
      { email: 'a@miuegypt.edu.eg', roleAssignments: [role('head', 1), role('supervisor', 1, { assignedClubIds: [1] })] },
      { email: 'b@gmail.com', roleAssignments: [role('president', 9)] }
    ],
    [
      { id: 1, name: 'One' },
      { id: 2, name: 'Two' },
      { id: 3, name: 'Old', archivedAt: new Date() }
    ]
  );
  assert.deepEqual(ask, [
    'a@miuegypt.edu.eg: head without a committee',
    'b@gmail.com is not an MIU email',
    'b@gmail.com: president of a club that does not exist (9)',
    'Two has no Faculty Advisor'
  ]);
});

test('the data script gives one email one full name, also when the names are different', () => {
  const name = (...names) => oneName(names, 'someone2599999@miuegypt.edu.eg');
  assert.deepEqual(name('Mona Mohamed', 'Mona Mohammed Tarek'), { name: 'Mona Mohamed Tarek' });
  assert.deepEqual(name('Mona Adel Samir', 'Mona Adel'), { name: 'Mona Adel Samir' });
  assert.deepEqual(name('Mona Emadeldin Adel', 'Mona Emad Eldin Adel'), { name: 'Mona Emadeldin Adel' });
  assert.deepEqual(name('Mona (Momo) Adel', 'Mona Adel'), { name: 'Mona Adel' });
  assert.deepEqual(name('Someone2599999', 'Mona Adel'), { name: 'Mona Adel' });
  assert.deepEqual(name('Mona', 'Mona Adel'), { name: 'Mona Adel' });
  // Different names: the student account (first) wins, and what fits it still completes it.
  assert.deepEqual(name('Mona Adel', 'Mona Samir'), { name: 'Mona Adel', other: 'Mona Samir' });
  assert.deepEqual(name('Mona Adel', 'Karim Adel', 'Mona Adel Tarek'), { name: 'Mona Adel Tarek', other: 'Karim Adel' });
  // A short name in the account gives way to the one that starts like the MIU email.
  assert.deepEqual(oneName(['Lola Samir', 'Layan Adel Tarek Samir'], 'layan2599999@miuegypt.edu.eg'), {
    name: 'Layan Adel Tarek Samir',
    other: 'Lola Samir'
  });
  assert.deepEqual(name('Someone2599999'), {});
});

test('the data script leaves one Head in a committee and makes the others Co-Heads', () => {
  const extra = (committee, ...positions) =>
    extraHeads(
      committee,
      positions.map((position, i) => ({ email: String(i), position }))
    ).map(item => item.position);
  assert.deepEqual(extra('HR', 'Head of HR', 'HR Head'), ['HR Head']);
  assert.deepEqual(extra('Leaders', 'Head of team A', 'Head of team B', 'Head of team C'), ['Head of team B', 'Head of team C']);
  assert.deepEqual(extra('Event Planning', 'Event Planning (Coordination) Head', 'Event Planning Head', 'Event Planning Co-Head'), [
    'Event Planning (Coordination) Head'
  ]);
  // One Head already, or a president or vice president who also leads the committee: nothing to change.
  assert.deepEqual([extra('PR', 'Co-Head of PR', 'Head of PR'), extra('PR', 'Vice President', 'Head of PR'), extra('PR')], [[], [], []]);
});

test('the data script gives a co-head the committee on the badge, only where the owner decided', () => {
  assert.equal(committeeOnBadge('MIU Choir', 'vocalist', 'Co-Head media& marketing'), 'Marketing & Media');
  assert.deepEqual(
    [
      committeeOnBadge('MIU Choir', 'Vocalist', 'Head of Vocalist'),
      committeeOnBadge('MIU Choir', 'Vocalist', 'Member'),
      committeeOnBadge('MIU Choir', 'PR', 'Co-Head media& marketing'),
      committeeOnBadge('Tuners', 'Vocalist', 'Co-Head media& marketing')
    ],
    ['', '', '', '']
  );
});

test('the automatic data script only edits: nothing in it deletes saved data, except the test events and old notifications the owner named', () => {
  const read = file => require('node:fs').readFileSync(require('node:path').join(__dirname, '../changed database script', file), 'utf8');
  for (const file of ['fix-club-data.cjs', 'database-structure.cjs'])
    assert.doesNotMatch(
      read(file),
      /\b(deleteOne|deleteMany|findOneAndDelete|splice|removeHead|removeVicePresident|DELETE|TRUNCATE|DROP)\b/,
      file
    );
  assert.doesNotMatch(read('fix-club-data.cmd'), /remove-ui-test-content/);
});

test('only photos of test accounts are taken for leftovers, never those of a person', () => {
  const { isTestEmail } = require('../changed database script/remove-test-leftovers.cjs');
  for (const email of ['claude.test@miu.local', 'claude-test-pr@miu.local', 'qa.test.student@miuegypt.edu.eg'])
    assert.equal(isTestEmail(email), true, email);
  for (const email of [
    'claude2401234@miuegypt.edu.eg',
    'claude.tester@miuegypt.edu.eg',
    'qasem2401234@miuegypt.edu.eg',
    'mun@clubs.miu.local',
    'admin@example.com'
  ])
    assert.equal(isTestEmail(email), false, email);
});

test('test leftovers: one database request at a time, and an account that still exists keeps its photo', async () => {
  const { removeTestLeftovers } = require('../changed database script/remove-test-leftovers.cjs');
  let busy = false;
  const deleted = {};
  const run = async value => {
    assert.equal(busy, false, 'a transaction has one connection');
    busy = true;
    await new Promise(setImmediate);
    busy = false;
    return value;
  };
  const model = (name, rows) => ({
    findOne: filter => {
      const chain = { select: () => chain, session: () => chain, lean: () => run(rows.find(row => row.title === filter.title)) };
      return chain;
    },
    find: () => {
      const chain = { select: () => chain, session: () => chain, lean: () => run(rows) };
      return chain;
    },
    countDocuments: filter => ({
      session: () => run(filter.eventRequestId ? rows.filter(row => row.eventRequestId === filter.eventRequestId).length : 1)
    }),
    deleteMany: filter => {
      deleted[name] = filter;
      return run();
    }
  });
  const result = await removeTestLeftovers({
    StudentFeedback: model('feedback', []),
    CirclePass: model('pass', []),
    UniversityContent: model('miu', [{ id: 1796601552385117 }]),
    AccountPhoto: model('photo', [
      { email: 'claude.test@miu.local' },
      { email: 'claude.test.pr@miu.local' },
      { email: 'person@miuegypt.edu.eg' }
    ]),
    StudentAccount: model('student', []),
    ClubAccount: model('club', [{ email: 'claude.test.pr@miu.local' }]),
    session: {},
    ContentRequest: model('request', [
      { id: 1, clubId: 5, title: 'AI & Cloud Hackathon 2026' },
      { id: 2, clubId: 5, title: 'Hackathon registration is open' }
    ]),
    SpeakerInvite: model('invite', []),
    EventRegistration: model('registration', [{ eventRequestId: 1 }]),
    AttendanceRecord: model('attendance', [])
  });
  assert.equal(deleted.request.title, 'Hackathon registration is open');
  assert.deepEqual(result.ask, ['"AI & Cloud Hackathon 2026" was not deleted: people registered or attended']);
  assert.deepEqual(deleted.photo.email.$in, ['claude.test@miu.local']);
  assert.ok(!deleted.pass.eventKey.$in.includes('miu:0:1796601552385117') && deleted.pass.eventKey.$in.length === 2);
});

test('earlier check-ins get the role of who ran the event, only where it is certain', () => {
  const { missedRoles } = require('../changed database script/fix-club-data.cjs');
  const record = (_id, email, extra = {}) => ({
    _id,
    email,
    clubId: 1,
    itemType: 'event',
    eventRequestId: 5,
    attendedAt: '2026-05-01',
    eventParticipation: { role: 'attendee' },
    ...extra
  });
  const account = (email, createdAt, ...roles) => ({
    email,
    createdAt,
    role: roles[0].role,
    clubId: roles[0].clubId,
    roleAssignments: roles
  });
  const found = missedRoles(
    [
      record('task', 'a@m.test'),
      record('old', 'b@m.test', { eventParticipation: undefined }),
      record('later', 'c@m.test'),
      record('two', 'd@m.test'),
      record('other', 'b@m.test', { clubId: 2 }),
      record('saved', 'b@m.test', { eventParticipation: { role: 'usher' } }),
      record('miu', 'a@m.test', { clubId: 0 }),
      record('together', 'b@m.test', { clubId: 3 })
    ],
    [{ memberEmail: 'a@m.test', clubId: 1, itemType: 'event', eventRequestId: 5 }],
    [
      account('b@m.test', '2026-01-01', { role: 'vice_president', clubId: 1 }),
      account('c@m.test', '2026-06-01', { role: 'head', clubId: 1 }),
      account('d@m.test', '2026-01-01', { role: 'head', clubId: 1 }, { role: 'head', clubId: 2 })
    ],
    [
      { id: 2, events: [{ requestId: 5 }] },
      { id: 3, events: [{ requestId: 5, collaboratorIds: [1] }] }
    ]
  );
  assert.deepEqual(found, [
    { _id: 'task', role: 'organizer' },
    { _id: 'old', role: 'vice_president' },
    { _id: 'together', role: 'vice_president' }
  ]);
});

test('a deployment only fills in what is empty: what the university typed stays', async () => {
  const { fillPerson, fillClub } = require('../changed database script/fix-club-data.cjs');
  const known = { name: 'Mona Adel Samir', major: 'Pharmacy', phone: '0100' };
  assert.deepEqual(
    fillPerson({ email: 'mona2401234@miuegypt.edu.eg', name: 'Mona Adel', universityId: '1999/1', major: 'BI', phone: '' }, known),
    { phone: '0100' }
  );
  const typed = {
    email: 'a@miuegypt.edu.eg',
    name: 'Mona Adel',
    universityId: '1',
    major: 'BI',
    phone: '1',
    committee: 'DI',
    position: 'Board'
  };
  const chain = value => {
    const query = {
      select: () => query,
      session: () => query,
      lean: async () => value,
      then: (...done) => Promise.resolve(value).then(...done)
    };
    return query;
  };
  let saved = 0;
  const club = {
    members: 5,
    memberRoster: [{ ...typed }],
    save: async () => {
      saved += 1;
    }
  };
  const models = { Club: { findOne: () => chain(club) }, ClubAccount: { find: () => chain([]) }, Application: { find: () => chain([]) } };
  const result = await fillClub({ ...models, session: {}, clubId: 1, known: new Map([[typed.email, known]]) });
  assert.deepEqual([club.memberRoster, club.members, saved, result.fixed], [[typed], 1, 1, ['number of members: 1 (was 5)']]);
  await fillClub({ ...models, session: {}, clubId: 1 });
  assert.equal(saved, 1, 'nothing to save the second time');
});

test('with --auto only the filling jobs and what the owner made automatic are saved', () => {
  const source = require('node:fs').readFileSync(require.resolve('../changed database script/fix-club-data.cjs'), 'utf8');
  const jobs = source.slice(source.indexOf('const jobs = ['), source.indexOf('let left = 0'));
  assert.deepEqual(
    [...jobs.matchAll(/session =>\s+(\w+)\([^\n]*(?:\n(?! *(?:\[|\.\.\.))[^\n]*)*/g)]
      .filter(([text]) => /\),\s+true\s*\]/.test(text))
      .map(match => match[1]),
    [
      'fillClub',
      'fixStudents',
      'fixAttendance',
      'addSignedCertificate',
      'removePasswords',
      'fixTaglines',
      'fixTexts',
      'resetTestNumbers',
      'removeTestRole',
      'removeOldVisits',
      'removeExpired'
    ]
  );
  assert.match(source, /const saves = apply && \(safe \|\| !auto\)/);
});

test('a deployment adds the leaders who are missing from the members list, but not developers or graduates', async () => {
  const { fillClub } = require('../changed database script/fix-club-data.cjs');
  const chain = value => {
    const query = {
      select: () => query,
      session: () => query,
      lean: async () => value,
      then: (...done) => Promise.resolve(value).then(...done)
    };
    return query;
  };
  const mail = name => `${name}@miuegypt.edu.eg`,
    club = {
      members: 1,
      memberRoster: [{ email: mail('in'), name: 'In Club', committee: 'PR', position: 'Head of PR' }],
      save: async () => {}
    };
  const accounts = [
    { email: mail('in'), role: 'head', clubId: 1, committee: 'PR' },
    { email: mail('media'), role: 'head', clubId: 1, committee: 'Media' },
    { email: mail('grad'), role: 'head', clubId: 1, committee: 'HR' },
    {
      email: mail('dev'),
      role: 'head',
      clubId: 1,
      roleAssignments: [{ role: 'head', clubId: 1, committee: 'IT' }, { role: 'software_development' }]
    }
  ];
  const models = {
    Club: { findOne: () => chain(club), find: () => chain([]) },
    ClubAccount: { find: () => chain(accounts) },
    Application: { find: () => chain([]) },
    StudentAccount: { findOne: () => chain(null) },
    Graduate: { find: () => chain([{ email: mail('grad') }]) }
  };
  const { fixed } = await fillClub({ ...models, session: {}, clubId: 1 });
  assert.deepEqual(
    club.memberRoster.map(item => [item.email, item.position]),
    [
      [mail('in'), 'Head of PR'],
      [mail('media'), 'Head of Media']
    ]
  );
  assert.match(fixed[0], /media@miuegypt\.edu\.eg: is in the members list now, as Head of Media/);
});

test('only a wrong tagline that is still there word for word is corrected, once', async () => {
  const { TAGLINES, fixTaglines } = require('../changed database script/fix-taglines.cjs');
  assert.ok(TAGLINES.every(([, , better]) => better.length <= 140));
  const rows = [
    { id: 6, name: 'ACPC', tagline: TAGLINES[0][1] },
    { id: 3, name: 'CDC', tagline: 'Written by the university' },
    { id: 16, name: 'The Jewellery Makers', tagline: TAGLINES[5][1].replace('Club Our', 'Club\n\nOur') }
  ];
  const Club = {
    find: () => ({ select: () => ({ session: () => ({ lean: async () => rows }) }) }),
    updateOne: async ({ id }, { $set }) =>
      Object.assign(
        rows.find(row => row.id === id),
        $set
      )
  };
  assert.equal((await fixTaglines({ Club })).fixed.length, 2);
  assert.deepEqual(
    rows.map(row => row.tagline),
    [TAGLINES[0][2], 'Written by the university', TAGLINES[5][2]]
  );
  assert.deepEqual((await fixTaglines({ Club })).fixed, []);
});

test('a club text with a mistake is corrected once, and only while it is still there word for word', async () => {
  const { TEXTS, fixTexts } = require('../changed database script/fix-club-texts.cjs');
  for (const fields of Object.values(TEXTS))
    for (const [field, [old, better]] of Object.entries(fields)) {
      assert.ok(old !== better && old === old.replace(/\s+/g, ' ').trim(), old);
      if (field === 'tagline') assert.ok(better.length <= 140);
    }
  const rows = [
    { id: 7, name: 'Tuners', committee: 'Tunners Club', tagline: 'Written by the club' },
    { id: 10, name: 'Gamers Legacy', description: TEXTS['Gamers Legacy'].description[0].replace('do We', 'do\nWe') },
    { id: 99, name: 'New club', tagline: 'Charity club' }
  ];
  const Club = {
    find: () => ({ select: () => ({ session: () => ({ lean: async () => rows }) }) }),
    updateOne: async ({ id }, { $set }) =>
      Object.assign(
        rows.find(row => row.id === id),
        $set
      )
  };
  assert.equal((await fixTexts({ Club })).fixed.length, 2);
  assert.deepEqual(
    [rows[0].committee, rows[0].tagline, rows[1].description, rows[2].tagline],
    ['Tuners Club', 'Written by the club', TEXTS['Gamers Legacy'].description[1], 'Charity club']
  );
  assert.deepEqual((await fixTexts({ Club })).fixed, []);
});

test('numbers from testing go once: views, ratings and quiz results of before the date, never a poll vote or a later one', async () => {
  const { BEFORE, resetTestNumbers } = require('../changed database script/reset-test-numbers.cjs');
  const old = new Date(BEFORE - 1),
    later = new Date(+BEFORE + 1),
    session = {};
  const kept = (row, filter) => !(row.updatedAt < filter.updatedAt.$lt && !(filter.targetKey?.$nin || []).includes(row.targetKey));
  const table = rows => ({
    get rows() {
      return rows;
    },
    countDocuments: filter => ({ session: async () => rows.filter(row => !kept(row, filter)).length }),
    deleteMany: async filter => {
      rows = rows.filter(row => kept(row, filter));
    }
  });
  const StudentFeedback = table([
      { id: 1, targetKey: 'club', updatedAt: old },
      { id: 2, targetKey: 'poll', updatedAt: old },
      { id: 3, targetKey: 'club', updatedAt: later }
    ]),
    QuizSubmission = table([
      { id: 1, updatedAt: old },
      { id: 2, updatedAt: later }
    ]);
  let record = { key: 'view-counts', createdAt: old, views: { clubs: { _1: 177 }, events: { _2_0: 3 } } };
  const SiteSetting = {
    findOne: () => ({ session: () => ({ lean: async () => record }) }),
    updateOne: async (filter, change) => {
      record = { ...record, ...change.$set };
    }
  };
  const UniversityContent = { find: () => ({ select: () => ({ session: () => ({ lean: async () => [{ _id: 'poll' }] }) }) }) };
  const run = async () => (await resetTestNumbers({ SiteSetting, StudentFeedback, QuizSubmission, UniversityContent, session })).fixed;
  assert.deepEqual(await run(), [
    '177 club and 3 event page views are back to 0',
    '1 ratings deleted',
    '1 quiz results with their points deleted'
  ]);
  assert.deepEqual([StudentFeedback.rows.map(row => row.id), QuizSubmission.rows.map(row => row.id)], [[2, 3], [2]]);
  record.views.clubs._1 = 5; // real visitors after it
  assert.deepEqual(await run(), []);
  assert.equal(record.views.clubs._1, 5);
  record = { key: 'view-counts', createdAt: later, views: { clubs: { _1: 9 } } }; // a database that started counting later
  assert.deepEqual(await run(), []);
});

test('the test role goes with its dashboard, and its holder keeps the other roles', async () => {
  const { KEY, removeTestRole } = require('../changed database script/remove-test-role.cjs');
  const run = async (role, account, stages = []) => {
    const query = value => ({
        select() {
          return this;
        },
        session() {
          return this;
        },
        lean: async () => value
      }),
      done = [];
    const models = {
      CustomStaffRole: { findOne: () => query(role), deleteOne: async () => done.push('role') },
      WorkflowDefinition: { find: () => query([{ config: { stages } }]) },
      ClubAccount: {
        find: () => query([account]),
        updateOne: async (_filter, { $set }) => done.push($set.roleAssignments.map(item => item.role))
      }
    };
    return { ...(await removeTestRole({ ...models, session: null })), done };
  };
  const holder = { _id: 1, email: 'x', role: 'dean', roleAssignments: [{ role: 'dean' }, { role: KEY }] };
  assert.deepEqual((await run({ key: KEY }, holder)).done, [['dean'], 'role']);
  assert.deepEqual((await run(null, holder)).done, []);
  assert.deepEqual((await run({ key: KEY }, holder, [{ roles: [KEY] }])).done, []);
  assert.deepEqual((await run({ key: KEY }, { ...holder, role: KEY })).done, []);
});
