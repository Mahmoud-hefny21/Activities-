const test = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const {
  parseMiuAccount,
  buildStudentAttendance,
  studentAttendanceWorkbook,
  withScanners
} = require('../services/attendance/student-attendance');

test('MIU account gives enrollment year and university ID', () => {
  assert.deepEqual(parseMiuAccount('Mahmoud2406700@miuegypt.edu.eg'), {
    account: 'mahmoud2406700',
    enrollmentYear: '2024',
    universityId: '06700'
  });
  assert.deepEqual(parseMiuAccount('staff@miuegypt.edu.eg'), { account: 'staff', enrollmentYear: '', universityId: '' });
});

test('counts actual check-ins once per event; rejected check-ins never count', () => {
  const r = (email, id, status = 'approved', extra = {}) => ({
    email,
    clubId: 1,
    itemType: 'event',
    eventRequestId: id,
    eventTitle: 'E' + id,
    eventDate: '2026-10-0' + id,
    approvalStatus: status,
    ...extra
  });
  const report = buildStudentAttendance(
    [
      r('mahmoud2406700@miuegypt.edu.eg', 1),
      r('mahmoud2406700@miuegypt.edu.eg', 2, 'pending_supervisor'),
      r('MAHMOUD2406700@miuegypt.edu.eg', 2), // same event twice -> once
      r('mahmoud2406700@miuegypt.edu.eg', 3, 'rejected'),
      r('sara2500123@miuegypt.edu.eg', 1),
      r('sara2500123@miuegypt.edu.eg', 4, 'approved', { clubId: 0 })
    ],
    new Map([[1, 'Robotics']])
  );
  assert.equal(report.totals.students, 2);
  assert.equal(report.totals.checkIns, 4);
  const [first] = report.students;
  assert.equal(first.attended, 2);
  assert.equal(first.enrollmentYear, '2024');
  assert.equal(first.universityId, '2024/06700');
  assert.equal(first.approved, 1);
  assert.equal(first.waiting, 1);
  assert.deepEqual(report.students[1].clubs, ['MIU events', 'Robotics']);
  assert.equal(report.byYear['2025'].students, 1);
});

test('Excel has Summary, Students and Attendance details', async () => {
  const report = buildStudentAttendance([
    {
      email: 'ali2300001@miuegypt.edu.eg',
      clubId: 1,
      eventRequestId: 1,
      eventTitle: 'Talk',
      eventDate: '2026-10-01',
      approvalStatus: 'approved'
    }
  ]);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await studentAttendanceWorkbook(report));
  assert.deepEqual(
    book.worksheets.map(s => s.name),
    ['Summary', 'Students', 'Attendance details']
  );
  assert.equal(book.getWorksheet('Students').getRow(5).getCell(8).value, 1);
});

test('organizers: every role that runs an event, and whoever scanned others, once per event', () => {
  const r = (email, id, role, extra = {}) => ({
    email,
    clubId: 1,
    itemType: 'event',
    eventRequestId: id,
    eventTitle: 'E' + id,
    eventDate: '2026-10-0' + id,
    approvalStatus: 'approved',
    eventParticipation: { role },
    ...extra
  });
  const by = (scannedBy, scannedByRole = 'student') => ({ reverseAttendance: { scannedBy, scannedByRole } });
  const students = ['x@m.test', 'task@m.test', 'late@m.test', 'out@m.test'];
  const { students: list } = buildStudentAttendance(
    withScanners(
      [
        ...['organizer', 'usher', 'president', 'vice_president', 'head', 'attendee'].map((role, at) => r('x@m.test', at + 1, role)),
        r('y@m.test', 1, 'attendee', by('Task@m.test')),
        r('z@m.test', 1, 'attendee', by('task@m.test')), // two scans, no check-in of their own
        r('late@m.test', 2, 'attendee'),
        r('y@m.test', 2, 'attendee', by('late@m.test', 'admin')), // checked in and scanned: still one event
        r('out@m.test', 3, 'attendee', { approvalStatus: 'rejected' }),
        r('y@m.test', 3, 'attendee', by('out@m.test')), // a reviewer said they were not there
        r('y@m.test', 4, 'attendee', { ...by('task@m.test'), approvalStatus: 'rejected' }),
        r('z@m.test', 4, 'attendee', by('advisor@m.test', 'supervisor')),
        r('z@m.test', 5, 'attendee', by('admin@m.test', 'admin'))
      ],
      email => students.includes(email)
    )
  );
  const of = email => {
    const found = list.find(student => student.email === email);
    return found && [found.attended, found.organized];
  };
  assert.deepEqual(of('x@m.test'), [6, 5]);
  assert.deepEqual(of('task@m.test'), [1, 1]);
  assert.deepEqual(of('late@m.test'), [1, 1]);
  assert.deepEqual(of('y@m.test'), [3, 0]);
  assert.deepEqual([of('out@m.test'), of('advisor@m.test'), of('admin@m.test')], [undefined, undefined, undefined]);
});
