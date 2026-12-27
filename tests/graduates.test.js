// Graduate Students: who may open it, what graduation ends and keeps, and certificates that never change once issued.
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { PDFDocument, degrees } = require('pdf-lib');
const { PNG } = require('pngjs');
const { registerGraduates } = require('../services/graduates/graduate-routes');
const { designFromUpload, certificatePdf } = require('../services/graduates/certificate-pdf');
const { defaultFields, layersOf, placeHighlights, placeWords, readFields, readingRuns } = require('../client/lib/certificate-layout.mjs');

// The few queries the feature uses, on plain arrays.
const read = (row, path) => path.split('.').reduce((values, key) => values.flatMap(value => value?.[key] ?? []), [row]);
const matches = (row, filter) =>
  Object.entries(filter).every(([key, want]) => {
    if (key === '$or') return want.some(part => matches(row, part));
    const have = read(row, key).map(String);
    return want?.$in ? want.$in.some(value => have.includes(String(value))) : have.includes(String(want));
  });
let ids = 0;
function store(rows = [], defaults = {}) {
  const query = (pick, live) => {
    const chain = {
      select: () => chain,
      session: () => chain,
      sort: () => chain,
      lean: async () => structuredClone(pick()),
      then: (ok, bad) => Promise.resolve(live()).then(ok, bad)
    };
    return chain;
  };
  const save = row => Object.assign(row, { save: async () => row });
  const plain = row => {
    const { save: _save, toObject: _toObject, ...data } = row;
    return data;
  };
  const add = data => {
    const row = { _id: (++ids).toString(16).padStart(24, '0'), createdAt: new Date(ids), ...defaults, ...data };
    row.toObject = () => plain(row);
    rows.push(row);
    return row;
  };
  const change = async (filter, update, many) => {
    for (const row of rows.filter(item => matches(item, filter)).slice(0, many ? undefined : 1)) {
      Object.assign(row, update.$set);
      for (const key of Object.keys(update.$unset || {})) delete row[key];
    }
  };
  return {
    rows,
    find: filter =>
      query(
        () => rows.filter(row => matches(row, filter)).map(plain),
        () => rows.filter(row => matches(row, filter)).map(save)
      ),
    findOne: filter =>
      query(
        () => {
          const row = rows.find(item => matches(item, filter));
          return row ? plain(row) : null;
        },
        () => {
          const row = rows.find(item => matches(item, filter));
          return row ? save(row) : null;
        }
      ),
    create: async data => (Array.isArray(data) ? data.map(add) : add(data)),
    updateMany: (filter, update) => change(filter, update, true),
    updateOne: (filter, update) => change(filter, update, false),
    findOneAndUpdate: (filter, update) => ({
      lean: async () => {
        await change(filter, update, false);
        const row = rows.find(item => matches(item, filter));
        return row ? plain(row) : null;
      }
    }),
    deleteOne: async filter => {
      const at = rows.findIndex(row => matches(row, filter));
      if (at >= 0) rows.splice(at, 1);
      return { deletedCount: at < 0 ? 0 : 1 };
    }
  };
}

const email = 'nour2100001@miuegypt.edu.eg',
  studentId = 'a'.repeat(24);
const checkIn = (id, extra = {}) => ({
  _id: String(id),
  clubId: 1,
  itemType: 'event',
  eventRequestId: id,
  eventTitle: `Event ${id}`,
  eventDate: '2026-03-01',
  name: 'Nour',
  email,
  approvalStatus: 'approved',
  attendedAt: new Date('2026-03-01T10:00:00Z'),
  ...extra
});
async function site(t, role = 'pr', change = () => {}, extra = {}) {
  const models = {
    Graduate: store(),
    GraduateCertificate: store(),
    CertificateFile: store(),
    CertificateTemplate: store([], { active: false }),
    UniversityContent: store(),
    StudentAccount: store([{ _id: studentId, email, name: 'Nour Hassan', universityId: '2021/00001', major: 'Computer Science' }]),
    Club: store([
      {
        id: 1,
        name: 'Robotics',
        members: 2,
        memberRoster: [
          { id: 'm1', name: 'Nour', email, committee: 'PR', position: 'Head' },
          { id: 'm2', name: 'Ali', email: 'ali@miuegypt.edu.eg' }
        ],
        removedMembers: [],
        events: []
      }
    ]),
    Application: store([
      { id: 9, clubId: 2, email, studentName: 'Nour', status: 'removed', committee: 'IT', createdAt: new Date('2025-01-01') },
      { id: 10, clubId: 3, email, studentName: 'Nour', status: 'pending', studentClubKey: 'key', committee: 'PR' },
      { id: 11, clubId: 3, email: 'ali@miuegypt.edu.eg', studentName: 'Ali', status: 'pending', committee: 'PR' }
    ]),
    AuditLog: store(),
    ClubAccount: store([{ email, role: 'english', clubId: 0, committee: '', assignedClubIds: [], roleAssignments: [] }]),
    AttendanceAssignment: store([
      { _id: 't1', memberEmail: email, eventDate: '2020-01-01' },
      { _id: 't2', memberEmail: email, eventDate: '2999-01-01' },
      { _id: 't3', memberEmail: 'ali@miuegypt.edu.eg', eventDate: '2999-01-01' }
    ]),
    AttendanceRecord: store([
      checkIn(1),
      checkIn(2, { email: 'old@miuegypt.edu.eg', studentAccountId: studentId }),
      checkIn(3, { approvalStatus: 'rejected' }),
      checkIn(4, { email: 'ali@miuegypt.edu.eg' })
    ])
  };
  change(models);
  const who = { role },
    app = express();
  app.use(express.json());
  const readSource = registerGraduates(app, {
    sourceEnv: {},
    ...models,
    isActivityEnded: date => date < '2026-01-01',
    databaseReady: () => true,
    sameOrigin: req => !req.headers.origin,
    inTransaction: work => work({}),
    recordClosedStaffAccount: async () => {},
    getAccount: async () => (who.role && who.role !== 'admin' ? { role: who.role, email: `${who.role}@miuegypt.edu.eg` } : null),
    isAdmin: async () => who.role === 'admin',
    ...extra
  });
  const server = app.listen(0);
  t.after(() => server.close());
  const call = async (method, path, body, type = 'application/json') => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/graduates${path}`, {
      method,
      headers: body ? { 'Content-Type': type } : {},
      body: body && (type === 'application/json' ? JSON.stringify(body) : body)
    });
    const bytes = Buffer.from(await response.arrayBuffer());
    return { status: response.status, bytes, body: response.headers.get('content-type')?.includes('json') ? JSON.parse(bytes) : null };
  };
  return { models, who, call, readSource, url: `http://127.0.0.1:${server.address().port}` };
}
async function pdfDesign(width = 842, height = 595, rotate = 0) {
  const pdf = await PDFDocument.create(),
    page = pdf.addPage([width, height]);
  page.drawText('CERTIFICATE', { x: 50, y: 50 });
  page.setRotation(degrees(rotate));
  return Buffer.from(await pdf.save());
}

