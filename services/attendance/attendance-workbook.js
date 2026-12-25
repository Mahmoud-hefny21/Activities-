const ExcelJS = require('exceljs');
const { formatSheet } = require('../../public/assets/js/spreadsheet-export');
const { timeStayed } = require('./event-attendance-context');
// "2026-10-10T03:09:05.616Z" -> "10 Oct 2026, 5:09 AM" (Cairo time); anything else is kept as it is.
function readableTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (!/^\d{4}-\d{2}-\d{2}T/.test(String(value)) && !(value instanceof Date) || Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }).format(date);
}
const STATUS = { approved: 'Approved', rejected: 'Rejected', pending_supervisor: 'Waiting for Faculty Advisor', pending_pr: 'Waiting for Public Relations', pending_sso: 'Waiting for Student Support Office', pending_dean: 'Waiting for Dean of Student Life', pending: 'Waiting for review' };
function readableStatus(value) {
  const key = String(value || '').trim();
  if (!key) return '';
  return STATUS[key] || (key.charAt(0).toUpperCase() + key.slice(1)).replace(/_/g, ' ');
}
const FLAG = 'FFFFE0B2', GOOD = 'FFC8E6C9', WAIT = 'FFFFF3C4', BAD = 'FFFFCDD2', PART = 'FFBBDEFB';
const fill = argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
// Orange row when the phone check needs a look; coloured status cell (green / yellow / red).
function colourAttendance(sheet, headings) {
  const phone = headings.indexOf('Phone check') + 1, status = headings.indexOf('Approval status') + 1, stayed = headings.indexOf('Time stayed') + 1;
  sheet.eachRow((row, n) => {
    if (n === 1) return;
    if (stayed && row.getCell(stayed).value === 'Not checked out') row.getCell(stayed).fill = fill(WAIT);
    if (stayed && /\(partial/.test(row.getCell(stayed).value)) row.getCell(stayed).fill = fill(PART);
    const check = phone ? String(row.getCell(phone).value || '') : '';
    if (check && check !== 'OK') row.eachCell({ includeEmpty: true }, cell => { cell.fill = fill(FLAG); });
    if (phone && check) row.getCell(phone).font = { name: 'Calibri', size: 11, bold: check !== 'OK', color: { argb: check === 'OK' ? 'FF2E7D32' : 'FFB45309' } };
    if (status) {
      const text = String(row.getCell(status).value || '');
      const colour = text === 'Approved' ? GOOD : text === 'Rejected' ? BAD : /^Waiting/.test(text) ? WAIT : '';
      if (colour) row.getCell(status).fill = fill(colour);
    }
  });
}
async function attendanceWorkbook(rows, details = {}) {
  const removed = new Set(['From time', 'To time', 'Type']);
  const keep = (rows[0] || []).map((heading, index) => removed.has(heading) ? -1 : index).filter(index => index >= 0);
  rows = rows.map(row => keep.map(index => row[index]));
  const workbook = new ExcelJS.Workbook(); workbook.creator = 'MIU Activities';
  const headings = rows[0] || [], records = rows.slice(1);
  const index = name => headings.indexOf(name);
  const value = (row, name) => index(name) < 0 ? '' : row[index(name)];
  const registered = details.sheet === 'registered';
  const openAudience = (details.attendanceAudience || details.event?.attendanceAudience) === 'all_students';
  // Summary: only what a reader needs, the important numbers first. "Missing …" rows appear only when something is missing.
  const count = (name, wanted) => records.filter(row => value(row, name) === wanted).length;
  const eventNames = [...new Set(records.map(row => value(row, 'Event')).filter(Boolean))];
  const summary = [ ['Metric', 'Value', 'Details'],
    ['Export type', registered ? 'Registered attendees' : openAudience ? 'Open event verified check-ins' : 'Verified check-ins', registered ? 'Registration does not prove attendance.' : ''],
    ['Exported records', records.length, 'Students in the Attendance sheet.'],
    ['Event', details.event?.title || (eventNames.length === 1 ? eventNames[0] : `${eventNames.length} events`), details.event?.date || ''],
    ['Period', details.period?.start ? `${details.period.start} to ${details.period.end}` : 'All dates', ''] ];
  if (index('Membership') >= 0) summary.push(['Member check-ins', count('Membership', 'Member'), ''], ['Non-member check-ins', count('Membership', 'Non-member'), '']);
  if (index('Event role') >= 0 && !registered) {
    for (const role of ['Organizer', 'Usher', 'President', 'Head']) if (count('Event role', role)) summary.push([role + ' check-ins', count('Event role', role), 'Included in the total.']);
  }
  const statuses = new Map();
  for (const row of records) { const status = value(row, 'Approval status'); if (status) statuses.set(status, (statuses.get(status) || 0) + 1); }
  for (const [status, total] of statuses) summary.push(['Approval: ' + status.replace(/_/g, ' '), total, '']);
  if (index('Time stayed') >= 0 && !registered) {
    const stays = records.filter(row => value(row, 'Checked out at')).map(row => (new Date(value(row, 'Checked out at')) - new Date(value(row, 'Checked in at'))) / 60000).filter(minutes => minutes >= 0);
    const average = stays.length ? Math.round(stays.reduce((sum, minutes) => sum + minutes, 0) / stays.length) : 0;
    summary.push(['Checked out', stays.length, '']);
    summary.push(['Partial attendance', records.filter(row => /\(partial/.test(value(row, 'Time stayed'))).length, 'Left before the event ended; counted as attendance. Blue "Time stayed" in the Attendance sheet.']);
    summary.push(['Not checked out', count('Time stayed', 'Not checked out'), 'Yellow "Time stayed" in the Attendance sheet.']);
    summary.push(['Average time stayed', stays.length ? timeStayed(new Date(0), new Date(average * 60000)) : 'No check-outs yet', '']);
  }
  const phoneFlagged = index('Phone check') < 0 ? [] : records.filter(row => value(row, 'Phone check') && value(row, 'Phone check') !== 'OK');
  if (index('Phone check') >= 0 && !registered) summary.push(['Phone check: needs a look', phoneFlagged.length, 'Orange rows: one phone used by several accounts, or one account on several phones.']);
  for (const name of ['MIU ID', 'Phone', 'Major']) {
    const missing = index(name) < 0 ? 0 : count(name, '');
    if (missing) summary.push([`Missing ${name === 'MIU ID' ? name : name.toLowerCase()}`, missing, 'Not in the student profile.']);
  }
  summary.push(['Generated at (Cairo)', readableTime(new Date()), '']);
  formatSheet(workbook, summary, 'Summary').getColumn(2).eachCell((cell, n) => { if (n > 1) cell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FF172033' } }; });
  const activities = new Map();
  for (const row of records) {
    const key = JSON.stringify(['Club', 'Event', 'Event date', 'Type'].map(name => value(row, name)));
    if (!activities.has(key)) activities.set(key, { row, count: 0 });
    activities.get(key).count++;
  }
  const events = [['Club', 'Event', 'Event date', 'Location', 'Description', 'Exported participants', 'Data source']];
  for (const { row, count } of activities.values()) events.push([
    ...['Club', 'Event', 'Event date'].map(name => value(row, name)),
    details.event?.location || 'Not recorded', details.event?.description || 'Not recorded', count,
    details.event?.source === 'attendance' ? 'Existing attendance activity' : details.event ? 'Existing published event' : 'Existing attendance records']);
  formatSheet(workbook, events, 'Event details');
  // Readable for people: Cairo time instead of computer time, and plain-English approval statuses.
  const shownRows = rows.map((row, rowIndex) => rowIndex === 0 ? row : row.map((cell, column) => {
    const heading = headings[column];
    if (heading === 'Checked in at' || heading === 'Checked out at') return readableTime(cell);
    if (heading === 'Approval status') return readableStatus(cell);
    return cell;
  }));
  const attendanceSheet = formatSheet(workbook, shownRows, 'Attendance');
  colourAttendance(attendanceSheet, headings);
  if (phoneFlagged.length) {
    const columns = ['Full name', 'MIU ID', 'MIU email', 'Phone', 'Event', 'Event date', 'Checked in at', 'Checked out at', 'Time stayed', 'Phone check'].filter(name => index(name) >= 0);
    const alerts = formatSheet(workbook, [columns, ...phoneFlagged.map(row => columns.map(name => ['Checked in at', 'Checked out at'].includes(name) ? readableTime(value(row, name)) : value(row, name)))], 'Phone alerts');
    alerts.eachRow((row, n) => { if (n > 1) row.eachCell({ includeEmpty: true }, cell => { cell.fill = fill(FLAG); }); });
  }
  const history = [['Participant', 'MIU email', 'Reviewer role', 'Action', 'Review time (Cairo)', 'Review note']];
  for (const person of details.people || []) for (const review of person.approvalHistory || []) history.push([
    person.name || '', person.email || '', review.role || '', readableStatus(review.action || ''), review.createdAt ? readableTime(review.createdAt) : '', review.note || '']);
  formatSheet(workbook, history, 'Review history');
  workbook.views = [{ activeTab: 2 }];
  return workbook.xlsx.writeBuffer();
}
module.exports = { attendanceWorkbook };
