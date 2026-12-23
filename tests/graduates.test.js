// Graduate Students: who may open it, what graduation ends and keeps, and certificates that never change once issued.
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { PDFDocument, degrees } = require('pdf-lib');
const { PNG } = require('pngjs');
const { registerGraduates } = require('../services/graduates/graduate-routes');
const { designFromUpload, certificatePdf } = require('../services/graduates/certificate-pdf');
const { defaultFields, readFields } = require('../client/lib/certificate-layout.mjs');

// The few queries the feature uses, on plain arrays.
const read = (row, path) => path.split('.').reduce((values, key) => values.flatMap(value => value?.[key] ?? []), [row]);
const matches = (row, filter) => Object.entries(filter).every(([key, want]) => {
  if (key === '$or') return want.some(part => matches(row, part));
  const have = read(row, key).map(String);
  return want?.$in ? want.$in.some(value => have.includes(String(value))) : have.includes(String(want));
});
let ids = 0;
function store(rows = []) {
  const query = (pick, live) => { const chain = { select: () => chain, session: () => chain, sort: () => chain, lean: async () => structuredClone(pick()), then: (ok, bad) => Promise.resolve(live()).then(ok, bad) }; return chain; };
  const save = row => Object.assign(row, { save: async () => row });
  const plain = row => { const { save: _save, toObject: _toObject, ...data } = row; return data; };
  const add = data => { const row = { _id: (++ids).toString(16).padStart(24, '0'), createdAt: new Date(ids), ...data }; row.toObject = () => plain(row); rows.push(row); return row; };
  const change = async (filter, update, many) => { for (const row of rows.filter(item => matches(item, filter)).slice(0, many ? undefined : 1)) { Object.assign(row, update.$set); for (const key of Object.keys(update.$unset || {})) delete row[key]; } };
  return { rows,
    find: filter => query(() => rows.filter(row => matches(row, filter)).map(plain), () => rows.filter(row => matches(row, filter)).map(save)),
    findOne: filter => query(() => { const row = rows.find(item => matches(item, filter)); return row ? plain(row) : null; }, () => { const row = rows.find(item => matches(item, filter)); return row ? save(row) : null; }),
    create: async data => Array.isArray(data) ? data.map(add) : add(data),
    updateMany: (filter, update) => change(filter, update, true), updateOne: (filter, update) => change(filter, update, false),
    deleteOne: async filter => { const at = rows.findIndex(row => matches(row, filter)); if (at >= 0) rows.splice(at, 1); return { deletedCount: at < 0 ? 0 : 1 }; } };
}