test('only Admin, PR and Dean reach any address of the page', async t => {
  const { who, call } = await site(t);
  const addresses = [
    ['GET', ''],
    ['POST', ''],
    ['GET', '/students'],
    ['GET', '/templates'],
    ['POST', '/templates'],
    ['POST', '/templates/miu'],
    ['GET', '/templates/x/blank'],
    ['PUT', '/templates/x'],
    ['GET', '/templates/x/file'],
    ['GET', '/x'],
    ['GET', '/x/certificate-preview'],
    ['POST', '/x/certificates'],
    ['GET', '/certificates/x/file'],
    ['POST', '/certificates/x/email'],
    ['POST', '/images'],
    ['GET', '/images/x'],
    ['DELETE', '/x']
  ];
  for (const [role, status] of [
    ['president', 403],
    ['vice_president', 403],
    ['head', 403],
    ['supervisor', 403],
    ['english', 403],
    ['security', 403],
    ['sso', 403],
    ['', 401]
  ]) {
    who.role = role;
    for (const [method, path] of addresses)
      assert.equal((await call(method, path, method === 'GET' ? undefined : {})).status, status, `${role} ${method} ${path}`);
  }
  for (const role of ['admin', 'pr', 'dean']) {
    who.role = role;
    assert.equal((await call('GET', '')).status, 200, role);
  }
});

test('students to graduate come once each, with their major and the batch of their MIU ID', async t => {
  const { call } = await site(t, 'pr', models =>
    models.StudentAccount.rows.push({ _id: 'b'.repeat(24), email: 'lina@x.test', name: 'Lina', universityId: '', major: 'Space Studies' })
  );
  const { majors, students } = (await call('GET', '/students')).body;
  assert.equal(majors.length, 11, 'every major of the university, also without students');
  assert.deepEqual(
    students.map(({ name, major, typedMajor, batch }) => [name, major, typedMajor, batch]),
    [
      ['Ali', 'Other or no major recorded', '', ''],
      ['Lina', 'Other or no major recorded', 'Space Studies', ''],
      ['Nour Hassan', 'Faculty of Computer Science', '', '2021']
    ]
  );
});

test("the university's system graduates students by itself, only with its key", async t => {
  const key = 'k'.repeat(40),
    cache = [];
  let set = key;
  const { models, call, who, url } = await site(t, '', withRoles, {
    syncKey: () => set,
    afterGraduation: async address => {
      cache.push(address);
    },
    // Like the real one: an error puts everything back.
    inTransaction: async work => {
      const saved = Object.values(models).map(model => [model.rows, structuredClone(plainRows(model))]);
      try {
        return await work({});
      } catch (error) {
        for (const [rows, before] of saved) rows.splice(0, rows.length, ...before);
        throw error;
      }
    }
  });
  const send = async (body, bearer = key) => {
    const response = await fetch(`${url}/api/integrations/graduates`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(bearer && { Authorization: `Bearer ${bearer}` }) },
      body: JSON.stringify(body)
    });
    return [response.status, await response.json()];
  };
  const results = async (body, bearer) => (await send(body, bearer))[1].results.map(item => item.result);
  const students = [{ email: email.toUpperCase() }];
  for (const wrong of ['', 'x'.repeat(40)]) assert.equal((await send({ students }, wrong))[0], 401);
  for (const none of ['', 'short']) {
    set = none;
    assert.equal((await send({ students }, none))[0], 503, 'off without a proper key');
  }
  set = key;
  for (const body of [{}, { students: [] }, { students: Array(501).fill({ email }) }]) assert.equal((await send(body))[0], 400);

  assert.deepEqual(await results({ students, check: true }), ['would_graduate']);
  assert.deepEqual([models.Graduate.rows.length, models.ClubAccount.rows.length, cache], [0, 1, []], 'a trial changes nothing');

  assert.deepEqual(
    await results({ students: [...students, { email: 'nobody@miuegypt.edu.eg' }, { email: 'no address' }, null, ...students] }),
    ['graduated', 'not_found', 'invalid', 'invalid', 'already_graduated']
  );
  assert.equal(models.ClubAccount.rows.length, 0, 'the club roles are gone');
  assert.deepEqual(
    models.Club.rows[0].memberRoster.map(member => member.id),
    ['m2']
  );
  assert.deepEqual(cache, [email]);
  assert.deepEqual(
    models.AuditLog.rows.map(row => [row.actorEmail, row.action]),
    [['University system', 'graduated_by_university']]
  );

  who.role = 'pr';
  const [{ id }] = (await call('GET', '')).body.graduates;
  assert.equal((await call('GET', `/${id}`)).body.graduatedBy, 'University system');
  assert.equal((await call('DELETE', `/${id}`)).status, 200);
  const on = days => new Date(Date.now() + days * 86400000).toISOString();
  assert.deepEqual(
    await results({ students: [{ email }, { email, graduationDate: on(-1) }, { email, graduationDate: 'soon' }] }),
    Array(3).fill('undone_by_staff')
  );
  assert.deepEqual(await results({ students: [{ email, graduationDate: on(1) }] }), ['graduated'], 'a later graduation counts');
});

