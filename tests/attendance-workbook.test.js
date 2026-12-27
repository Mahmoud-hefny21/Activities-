const test = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const { attendanceWorkbook } = require('../services/attendance/attendance-workbook');
test('attendance Excel preserves dates, leading-zero IDs and full text with readable spacing', async () => {
  const rows = [
    ['Full name', 'University ID', 'Major', 'MIU email', 'Event date'],
    ['A long student full name', '001234', 'Electronics and Communication Engineering', 'student@miuegypt.edu.eg', '2026-10-11']
  ];
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await attendanceWorkbook(rows));
  const sheet = workbook.getWorksheet('Attendance');
  assert.equal(sheet.getCell('E5').value, '2026-10-11');
  assert.equal(sheet.getCell('E5').numFmt, '@');
  assert.equal(sheet.getCell('B5').value, '001234');
  assert.equal(sheet.getCell('B5').numFmt, '@');
  assert.ok(sheet.getColumn(5).width >= 22);
  assert.ok(sheet.getColumn(4).width >= 38);
  assert.equal(sheet.getCell('D5').alignment.wrapText, true);
  // The letterhead: the report's name, the logo and when it was printed, on every sheet.
  for (const each of workbook.worksheets) {
    assert.equal(each.getCell('A1').value, 'Event Attendance Report', each.name);
    assert.equal(each.getImages().length, 1, each.name);
    assert.match(JSON.stringify([each.getRow(1).values, each.getRow(2).values]), /Printed on.*\d{1,2} \w+ \d{4}, \d{1,2}:\d{2}/, each.name);
  }
  assert.ok(sheet.getRow(5).height >= 42);
  assert.equal(sheet.views[0].ySplit, 4);
  assert.ok(sheet.autoFilter);
});
test('attendance workbook includes summary, event details and review history without fabricated data', async () => {
  const rows = [
    ['Organizing club', 'Event', 'Event date', 'Full name', 'University ID', 'MIU email', 'Major', 'Approval status'],
    ['MUN', 'miu', '2026-10-11', 'Student', '001', 'student@miuegypt.edu.eg', '', 'pending_pr']
  ];
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(
    await attendanceWorkbook(rows, {
      event: { location: 'Main hall', description: 'Club workshop' },
      sheet: 'verified',
      people: [
        {
          name: 'Student',
          email: 'student@miuegypt.edu.eg',
          approvalHistory: [{ role: 'supervisor', action: 'approved', note: 'Checked', createdAt: '2026-10-12T10:00:00Z' }]
        }
      ]
    })
  );
  assert.deepEqual(
    workbook.worksheets.map(s => s.name),
    ['Summary', 'Event details', 'Attendance', 'Review history']
  );
  assert.equal(workbook.getWorksheet('Summary').getCell('B5').value, 1);
  assert.equal(workbook.getWorksheet('Event details').getCell('E5').value, 'Main hall');
  assert.equal(workbook.getWorksheet('Event details').getCell('F5').value, 'Club workshop');
  assert.equal(workbook.getWorksheet('Review history').getCell('F5').value, 'Checked');
});

test('Excel counts organizers and ushers inside attendance totals while preserving membership', async () => {
  const rows = [
    ['Event', 'MIU email', 'Club', 'Event role'],
    ['Open Day', 'organizer@example.test', 'Engineering', 'Organizer'],
    ['Open Day', 'usher@example.test', 'Not a member', 'Usher']
  ];
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await attendanceWorkbook(rows));
  const summary = workbook.getWorksheet('Summary');
  const counts = new Map();
  summary.eachRow(row => counts.set(row.getCell(1).value, row.getCell(2).value));
  assert.equal(counts.get('Verified check-ins'), 2);
  assert.equal(counts.get('Role: Organizer'), 1);
  assert.equal(counts.get('Role: Usher'), 1);
  assert.equal(counts.get('Club members'), 1);
  assert.equal(counts.get('Not club members'), 1);
  assert.equal(workbook.getWorksheet('Attendance').getCell('D5').value, 'Organizer');
  assert.equal(workbook.getWorksheet('Attendance').getCell('D6').value, 'Usher');
});

