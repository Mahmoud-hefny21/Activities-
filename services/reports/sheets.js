// What the server's Excel files share: the workbook with the MIU logo, the columns that describe a person, the summary sheet,
// readable times and statuses, and their colours. The look itself is in public/assets/js/spreadsheet-export.js.
const ExcelJS = require('exceljs'),
  fs = require('fs'),
  path = require('path');
const { HEADER_ROW, formatSheet } = require('../../public/assets/js/spreadsheet-export');
const { displayMiuId } = require('../../public/assets/js/student-fields');
const ROLE_NAMES = require('../staff/role-names.json');
const LOGO = fs.readFileSync(path.join(__dirname, '../../public/assets/img/brand/miu-logo-print.png'));

function newWorkbook() {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'MIU Activities';
  workbook.miuLogo = workbook.addImage({ buffer: LOGO, extension: 'png' });
  return workbook;
}

// Every sheet that lists people starts with these. club: the clubs the person is in.
const PERSON = ['Full name', 'University ID', 'Major', 'MIU email', 'Enrollment year', 'Phone', 'Club'];
function personCells({ name, universityId, major, phone, club, email }) {
  const id = displayMiuId(universityId, email);
  return [name || '', id, major || '', email || '', /^(\d{4})\/\d{5}$/.exec(id)?.[1] || '', phone || '', club || ''];
}

// "2026-10-10T03:09:05.616Z" -> "10 Oct 2026, 5:09 am" (Cairo time).
const cairoTime = value =>
  value
    ? new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Africa/Cairo',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true
      })
        .format(new Date(value))
        .replace(/[ap]m$/, half => half.toUpperCase())
    : '';
const periodText = period => (period?.start ? `${period.start} to ${period.end}` : 'All dates');

// "pending_pr" -> "Waiting for Public Relations", "changes_requested" -> "Changes requested".
function statusText(value) {
  const key = String(value || '').trim();
  if (key.startsWith('pending')) return `Waiting for ${ROLE_NAMES[key.slice(8)] || 'review'}`;
  return (key.charAt(0).toUpperCase() + key.slice(1)).replace(/_/g, ' ');
}

// sections: small tables under each other, each with its own column names first.
function summarySheet(workbook, sections, letterhead) {
  const headings = sections.map((_, index) => sections.slice(0, index).flat().length);
  const sheet = formatSheet(workbook, sections.flat(), 'Summary', { ...letterhead, headings });
  sheet.autoFilter = undefined;
  sheet.getColumn(2).eachCell((cell, row) => {
    if (row > HEADER_ROW && !headings.includes(row - HEADER_ROW)) cell.font = { ...cell.font, size: 13, bold: true };
  });
  return sheet;
}

const COLOURS = { flag: 'FFFFE0B2', good: 'FFC8E6C9', wait: 'FFFFF3C4', bad: 'FFFFCDD2', part: 'FFBBDEFB', added: 'FFE1D5F5' };
const paint = (cell, colour) => {
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOURS[colour] } };
};
// Time stayed: yellow without a check-out, blue when the person left early, purple when added after the end. Approval status: green, yellow or red.
// An orange row: its phone check needs a look.
function colourAttendance(sheet) {
  const headings = sheet.getRow(HEADER_ROW).values,
    column = name => headings.indexOf(name);
  const phone = column('Phone check'),
    status = column('Approval status'),
    stayed = column('Time stayed');
  sheet.eachRow((row, number) => {
    if (number <= HEADER_ROW) return;
    const text = at => (at > 0 ? String(row.getCell(at).value || '') : ''),
      check = text(phone);
    if (check && check !== 'OK') row.eachCell({ includeEmpty: true }, cell => paint(cell, 'flag'));
    else if (text(stayed) === 'Not checked out') paint(row.getCell(stayed), 'wait');
    else if (/\(left early/.test(text(stayed))) paint(row.getCell(stayed), 'part');
    else if (text(stayed) === 'No check-in') paint(row.getCell(stayed), 'added');
    if (check)
      row.getCell(phone).font = {
        name: 'Calibri',
        size: 11,
        bold: check !== 'OK',
        color: { argb: check === 'OK' ? 'FF2E7D32' : 'FFB45309' }
      };
    const colour = text(status) === 'Approved' ? 'good' : text(status) === 'Rejected' ? 'bad' : /^Waiting/.test(text(status)) ? 'wait' : '';
    if (colour) paint(row.getCell(status), colour);
  });
}

module.exports = {
  HEADER_ROW,
  PERSON,
  personCells,
  newWorkbook,
  formatSheet,
  summarySheet,
  colourAttendance,
  paint,
  cairoTime,
  periodText,
  statusText
};