test('the news is understood however their system writes it', async t => {
  const key = 'k'.repeat(40),
    sent = async (body, headers = { 'X-Api-Key': key }) => {
      const { url, models } = await site(t, '', withRoles, { syncKey: () => key });
      const response = await fetch(`${url}/api/integrations/graduates`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body)
      });
      return [(await response.json()).results?.map(item => item.result), models.Graduate.rows.map(row => row.email)];
    };
  for (const body of [
    [email],
    { Email: email },
    { data: { items: [{ student_email: email, AcademicStatus: 'Graduated' }] } },
    { StudentCode: '2021/00001' },
    [{ Email: 'nour@alumni.test', StudentID: '2021/00001', Status: 'Alumni' }],
    [{ mail: email, IsGraduated: 1 }],
    [{ email, status: 'خريج' }]
  ])
    assert.deepEqual(await sent(body), [['graduated'], [email]], JSON.stringify(body));
  for (const status of ['Enrolled', 'Graduating', 'Not graduated', '', null, false, 0])
    assert.deepEqual(await sent([{ email, status }]), [['not_a_graduate'], []], String(status));
  assert.deepEqual(await sent([{ StudentCode: '1999/99999' }]), [['not_found'], []]);
});

test('this site reads the graduates from their address, and stops when the answer cannot be right', async t => {
  let answer = [{ Email: email, Status: 'Enrolled' }],
    asked;
  const theirs = express()
    .get('/graduates', (req, res) => {
      asked = req.get('authorization');
      res.json(answer);
    })
    .listen(0);
  t.after(() => theirs.close());
  const env = { GRADUATES_SOURCE_URL: `http://127.0.0.1:${theirs.address().port}/graduates`, GRADUATES_SOURCE_KEY: 'their-key' };
  t.mock.method(console, 'log', () => {});
  const errors = t.mock.method(console, 'error', () => {}),
    said = () => errors.mock.calls.map(call => call.arguments.join(' ')).join();
  const { models, readSource } = await site(t, '', withRoles, { sourceEnv: env });
  await readSource();
  assert.deepEqual([asked, models.Graduate.rows.length], ['Bearer their-key', 0]);
  answer = [{ Email: email }];
  await readSource();
  assert.equal(models.Graduate.rows.length, 0, 'a list that does not say who graduated is not a list of graduates');
  const crowd = Array.from({ length: 30 }, (_, index) => `s${index}@x.test`);
  models.StudentAccount.rows.push(...crowd.map(address => ({ _id: address, email: address, name: address })));
  answer = crowd.map(address => ({ Email: address, Status: 'Graduated' }));
  await readSource();
  assert.equal(models.Graduate.rows.length, 0);
  assert.match(said(), /30 of 31 students would graduate at once/);
  answer = {
    data: [
      { Email: email, Status: 'Graduated' },
      { Email: 'stranger@x.test', Status: 'Graduated' }
    ]
  };
  await readSource();
  await readSource();
  assert.deepEqual(
    models.Graduate.rows.map(row => row.email),
    [email]
  );
  assert.equal((await site(t)).readSource, null, 'off without its settings');
});

test('someone with a club role and no other record can graduate too', async t => {
  const boss = 'boss@miuegypt.edu.eg',
    { models, call } = await site(t, 'pr', models => models.ClubAccount.rows.push(accountOf(boss, role('president', 1))));
  assert.equal((await call('POST', '', { email: boss })).status, 201);
  assert.equal(
    models.ClubAccount.rows.some(account => account.email === boss),
    false
  );
});

test('graduation ends the membership and keeps the account, the history and every check-in', async t => {
  const { models, call } = await site(t);
  const attendance = structuredClone(models.AttendanceRecord.rows),
    account = structuredClone(models.StudentAccount.rows);
  const { status, body } = await call('POST', '', { email: ` ${email.toUpperCase()} ` });
  assert.equal(status, 201);
  const [club] = models.Club.rows;
  assert.deepEqual(
    club.memberRoster.map(member => member.id),
    ['m2']
  );
  assert.equal(club.members, 1);
  assert.equal(club.removedMembers[0].email, email);
  assert.equal(club.removedMembers[0].source, 'graduated');
  assert.deepEqual(models.AttendanceRecord.rows, attendance);
  assert.deepEqual(models.StudentAccount.rows, account);
  assert.deepEqual(
    models.AttendanceAssignment.rows.map(task => task._id),
    ['t1', 't3'],
    'only their task for a coming event ends'
  );
  assert.deepEqual(
    models.Application.rows.map(item => [item.id, item.status, item.studentClubKey]),
    [
      [9, 'removed', undefined],
      [10, 'removed', undefined],
      [11, 'pending', undefined]
    ],
    'only their waiting application closes'
  );
  assert.equal(models.ClubAccount.rows[0].role, 'english', 'a role outside the clubs is not touched');

  const { body: person } = await call('GET', `/${body.id}`);
  assert.equal(person.activities, 2, 'the linked check-in under an old address counts, the rejected one does not');
  assert.deepEqual(person.events.map(event => event.title).sort(), ['Event 1', 'Event 2']);
  assert.deepEqual(person.memberships.map(row => [row.club, row.committee, row.current]).sort(), [
    ['Club 2', 'IT', false],
    ['Robotics', 'PR', false]
  ]);
  assert.equal((await call('POST', '', { email })).status, 409);
  assert.equal((await call('POST', '', { email: 'nobody@miuegypt.edu.eg' })).status, 404);
  assert.deepEqual(
    (await call('GET', '/students')).body.students.map(person => person.name),
    ['Ali'],
    'a graduate is not offered again'
  );
});