const email = 'nour2100001@miuegypt.edu.eg', studentId = 'a'.repeat(24);
const checkIn = (id, extra = {}) => ({ _id: String(id), clubId: 1, itemType: 'event', eventRequestId: id, eventTitle: `Event ${id}`, eventDate: '2026-03-01', name: 'Nour', email, approvalStatus: 'approved', attendedAt: new Date('2026-03-01T10:00:00Z'), ...extra });
async function site(t, role = 'pr') {
  const models = {
    Graduate: store(), GraduateCertificate: store(), CertificateFile: store(), CertificateTemplate: store(), UniversityContent: store(),
    StudentAccount: store([{ _id: studentId, email, name: 'Nour Hassan', universityId: '2021/00001', major: 'Computer Science' }]),
    Club: store([{ id: 1, name: 'Robotics', members: 2, memberRoster: [{ id: 'm1', name: 'Nour', email, committee: 'PR', position: 'Head' }, { id: 'm2', name: 'Ali', email: 'ali@miuegypt.edu.eg' }], removedMembers: [], events: [] }]),
    Application: store([{ id: 9, clubId: 2, email, studentName: 'Nour', status: 'removed', committee: 'IT', createdAt: new Date('2025-01-01') },
      { id: 10, clubId: 3, email, studentName: 'Nour', status: 'pending', studentClubKey: 'key', committee: 'PR' }, { id: 11, clubId: 3, email: 'ali@miuegypt.edu.eg', studentName: 'Ali', status: 'pending', committee: 'PR' }]),
    ClubAccount: store([{ email, role: 'english', clubId: 0, committee: '', assignedClubIds: [], roleAssignments: [] }]),
    AttendanceAssignment: store([{ _id: 't1', memberEmail: email, eventDate: '2020-01-01' }, { _id: 't2', memberEmail: email, eventDate: '2999-01-01' }, { _id: 't3', memberEmail: 'ali@miuegypt.edu.eg', eventDate: '2999-01-01' }]),
    AttendanceRecord: store([checkIn(1), checkIn(2, { email: 'old@miuegypt.edu.eg', studentAccountId: studentId }), checkIn(3, { approvalStatus: 'rejected' }), checkIn(4, { email: 'ali@miuegypt.edu.eg' })])
  };
  const who = { role }, app = express();
  app.use(express.json());
  registerGraduates(app, { ...models, isActivityEnded: date => date < '2026-01-01', databaseReady: () => true, sameOrigin: req => !req.headers.origin, inTransaction: work => work({}), recordClosedStaffAccount: async () => {},
    getAccount: async () => who.role && who.role !== 'admin' ? { role: who.role, email: `${who.role}@miuegypt.edu.eg` } : null, isAdmin: async () => who.role === 'admin' });
  const server = app.listen(0); t.after(() => server.close());
  const call = async (method, path, body, type = 'application/json') => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/graduates${path}`, { method, headers: body ? { 'Content-Type': type } : {}, body: body && (type === 'application/json' ? JSON.stringify(body) : body) });
    const bytes = Buffer.from(await response.arrayBuffer());
    return { status: response.status, bytes, body: response.headers.get('content-type')?.includes('json') ? JSON.parse(bytes) : null };
  };
  return { models, who, call };
}
async function pdfDesign(width = 842, height = 595, rotate = 0) {
  const pdf = await PDFDocument.create(), page = pdf.addPage([width, height]);
  page.drawText('CERTIFICATE', { x: 50, y: 50 }); page.setRotation(degrees(rotate));
  return Buffer.from(await pdf.save());
}

test('only Admin, PR and Dean reach any address of the page', async t => {
  const { who, call } = await site(t);
  const addresses = [['GET', ''], ['POST', ''], ['GET', '/students?q=nour'], ['GET', '/templates'], ['POST', '/templates'], ['PUT', '/templates/x'], ['GET', '/templates/x/file'], ['GET', '/x'], ['GET', '/x/certificate-preview'], ['POST', '/x/certificates'], ['GET', '/certificates/x/file']];
  for (const [role, status] of [['president', 403], ['vice_president', 403], ['head', 403], ['supervisor', 403], ['english', 403], ['security', 403], ['sso', 403], ['', 401]]) {
    who.role = role;
    for (const [method, path] of addresses) assert.equal((await call(method, path, method === 'GET' ? undefined : {})).status, status, `${role} ${method} ${path}`);
  }
  for (const role of ['admin', 'pr', 'dean']) { who.role = role; assert.equal((await call('GET', '')).status, 200, role); }
});

test('graduation ends the membership and keeps the account, the history and every check-in', async t => {
  const { models, call } = await site(t);
  const attendance = structuredClone(models.AttendanceRecord.rows), account = structuredClone(models.StudentAccount.rows);
  const { status, body } = await call('POST', '', { email: ` ${email.toUpperCase()} ` });
  assert.equal(status, 201);
  const [club] = models.Club.rows;
  assert.deepEqual(club.memberRoster.map(member => member.id), ['m2']);
  assert.equal(club.members, 1);
  assert.equal(club.removedMembers[0].email, email);
  assert.equal(club.removedMembers[0].source, 'graduated');
  assert.deepEqual(models.AttendanceRecord.rows, attendance);
  assert.deepEqual(models.StudentAccount.rows, account);
  assert.deepEqual(models.AttendanceAssignment.rows.map(task => task._id), ['t1', 't3'], 'only their task for a coming event ends');
  assert.deepEqual(models.Application.rows.map(item => [item.id, item.status, item.studentClubKey]), [[9, 'removed', undefined], [10, 'removed', undefined], [11, 'pending', undefined]], 'only their waiting application closes');
  assert.equal(models.ClubAccount.rows[0].role, 'english', 'a role outside the clubs is not touched');

  const { body: person } = await call('GET', `/${body.id}`);
  assert.equal(person.activities, 2, 'the linked check-in under an old address counts, the rejected one does not');
  assert.deepEqual(person.events.map(event => event.title).sort(), ['Event 1', 'Event 2']);
  assert.deepEqual(person.memberships.map(row => [row.club, row.committee, row.current]).sort(), [['Club 2', 'IT', false], ['Robotics', 'PR', false]]);
  assert.equal((await call('POST', '', { email })).status, 409);
  assert.equal((await call('POST', '', { email: 'nobody@miuegypt.edu.eg' })).status, 404);
  assert.deepEqual((await call('GET', '/students?q=nour')).body.students, []);
});

test('only an admin undoes a graduation, and only the mark goes', async t => {
  const { models, who, call } = await site(t);
  const { body: { id } } = await call('POST', '', { email });
  const rest = () => structuredClone([models.Club, models.Application, models.AttendanceRecord, models.StudentAccount, models.ClubAccount].map(model => model.rows.map(({ save, toObject, ...row }) => row)));
  const before = rest();
  for (const role of ['pr', 'dean']) { who.role = role; assert.equal((await call('DELETE', `/${id}`)).status, 403, role); }
  assert.equal(models.Graduate.rows.length, 1);
  who.role = 'admin';
  assert.deepEqual([(await call('DELETE', `/${id}`)).status, models.Graduate.rows.length], [200, 0]);
  assert.deepEqual(rest(), before);
  assert.equal((await call('DELETE', `/${id}`)).status, 404);
  assert.equal((await call('GET', '/students?q=nour')).body.students.length, 1, 'they can be marked again');
  assert.equal((await call('POST', '', { email })).status, 201);
});

test('a new design leaves earlier certificates byte for byte the same', async t => {
  const { call, models } = await site(t, 'dean');
  const { body: { id } } = await call('POST', '', { email });
  assert.equal((await call('POST', `/${id}/certificates`, {})).status, 409, 'no active design yet');
  const design = await pdfDesign();
  const first = (await call('POST', '/templates?name=one.pdf', design, 'application/pdf')).body.template;
  assert.deepEqual((await call('GET', `/templates/${first.id}/file`)).bytes, design, 'the uploaded PDF is kept as it is');
  assert.equal((await call('PUT', `/templates/${first.id}`, { fields: { name: first.fields.name } })).status, 400);
  assert.equal((await call('PUT', `/templates/${first.id}`, { fields: first.fields })).body.template.active, true);
  const issued = (await call('POST', `/${id}/certificates`, {})).body.certificate;
  assert.deepEqual([issued.studentName, issued.activityCount, issued.issuedBy], ['Nour Hassan', 2, 'dean@miuegypt.edu.eg']);
  const before = (await call('GET', `/certificates/${issued.id}/file`)).bytes;
  assert.deepEqual(before, (await call('GET', `/${id}/certificate-preview`)).bytes, 'the preview is the certificate');

  await call('PUT', `/templates/${first.id}`, { fields: { ...first.fields, name: { ...first.fields.name, x: 0.2 } } });
  const second = (await call('POST', '/templates?name=two.pdf', await pdfDesign(595, 842), 'application/pdf')).body.template;
  await call('PUT', `/templates/${second.id}`, { fields: second.fields });
  models.StudentAccount.rows[0].name = 'Another Name'; models.AttendanceRecord.rows.push(checkIn(8));
  assert.deepEqual((await call('GET', `/certificates/${issued.id}/file`)).bytes, before);
  assert.equal((await call('GET', '/templates')).body.templates.filter(item => item.active).length, 1);
  await call('POST', `/${id}/certificates`, {});
  assert.deepEqual((await call('GET', `/${id}`)).body.certificates.map(item => item.activityCount).sort(), [2, 3]);
});

test('a certificate keeps the size, rotation and single page of the design', async () => {
  for (const rotate of [0, 90, 180, 270]) {
    const design = await designFromUpload(await pdfDesign(600, 400, rotate));
    const turned = rotate % 180 !== 0;
    assert.deepEqual([design.page.width, design.page.height], turned ? [400, 600] : [600, 400]);
    const pdf = await PDFDocument.load(await certificatePdf(design.bytes, defaultFields(design.page), { name: 'نور حسن', count: 12 }));
    assert.equal(pdf.getPageCount(), 1);
    assert.deepEqual({ ...pdf.getPage(0).getSize(), angle: pdf.getPage(0).getRotation().angle }, { width: 600, height: 400, angle: rotate });
  }
  const picture = await designFromUpload(PNG.sync.write(new PNG({ width: 960, height: 480 })));
  assert.deepEqual([picture.page.width, picture.page.height], [720, 360]);
});

test('uploads that are not one certificate page are refused, and so are wrong fields', async t => {
  const { call } = await site(t);
  const two = await PDFDocument.create(); two.addPage(); two.addPage();
  for (const [bytes, type, status] of [[Buffer.from('hello'), 'image/png', 422], [Buffer.from(await two.save()), 'application/pdf', 422], [Buffer.alloc(10 * 1024 * 1024 + 1), 'application/pdf', 413], [Buffer.from('<svg/>'), 'image/svg+xml', 422]]) {
    assert.equal((await call('POST', '/templates?name=x', bytes, type)).status, status);
  }
  const fields = defaultFields({ width: 842, height: 595 });
  assert.ok(readFields(fields));
  for (const wrong of [{ x: 2 }, { size: 0 }, { color: 'red' }, { align: 'top' }]) assert.equal(readFields({ ...fields, name: { ...fields.name, ...wrong } }), null, JSON.stringify(wrong));
});
