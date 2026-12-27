// The Excel file of the Graduate Students page: the list of events, everyone who attended, then one sheet for each event.
const { HEADER_ROW, PERSON, personCells, newWorkbook, formatSheet, colourAttendance, cairoTime } = require('./sheets');

const COLUMNS = [...PERSON, 'Graduate'];
const personRow = person => [...personCells(person), person.graduate ? 'Yes' : 'No'];
const byName = (a, b) => a.name.localeCompare(b.name);

// Excel allows 31 letters, no : \ / ? * [ ] and no two sheets with one name.
function sheetName(title, used) {
  const plain =
    title
      .replace(/[:\\/?*[\]]/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^[' ]+|[' ]+$/g, '') || 'Event';
  for (let number = 1; ; number++) {
    const end = number > 1 ? ` (${number})` : '',
      name = plain.slice(0, 31 - end.length).trim() + end;
    if (used.has(name.toLowerCase())) continue;
    used.add(name.toLowerCase());
    return name;
  }
}

// events: [{ title, clubName, date, people: [{ name, universityId, email, phone, major, club, graduate, attendedAt, checkedOutAt, stayed }] }]
async function allEventsWorkbook(events, period = 'All dates') {
  const book = newWorkbook(),
    used = new Set(['events', 'all people', 'history']),
    everyone = new Map(); // Excel keeps "History" for itself
  const title = 'Events and Attendance Report',
    letterhead = { title, subtitle: period };
  const sheets = events.map(event => (event.people.length ? sheetName(event.title, used) : ''));
  for (const { people } of events)
    for (const person of people) everyone.set(person.email, { ...person, attended: (everyone.get(person.email)?.attended || 0) + 1 });
  const list = formatSheet(
    book,
    [
      ['Event', 'Organizing club', 'Event date', 'Attendees'],
      ...events.map(event => [event.title, event.clubName, event.date, event.people.length])
    ],
    'Events',
    letterhead
  );
  formatSheet(
    book,
    [[...COLUMNS, 'Events attended'], ...[...everyone.values()].sort(byName).map(person => [...personRow(person), person.attended])],
    'All people',
    letterhead
  );
  events.forEach((event, index) => {
    if (!sheets[index]) return;
    colourAttendance(
      formatSheet(
        book,
        [
          [...COLUMNS, 'Checked in at', 'Checked out at', 'Time stayed'],
          ...[...event.people]
            .sort(byName)
            .map(person => [...personRow(person), cairoTime(person.attendedAt), cairoTime(person.checkedOutAt), person.stayed])
        ],
        sheets[index],
        { title: event.title, subtitle: [event.clubName, event.date].filter(Boolean).join(' · ') }
      )
    );
    const cell = list.getCell(HEADER_ROW + 1 + index, 1); // the name of the event opens its sheet
    cell.value = { text: event.title, hyperlink: `#'${sheets[index].replace(/'/g, "''")}'!A1` };
    cell.font = { ...cell.font, underline: true, color: { argb: 'FFA8202B' } };
  });
  return book.xlsx.writeBuffer();
}

module.exports = { allEventsWorkbook };