// Nour leads the PR committee of Robotics with an extra permission, is vice president of Music, and is in Chess through an application.
const role = (name, clubId, committee = '', extra = {}) => ({ role: name, clubId, assignedClubIds: [], committee, ...extra });
const accountOf = (address, ...roles) => ({
  _id: `account of ${address}`,
  createdAt: new Date(1),
  email: address,
  ...roles[0],
  roleAssignments: roles,
  salt: 's',
  passwordHash: `hash of ${address}`,
  sessionVersion: 4
});
function withRoles(models) {
  models.Club.rows.push(
    { id: 2, name: 'Music', members: 0, memberRoster: [], removedMembers: [] },
    { id: 3, name: 'Chess', members: 1, memberRoster: [], removedMembers: [] }
  );
  models.Application.rows.push({
    id: 12,
    clubId: 3,
    email,
    studentName: 'Nour',
    status: 'accepted',
    studentClubKey: 'chess',
    committee: 'Events',
    memberPosition: 'Member'
  });
  models.Club.rows.push({ id: 9, name: 'Drama', memberRoster: [], removedMembers: [] });
  models.Application.rows.find(item => item.id === 10).clubId = 9;
  Object.assign(models.Club.rows[0].memberRoster[0], { position: 'Head of PR', phone: '010', interviewNotes: 'Good' });
  Object.assign(models.AttendanceAssignment.rows[1], {
    createdAt: new Date(1),
    clubId: 1,
    itemType: 'event',
    eventRequestId: 50,
    eventTitle: 'Future Day'
  });
  models.ClubAccount.rows.splice(0, 1, accountOf(email, role('head', 1, 'PR', { permissions: ['members'] }), role('vice_president', 2)));
}
const plainRows = model =>
  model.rows.map(({ save, toObject, ...row }) => row).sort((a, b) => String(a.id ?? a._id).localeCompare(String(b.id ?? b._id)));

for (const staff of ['admin', 'pr', 'dean'])
  test(`undo by ${staff}: everything the graduation ended comes back as it was`, async t => {
    const { models, who, call } = await site(t, 'pr', withRoles);
    const watched = [models.Application, models.AttendanceAssignment, models.AttendanceRecord, models.StudentAccount],
      rest = () => structuredClone(watched.map(plainRows));
    const before = rest(),
      roster = structuredClone(models.Club.rows[0].memberRoster),
      account = structuredClone(plainRows(models.ClubAccount)[0]);
    const {
      body: { id }
    } = await call('POST', '', { email });
    assert.equal(models.ClubAccount.rows.length, 0, 'their club account closed');
    const first = (await call('POST', '/templates?name=one.pdf', await pdfDesign(), 'application/pdf')).body.template;
    await call('PUT', `/templates/${first.id}`, { fields: first.fields });
    await call('POST', `/${id}/certificates`, {});
    const seen = await call('GET', `/${id}`);
    assert.deepEqual(seen.body.returns, [
      'Head · PR · Robotics',
      'Vice President · Music',
      'Member of Robotics · PR · Head of PR',
      'Member of Chess · Events · Member',
      'Application to Drama',
      'Attendance task for Future Day'
    ]);
    assert.equal(JSON.stringify([seen.body, (await call('GET', '')).body]).includes('hash of'), false, 'the snapshot stays on the server');

    for (const other of ['president', 'head', 'english']) {
      who.role = other;
      assert.equal((await call('DELETE', `/${id}`)).status, 403, other);
    }
    who.role = staff;
    const undone = await call('DELETE', `/${id}`);
    assert.deepEqual([undone.status, undone.body], [200, { name: 'Nour Hassan', notes: [] }]);
    assert.deepEqual(rest(), before);
    const [club, , chess] = models.Club.rows,
      byId = rows => [...rows].sort((a, b) => a.id.localeCompare(b.id));
    assert.deepEqual([byId(club.memberRoster), club.members, chess.members], [byId(roster), 2, 1]);
    assert.ok(club.removedMembers[0].restoredAt, 'the record of the removal stays');
    const { sessionVersion, ...opened } = plainRows(models.ClubAccount)[0],
      { sessionVersion: old, ...closed } = account;
    assert.deepEqual([opened, sessionVersion], [closed, old + 1], 'the same account with its permissions; old sessions stay closed');
    assert.deepEqual(
      models.AuditLog.rows.map(entry => [entry.action, entry.actorRole, entry.targetId, entry.targetName]),
      [['graduation_undone', staff, id, 'Nour Hassan']]
    );
    assert.equal(models.Graduate.rows[0].snapshot, undefined);

    assert.deepEqual((await call('GET', '')).body.graduates, []);
    assert.equal((await call('GET', `/${id}`)).status, 404);
    assert.equal((await call('DELETE', `/${id}`)).status, 404);
    assert.equal(
      (await call('GET', '/students')).body.students.filter(person => person.email === email).length,
      1,
      'they can be marked again'
    );
    const again = await call('POST', '', { email });
    assert.equal(again.status, 201);
    const person = (await call('GET', `/${again.body.id}`)).body;
    assert.equal(person.certificates.length, 1, 'their certificates are listed again');
    assert.deepEqual(
      person.memberships.map(row => row.club).sort(),
      ['Chess', 'Music', 'Robotics'],
      'the undone removal is not told twice'
    );
  });

