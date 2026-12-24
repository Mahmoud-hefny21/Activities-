// The Excel file of the Graduate Students page: the list of events, everyone who attended, then one sheet for each event.
const ExcelJS = require('exceljs');
const { formatSheet } = require('../../public/assets/js/spreadsheet-export');

const cairo = value => value ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(value)) : '';
const PERSON = ['Full name', 'MIU ID', 'MIU email', 'Phone', 'Major', 'Graduate'];
const personRow = person => [person.name, person.universityId, person.email, person.phone, person.major, person.graduate ? 'Yes' : 'No'];
const byName = (a, b) => a.name.localeCompare(b.name);

// Excel allows 31 letters, no : \ / ? * [ ] and no two sheets with one name.
function sheetName(title, used) {
  const plain = title.replace(/[:\\/?*[\]]/g, ' ').replace(/\s+/g, ' ').replace(/^[' ]+|[' ]+$/g, '') || 'Event';
  for (let number = 1; ; number++) {
    const end = number > 1 ? ` (${number})` : '', name = plain.slice(0, 31 - end.length).trim() + end;
    if (used.has(name.toLowerCase())) continue;
    used.add(name.toLowerCase());
    return name;
  }
}

// events: [{ title, clubName, date, people: [{ name, universityId, email, phone, major, graduate, attendedAt, checkedOutAt, stayed }] }]
async function allEventsWorkbook(events) {
  const book = new ExcelJS.Workbook(), used = new Set(['events', 'all people', 'history']), everyone = new Map(); // Excel keeps "History" for itself
  book.creator = 'MIU Activities';
  const sheets = events.map(event => event.people.length ? sheetName(event.title, used) : '');
  for (const { people } of events) for (const person of people) everyone.set(person.email, { ...person, attended: (everyone.get(person.email)?.attended || 0) + 1 });
  const list = formatSheet(book, [['Event', 'Club', 'Date', 'People attended'], ...events.map(event => [event.title, event.clubName, event.date, event.people.length])], 'Events');
  formatSheet(book, [[...PERSON, 'Events attended'], ...[...everyone.values()].sort(byName).map(person => [...personRow(person), person.attended])], 'All people');
  events.forEach((event, index) => {
    if (!sheets[index]) return;
    // Without a check-out: "Not checked out", in yellow as in the attendance sheet, or "Check-out open".
    formatSheet(book, [[...PERSON, 'Checked in at', 'Checked out at'], ...[...event.people].sort(byName).map(person => [...personRow(person), cairo(person.attendedAt), cairo(person.checkedOutAt) || person.stayed])], sheets[index])
      .getColumn(PERSON.length + 2).eachCell(cell => { if (cell.value === 'Not checked out') cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF3C4' } }; });
    const cell = list.getCell(index + 2, 1); // the name of the event opens its sheet
    cell.value = { text: event.title, hyperlink: `#'${sheets[index].replace(/'/g, "''")}'!A1` };
    cell.font = { ...cell.font, underline: true, color: { argb: 'FFA8202B' } };
  });
  return book.xlsx.writeBuffer();
}

module.exports = { allEventsWorkbook };