test('check-out columns: readable Cairo times, time stayed, yellow "Not checked out" and summary totals', async () => {
  const rows = [
    ['Full name', 'MIU email', 'Checked in at', 'Checked out at', 'Time stayed', 'Approval status'],
    ['Left', 'a@example.test', '2026-10-11T08:00:00.000Z', '2026-10-11T09:30:00.000Z', '1 h 30 min of 2 h (left early)', 'approved'],
    ['Stayed', 'b@example.test', '2026-10-11T08:10:00.000Z', '', 'Not checked out', 'approved'],
    ['Short', 'c@example.test', '2026-10-11T08:00:00.000Z', '2026-10-11T08:30:00.000Z', '30 min', 'approved'],
    ['Added', 'd@example.test', '', '', 'No check-in', 'approved']
  ];
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await attendanceWorkbook(rows, { sheet: 'verified' }));
  const sheet = workbook.getWorksheet('Attendance');
  assert.match(sheet.getCell('D5').value, /^11 Oct 2026, 12:30 pm$/i); // Cairo summer time, UTC+3
  assert.equal(sheet.getCell('E5').value, '1 h 30 min of 2 h (left early)');
  assert.equal(sheet.getCell('E5').fill.fgColor.argb, 'FFBBDEFB');
  assert.equal(sheet.getCell('E6').fill.fgColor.argb, 'FFFFF3C4');
  assert.equal(sheet.getCell('E8').fill.fgColor.argb, 'FFE1D5F5');
  const counts = new Map();
  workbook.getWorksheet('Summary').eachRow(row => counts.set(row.getCell(1).value, row.getCell(2).value));
  assert.equal(counts.get('Checked out'), 2);
  assert.equal(counts.get('Left early'), 1);
  assert.equal(counts.get('Not checked out'), 1);
  assert.equal(counts.get('Added without a check-in'), 1);
  assert.equal(counts.get('Average time stayed'), '1 h');
});

test('self check-out closes only your own check-in, from the same device, once, inside the event window', async () => {
  const { selfCheckOut } = require('../services/attendance/attendance-participation');
  const { localInstant } = require('../services/attendance/event-attendance-context');
  const rows = [
    {
      _id: 'r1',
      email: 'me@example.test',
      clubId: 1,
      itemType: 'booth',
      eventRequestId: 5,
      deviceHash: 'phone',
      attendedAt: new Date(Date.now() - 45 * 60000),
      checkedOutAt: null
    }
  ];
  const matches = (row, filter) => Object.entries(filter).every(([key, value]) => (row[key] ?? null) === value);
  const AttendanceRecord = {
    findOne: filter => ({ select: () => ({ lean: async () => rows.find(row => matches(row, filter)) || null }) }),
    updateOne: async (filter, { $set }) => {
      const row = rows.find(item => matches(item, filter));
      if (row) Object.assign(row, $set);
      return { matchedCount: row ? 1 : 0 };
    }
  };
  const activity = { clubId: 1, itemType: 'booth', eventRequestId: 5 };
  assert.equal((await selfCheckOut(AttendanceRecord, activity, 'other@example.test', ['phone'])).status, 409);
  assert.match((await selfCheckOut(AttendanceRecord, activity, 'me@example.test', ['laptop'])).body.message, /same device/);
  const done = await selfCheckOut(AttendanceRecord, activity, 'me@example.test', ['phone']);
  assert.equal(done.body.savedToDatabase, true);
  assert.equal(done.body.stayed, '45 min');
  assert.ok(rows[0].checkedOutAt);
  const again = await selfCheckOut(AttendanceRecord, activity, 'me@example.test', ['phone']);
  assert.equal(again.body.alreadyCheckedOut, true);
  // Events: closed when the event day ends without an end time, and 2 hours after the end with one.
  assert.match(
    (await selfCheckOut(AttendanceRecord, activity, 'me@example.test', ['phone'], { date: '2026-10-19', time: '12:00' })).body.message,
    /day ended/
  );
  const past = { date: '2020-01-01', time: '10:00', attendanceSettings: { endTime: '11:00' } };
  assert.ok(Date.now() > localInstant(past.date, '12:30'));
  assert.match((await selfCheckOut(AttendanceRecord, activity, 'me@example.test', ['phone'], past)).body.message, /closed/);
});

test('checkout status: "Not checked out" only after end + 2 h; booths and events without an end time at day end', () => {
  const { checkoutStatus, stayLabel } = require('../services/attendance/event-attendance-context');
  const rec = { itemType: 'event', eventDate: '2026-10-19', attendedAt: '2026-10-19T08:00:00Z', checkedOutAt: null };
  // 14:00 Cairo (UTC+3 in October) = 11:00 UTC; check-out closes at 13:00 UTC.
  assert.equal(checkoutStatus(rec, '14:00', Date.parse('2026-10-19T12:59:00Z')), 'open');
  assert.equal(stayLabel(rec, '14:00', Date.parse('2026-10-19T12:59:00Z')), 'Check-out open');
  assert.equal(checkoutStatus(rec, '14:00', Date.parse('2026-10-19T13:00:00Z')), 'not_checked_out');
  assert.equal(stayLabel(rec, '14:00', Date.parse('2026-10-19T13:00:00Z')), 'Not checked out');
  assert.equal(stayLabel({ ...rec, checkedOutAt: '2026-10-19T09:25:00Z' }, '14:00'), '1 h 25 min');
  const booth = { ...rec, itemType: 'booth' };
  assert.equal(checkoutStatus(booth, '14:00', Date.parse('2026-10-19T20:00:00Z')), 'open');
  assert.equal(checkoutStatus(booth, '', Date.parse('2026-10-19T21:00:00Z')), 'not_checked_out'); // midnight Cairo
  assert.equal(checkoutStatus({ ...rec, attendedAt: null }, '14:00'), '');
});