test('undo refuses and changes nothing when a role was given to someone else', async t => {
  const { models, call } = await site(t, 'admin', withRoles);
  const {
    body: { id }
  } = await call('POST', '', { email });
  models.ClubAccount.rows.push(accountOf('ali@miuegypt.edu.eg', role('head', 1, 'PR')));
  const state = () => structuredClone(Object.values(models).map(plainRows)),
    before = state();
  const { status, body } = await call('DELETE', `/${id}`);
  assert.equal(status, 409);
  assert.match(body.message, /Nothing was changed.*PR in Robotics has a new head \(ali@/);
  assert.deepEqual(state(), before);
  models.ClubAccount.rows.length = 0;
  models.ClubAccount.rows.push(accountOf(email, role('pr', 0)));
  models.AttendanceAssignment.rows.push({
    _id: 't9',
    memberEmail: 'ali@miuegypt.edu.eg',
    eventDate: '2999-01-01',
    clubId: 1,
    itemType: 'event',
    eventRequestId: 50
  });
  const undone = await call('DELETE', `/${id}`);
  assert.equal(undone.status, 200);
  assert.deepEqual(undone.body.notes, []);
  assert.deepEqual(
    models.AttendanceAssignment.rows
      .filter(task => task.eventRequestId === 50)
      .map(task => task.memberEmail)
      .sort(),
    ['ali@miuegypt.edu.eg', email],
    'both keep their task at the same event'
  );
  assert.deepEqual(
    models.ClubAccount.rows[0].roleAssignments.map(item => item.role),
    ['head', 'vice_president', 'pr'],
    'a staff role they got meanwhile stays'
  );
});

test('a graduation from before snapshots is undone from its own records', async t => {
  const { models, call } = await site(t, 'admin', withRoles);
  const {
    body: { id }
  } = await call('POST', '', { email });
  delete models.Graduate.rows[0].snapshot;
  assert.equal((await call('GET', `/${id}`)).body.complete, false);
  assert.equal((await call('DELETE', `/${id}`)).status, 200);
  assert.deepEqual(
    models.ClubAccount.rows[0].roleAssignments.map(item => [item.role, item.clubId, item.committee]),
    [
      ['head', 1, 'PR'],
      ['vice_president', 2, '']
    ]
  );
  assert.deepEqual(models.Club.rows[0].memberRoster.map(member => [member.id, member.position]).sort(), [
    ['m1', 'Head of PR'],
    ['m2', undefined]
  ]);
  assert.deepEqual(
    models.Application.rows.map(item => [item.id, item.status]),
    [
      [9, 'removed'],
      [10, 'pending'],
      [11, 'pending'],
      [12, 'accepted']
    ]
  );
});

test('majors and batches come from the student records', async t => {
  const { models, call } = await site(t);
  models.StudentAccount.rows.push(
    { email: 'x2300002@miuegypt.edu.eg', name: 'X', major: 'pharmacy' },
    { email: 'y@miuegypt.edu.eg', name: 'Y', major: 'Robotics Club' }
  );
  await call('POST', '', { email });
  const { graduates, majors } = (await call('GET', '')).body;
  assert.deepEqual(majors, [
    { name: 'Faculty of Computer Science', batches: ['2021'] },
    { name: 'Faculty of Pharmacy', batches: ['2023'] }
  ]);
  assert.deepEqual([graduates[0].major, graduates[0].batch], ['Faculty of Computer Science', '2021']);
});

test('a new design leaves earlier certificates byte for byte the same', async t => {
  const { call, models } = await site(t, 'dean');
  const {
    body: { id }
  } = await call('POST', '', { email });
  assert.equal((await call('POST', `/${id}/certificates`, {})).status, 409, 'no active design yet');
  const design = await pdfDesign();
  const first = (await call('POST', '/templates?name=one.pdf', design, 'application/pdf')).body.template;
  assert.deepEqual((await call('GET', `/templates/${first.id}/file`)).bytes, design, 'the uploaded PDF is kept as it is');
  assert.equal(
    (await call('PUT', `/templates/${first.id}`, { fields: { layers: first.fields.layers.slice(1) } })).status,
    400,
    'the name is always printed'
  );
  assert.equal((await call('PUT', `/templates/${first.id}`, { fields: first.fields })).body.template.active, true);
  const issued = (await call('POST', `/${id}/certificates`, {})).body.certificate;
  assert.deepEqual([issued.studentName, issued.activityCount, issued.issuedBy], ['Nour Hassan', 2, 'dean@miuegypt.edu.eg']);
  const before = (await call('GET', `/certificates/${issued.id}/file`)).bytes;
  assert.deepEqual(before, (await call('GET', `/${id}/certificate-preview`)).bytes, 'the preview is the certificate');

  await call('PUT', `/templates/${first.id}`, { fields: { layers: first.fields.layers.map(layer => ({ ...layer, x: 0.2 })) } });
  const second = (await call('POST', '/templates?name=two.pdf', await pdfDesign(595, 842), 'application/pdf')).body.template;
  await call('PUT', `/templates/${second.id}`, { fields: second.fields });
  models.StudentAccount.rows[0].name = 'Another Name';
  models.AttendanceRecord.rows.push(checkIn(8));
  assert.deepEqual((await call('GET', `/certificates/${issued.id}/file`)).bytes, before);
  assert.equal((await call('GET', '/templates')).body.templates.filter(item => item.active).length, 1);
  const repeated = await call('POST', `/${id}/certificates`, {});
  assert.deepEqual(
    [repeated.status, /already received a certificate/.test(repeated.body.message), (await call('GET', '')).body.graduates[0].certificates],
    [409, true, 1],
    'not twice by mistake'
  );
  assert.equal((await call('POST', `/${id}/certificates`, { again: true })).status, 201);
  assert.deepEqual((await call('GET', `/${id}`)).body.certificates.map(item => item.activityCount).sort(), [2, 3]);

  const again = (await call('POST', '/templates?name=ONE.pdf', design, 'application/pdf')).body.template,
    rename = (id, name) => call('PATCH', `/templates/${id}`, { name });
  assert.equal(again.fileName, 'ONE.pdf (2)', 'two designs never share a name');
  assert.equal((await rename(again.id, ' one.PDF ')).status, 409);
  assert.equal((await rename(again.id, '  ')).status, 400);
  assert.equal((await rename(again.id, ' Graduation 2026 ')).body.template.fileName, 'Graduation 2026');
  await call('DELETE', `/templates/${again.id}`);
  assert.deepEqual(
    (await call('GET', '/templates')).body.templates.find(item => item.id === first.id).original,
    first.fields,
    'Reset brings back the design as it was added'
  );
  assert.equal((await call('DELETE', `/templates/${second.id}`)).status, 409, 'the design in use stays');
  assert.equal((await call('DELETE', `/templates/${first.id}`)).status, 200);
  assert.deepEqual(
    (await call('GET', '/templates')).body.templates.map(item => item.id),
    [second.id]
  );
  assert.deepEqual((await call('GET', `/certificates/${issued.id}/file`)).bytes, before, 'a certificate outlives its deleted design');
  assert.equal((await call('DELETE', `/templates/${first.id}`)).status, 404);
});

test('the MIU design prints the faculty, the date, what was organized and a place in the top 3, and an issued one keeps them', async t => {
  const others = [1, 2, 3].map(at => ({ address: `s${at}@miuegypt.edu.eg` }));
  const { call, models } = await site(t, 'dean', store =>
    Object.assign(store.AttendanceRecord.rows[0], { eventParticipation: { role: 'organizer' } })
  );
  const {
    body: { id }
  } = await call('POST', '', { email });
  const {
    status,
    body: { template }
  } = await call('POST', '/templates/miu', {});
  assert.deepEqual([status, template.active, template.page], [201, false, { width: 842, height: 595 }]);
  assert.deepEqual(readFields(template.fields), template.fields, 'its own places can be saved');
  assert.equal((await call('PUT', `/templates/${template.id}`, { fields: template.fields })).status, 200);
  await call('POST', `/${id}/certificates`, {});
  const saved = models.GraduateCertificate.rows[0],
    open = async () => (await call('GET', `/certificates/${saved._id}/file`)).bytes;
  assert.deepEqual(saved.facts, { faculty: 'Faculty of Computer Science', organized: 1, rank: 1 });
  const issued = await open();
  assert.deepEqual(issued, (await call('GET', `/${id}/certificate-preview`)).bytes, 'the preview is the certificate');
  const rankWith = async count => {
    for (const { address } of others)
      for (let at = 0; at < count; at++) models.AttendanceRecord.rows.push(checkIn(100 + at, { _id: address + at, email: address }));
    await call('POST', `/${id}/certificates`, { again: true });
    return models.GraduateCertificate.rows.at(-1).facts.rank;
  };
  assert.equal(await rankWith(2), 0, 'four students share the first place, so there is no top 3');
  others.length = 1;
  models.AttendanceRecord.rows.splice(
    4,
    Infinity,
    checkIn(100, { email: others[0].address }),
    checkIn(101, { email: others[0].address }),
    checkIn(102, { email: others[0].address })
  );
  assert.equal(await rankWith(0), 2);
  models.StudentAccount.rows[0].major = 'Pharmacy';
  assert.deepEqual(await open(), issued);
});

test('a graduate who held the scanner is an organizer, without the clubs of the people they scanned', async t => {
  const scanned = {
    email: 'ali@miuegypt.edu.eg',
    memberClubNames: ['Chess'],
    reverseAttendance: { scannedBy: email, scannedByRole: 'student' }
  };
  const { call } = await site(t, 'dean', store =>
    store.AttendanceRecord.rows.push(checkIn(7, scanned), checkIn(8, { eventParticipation: { role: 'vice_president' } }))
  );
  const {
    body: { id }
  } = await call('POST', '', { email });
  const { body } = await call('GET', `/${id}`),
    roleOf = title => body.events.find(event => event.title === title)?.role;
  assert.deepEqual([body.activities, roleOf('Event 7'), roleOf('Event 8')], [4, 'Organizer', 'Vice President']);
  assert.equal(
    body.memberships.some(row => row.club === 'Chess'),
    false
  );
  assert.equal((await call('GET', '')).body.graduates[0].activities, 4, 'the list says the same');
  const {
    body: { template }
  } = await call('POST', '/templates/miu', {});
  await call('PUT', `/templates/${template.id}`, { fields: template.fields });
  assert.equal((await call('POST', `/${id}/certificates`, {})).body.certificate.activityCount, 4);
});

test('a signed copy of the template keeps the places of the student facts, and every student gets their own', async t => {
  const second = 'ali@miuegypt.edu.eg',
    { call, models } = await site(t, 'dean', store =>
      store.StudentAccount.rows.push({
        _id: 'c'.repeat(24),
        email: second,
        name: 'Ali Omar',
        universityId: '2022/00002',
        major: 'Pharmacy'
      })
    );
  const { template } = (await call('POST', '/templates/miu', {})).body,
    facts = template.fields.layers.filter(layer => ['name', 'faculty', 'highlights', 'date'].includes(layer.type));
  const blank = await call('GET', `/templates/${template.id}/blank`);
  assert.equal((await PDFDocument.load(blank.bytes)).getPageCount(), 1);
  const signed = (await call('POST', `/templates?name=signed.pdf&from=${template.id}`, blank.bytes, 'application/pdf')).body.template;
  assert.deepEqual(signed.fields.layers, facts, 'nothing is printed twice');
  const scan = await call(
    'POST',
    `/templates?name=scan.png&from=${template.id}`,
    PNG.sync.write(new PNG({ width: 1414, height: 1000 })),
    'image/png'
  );
  assert.deepEqual(
    [Math.round(scan.body.template.page.width), Math.round(scan.body.template.page.height), scan.body.template.fields.layers],
    [842, 595, facts],
    'a scan has the size of the page'
  );
  const large = (await call('POST', `/templates?name=a3.pdf&from=${template.id}`, await pdfDesign(1684, 1190), 'application/pdf')).body
    .template;
  assert.deepEqual(
    large.fields.layers.map(layer => layer.size),
    facts.map(layer => layer.size * 2)
  );
  assert.equal(
    (await call('POST', `/templates?name=turned.pdf&from=${template.id}`, await pdfDesign(595, 842), 'application/pdf')).status,
    422
  );
  assert.equal((await call('PUT', `/templates/${signed.id}`, { fields: signed.fields })).status, 200);
  const files = [];
  for (const address of [email, second]) {
    const { id } = (await call('POST', '', { email: address })).body;
    await call('POST', `/${id}/certificates`, {});
    files.push((await call('GET', `/${id}/certificate-preview`)).bytes);
  }
  assert.deepEqual(
    models.GraduateCertificate.rows.map(row => [row.studentName, row.activityCount, row.facts]),
    [
      ['Nour Hassan', 2, { faculty: 'Faculty of Computer Science', organized: 0, rank: 1 }],
      ['Ali Omar', 1, { faculty: 'Faculty of Pharmacy', organized: 0, rank: 2 }]
    ]
  );
  assert.notDeepEqual(files[0], files[1]);
});

test('the boxes show only what the student has, around their middle and inside the page', () => {
  const old = {
    name: { x: 0.1, y: 0.2, size: 9, color: '#000000', align: 'left' },
    count: { x: 0.5, y: 0.6, size: 9, color: '#000000', align: 'left' },
    texts: [{ text: 'a' }],
    images: [{ fileId: 'b' }]
  };
  assert.deepEqual(
    layersOf(old).map(layer => layer.type),
    ['image', 'text', 'name', 'count'],
    'certificates from before layers open as they were'
  );
  const field = { x: 0.5, y: 0.5, size: 20, color: '#8e1b2c', align: 'center' },
    page = { width: 842, height: 595 };
  const boxes = (facts, size = 20) => placeHighlights({ ...field, size }, page, facts, (text, value) => text.length * value * 0.5);
  const words = facts => boxes(facts).items.map(item => item.texts.map(text => text.text).join(' '));
  assert.deepEqual(words({ count: 27, organized: 4, rank: 3 }), ['27 Events Attended', '4 Events Organized', '3rd Rank']);
  assert.deepEqual(words({ count: 1, organized: 0, rank: 0 }), ['1 Event Attended']);
  assert.deepEqual(words({ count: 9, organized: 1, rank: 4 }), ['9 Events Attended', '1 Event Organized']);
  assert.deepEqual(words({ count: 0, organized: 0, rank: 0 }), []);
  for (const facts of [{ count: 5 }, { count: 5, organized: 1, rank: 2 }])
    for (const size of [20, 400]) {
      const { left, width } = boxes(facts, size).box;
      assert.ok(Math.abs(left + width / 2 - 421) < 0.01 && left > 42);
    }
  // stacked: icon, number and label share one middle, each under the other, and saving keeps it.
  const half = text => text.left + text.text.length * text.size * 0.25;
  const { box, items } = placeHighlights(
    { ...field, stacked: true },
    page,
    { count: 27, organized: 4, rank: 1 },
    (text, value) => text.length * value * 0.5
  );
  for (const {
    icon,
    texts: [number, label]
  } of items) {
    const middle = icon.left + 12 * icon.scale;
    assert.ok(Math.abs(half(number) - middle) < 0.01 && Math.abs(half(label) - middle) < 0.01);
    assert.ok(
      icon.top >= box.top &&
        icon.top + 24 * icon.scale < number.baseline - number.size * 0.7 &&
        number.baseline < label.baseline - label.size * 0.7 &&
        label.baseline < box.top + box.height
    );
  }
  const saved = layer =>
    readFields({
      layers: [
        { type: 'name', ...field, weight: 'bold' },
        { type: 'highlights', ...field, ...layer }
      ]
    }).layers[1].stacked;
  assert.deepEqual([saved({ stacked: true }), saved({})], [true, undefined]);
});

test('a certificate keeps the size, rotation and single page of the design', async () => {
  for (const rotate of [0, 90, 180, 270]) {
    const design = await designFromUpload(await pdfDesign(600, 400, rotate));
    const turned = rotate % 180 !== 0;
    assert.deepEqual([design.page.width, design.page.height], turned ? [400, 600] : [600, 400]);
    const pdf = await PDFDocument.load(await certificatePdf(design.bytes, defaultFields(design.page), { name: 'نور حسن', count: 12 }));
    assert.equal(pdf.getPageCount(), 1);
    assert.deepEqual(
      { ...pdf.getPage(0).getSize(), angle: pdf.getPage(0).getRotation().angle },
      { width: 600, height: 400, angle: rotate }
    );
  }
  const picture = await designFromUpload(PNG.sync.write(new PNG({ width: 960, height: 480 })));
  assert.deepEqual([picture.page.width, picture.page.height], [720, 360]);
});

test('custom texts and pictures are printed on every certificate, and an issued one keeps its own', async t => {
  const { call } = await site(t);
  const {
    body: { id }
  } = await call('POST', '', { email });
  const { id: design, fields } = (await call('POST', '/templates?name=one.pdf', await pdfDesign(), 'application/pdf')).body.template;
  const plain = await call('PUT', `/templates/${design}`, { fields });
  assert.deepEqual(plain.body.template.fields, fields);
  const without = (await call('GET', `/${id}/certificate-preview`)).bytes;
  const png = PNG.sync.write(new PNG({ width: 40, height: 20 }));
  const picture = await call('POST', '/images', png, 'image/png');
  assert.deepEqual([picture.status, picture.body.ratio], [201, 0.5]);
  assert.deepEqual((await call('GET', `/images/${picture.body.fileId}`)).bytes, png);
  const text = {
    type: 'text',
    x: 0.5,
    y: 0.3,
    size: 20,
    color: '#AA0000',
    align: 'center',
    text: 'In recognition of\nشهادة MIU 2026',
    weight: 'bold',
    italic: true
  };
  const image = { type: 'image', ...picture.body, x: 0.5, y: 0.8, width: 0.2 },
    box = { type: 'shape', kind: 'box', x: 0.5, y: 0.5, width: 0.5, height: 0.01, color: '#c8a04a', thickness: 0 };
  const layout = {
    layers: [
      box,
      image,
      text,
      { ...text, weight: 'regular', italic: false },
      { ...text, weight: 'display', spacing: 0.1 },
      ...fields.layers
    ]
  };
  const saved = await call('PUT', `/templates/${design}`, { fields: layout });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body.template.fields.layers.slice(-2), fields.layers, 'the automatic layers do not change');
  const { certificate } = (await call('POST', `/${id}/certificates`, {})).body,
    issued = (await call('GET', `/certificates/${certificate.id}/file`)).bytes;
  assert.ok(issued.length > without.length + 50000, 'two more fonts and the picture are in the file');
  await call('PUT', `/templates/${design}`, { fields });
  assert.deepEqual((await call('GET', `/certificates/${certificate.id}/file`)).bytes, issued);
  assert.deepEqual((await call('GET', `/${id}/certificate-preview`)).bytes, without);

  for (const [wrong, status] of [
    [{ ...text, text: ' ' }, 400],
    [{ ...text, weight: 'huge' }, 400],
    [{ ...text, spacing: 9 }, 400],
    [{ ...text, text: '漢' }, 422],
    [{ ...box, kind: 'star' }, 400],
    [{ ...box, height: 0 }, 400],
    [{ type: 'script' }, 400],
    [fields.layers[0], 400],
    [{ ...image, width: 9 }, 400],
    [{ ...image, fileId: 'f'.repeat(24) }, 404]
  ])
    assert.equal(
      (await call('PUT', `/templates/${design}`, { fields: { layers: [...fields.layers, wrong] } })).status,
      status,
      JSON.stringify(wrong).slice(0, 80)
    );
  assert.equal(readFields({ layers: Array(81).fill(box) }), null);
  assert.equal((await call('POST', '/images', await pdfDesign(), 'application/pdf')).status, 422);
});

test('Arabic with English and numbers is cut into parts that read correctly', () => {
  const read = line => readingRuns(line).map(run => run.text.trim());
  assert.deepEqual(read('شهادة MIU 2026'), ['MIU 2026', 'شهادة']);
  assert.deepEqual(read('بتاريخ 12/05/2026'), ['12/05/2026', 'بتاريخ']);
  assert.deepEqual(read('Awarded to نور حسن 5 times'), ['Awarded to', '5', 'نور حسن', 'times']);
  const { lines } = placeWords(
    { x: 0.5, y: 0.5, size: 10, align: 'center', weight: 'regular' },
    'a\nbbbb',
    { width: 100, height: 100 },
    (line, size) => line.length * size
  );
  assert.deepEqual([lines.map(line => line.left), lines[1].baseline - lines[0].baseline], [[45, 30], 14]);
});

test('uploads that are not one certificate page are refused, and so are wrong fields', async t => {
  const { call } = await site(t);
  const two = await PDFDocument.create();
  two.addPage();
  two.addPage();
  for (const [bytes, type, status] of [
    [Buffer.from('hello'), 'image/png', 422],
    [Buffer.from(await two.save()), 'application/pdf', 422],
    [Buffer.alloc(10 * 1024 * 1024 + 1), 'application/pdf', 413],
    [Buffer.from('<svg/>'), 'image/svg+xml', 422]
  ]) {
    assert.equal((await call('POST', '/templates?name=x', bytes, type)).status, status);
  }
  const fields = defaultFields({ width: 842, height: 595 });
  assert.ok(readFields(fields));
  for (const wrong of [{ x: 2 }, { size: 0 }, { color: 'red' }, { align: 'top' }])
    assert.equal(readFields({ layers: fields.layers.map(layer => ({ ...layer, ...wrong })) }), null, JSON.stringify(wrong));
});

test('an issued certificate is emailed to the graduate as a formal message with the PDF attached', async t => {
  const sent = [];
  let failing = false,
    configured = true;
  const emailSender = () =>
    configured &&
    (async mail => {
      if (failing) throw Object.assign(new Error('SMTP down'), { code: 'ECONNECTION' });
      sent.push(mail);
    });
  const { call, models } = await site(t, 'dean', () => {}, { emailSender });
  const {
    body: { id }
  } = await call('POST', '', { email });
  const {
    body: { template }
  } = await call('POST', '/templates/miu', {});
  await call('PUT', `/templates/${template.id}`, { fields: template.fields });
  const {
    body: { certificate }
  } = await call('POST', `/${id}/certificates`, {});
  const pdf = (await call('GET', `/certificates/${certificate.id}/file`)).bytes;

  const answer = await call('POST', `/certificates/${certificate.id}/email`, {});
  assert.deepEqual([answer.status, answer.body], [200, { email }]);
  assert.equal(sent.length, 1);
  const [mail] = sent;
  assert.equal(mail.to, email);
  assert.equal(mail.subject, 'MIU Activities: Your Certificate of Appreciation');
  assert.equal(mail.attachments.length, 1);
  assert.equal(mail.attachments[0].contentType, 'application/pdf');
  assert.equal(mail.attachments[0].filename, 'Nour Hassan - Certificate of Appreciation.pdf');
  assert.deepEqual(Buffer.from(mail.attachments[0].content), pdf, 'the attachment is the issued certificate itself');
  for (const words of [
    'Dear Nour Hassan,',
    'On behalf of Misr International University',
    'attached to this email as a PDF file',
    'MIU Activities Team'
  ]) {
    assert.ok(mail.text.includes(words), words);
    assert.ok(mail.html.includes(words), words);
  }

  failing = true;
  const failed = await call('POST', `/certificates/${certificate.id}/email`, {});
  assert.equal(failed.status, 502);
  assert.match(failed.body.message, /could not be sent/);
  configured = false;
  const off = await call('POST', `/certificates/${certificate.id}/email`, {});
  assert.equal(off.status, 503);
  assert.match(off.body.message, /not set up/);
  assert.equal((await call('POST', '/certificates/nope/email', {})).status, 404);
  configured = true;
  failing = false;
  models.Graduate.rows[0].undoneAt = new Date();
  assert.equal((await call('POST', `/certificates/${certificate.id}/email`, {})).status, 404, 'an undone graduation gets no email');
  assert.equal(sent.length, 1);
});

test('the certificate email keeps a safe file name and a greeting without a name', () => {
  const { certificateEmail } = require('../services/graduates/certificate-email');
  const mail = certificateEmail({ name: ' Sara / Ali:<x> ', bytes: Buffer.from('%PDF-') });
  assert.equal(mail.attachments[0].filename, 'Sara Ali x - Certificate of Appreciation.pdf');
  assert.ok(mail.text.includes('Dear Sara / Ali:<x>,'));
  assert.ok(mail.html.includes('Dear Sara / Ali:&lt;x&gt;,'), 'the name is escaped in the HTML');
  assert.ok(certificateEmail({ name: '', bytes: Buffer.alloc(0) }).text.includes('Dear Graduate,'));
});
