const {
  PERSON,
  newWorkbook,
  formatSheet,
  summarySheet,
  colourAttendance,
  paint,
  HEADER_ROW,
  cairoTime,
  periodText,
  statusText
} = require('../reports/sheets');
const ROLE_NAMES = require('../staff/role-names.json');
const { timeStayed } = require('./event-attendance-context');

async function attendanceWorkbook(rows, details = {}) {
  const workbook = newWorkbook(),
    headings = rows[0] || [],
    records = rows.slice(1),
    { event } = details;
  const index = name => headings.indexOf(name),
    value = (row, name) => (index(name) < 0 ? '' : row[index(name)]);
  const count = (name, wanted) => records.filter(row => value(row, name) === wanted).length;
  const tally = name => [
    ...records.reduce((all, row) => {
      const key = value(row, name);
      return key ? all.set(key, (all.get(key) || 0) + 1) : all;
    }, new Map())
  ];
  const registered = details.sheet === 'registered';
  const openAudience = (details.attendanceAudience || event?.attendanceAudience) === 'all_students';
  const letterhead = {
    title: registered ? 'Event Registration Report' : openAudience ? 'Open Event Attendance Report' : 'Event Attendance Report',
    subtitle: event?.title ? [event.title, event.date].filter(Boolean).join(' · ') : periodText(details.period)
  };
  // Summary: only what a reader needs, the important numbers first. "Missing …" rows appear only when something is missing.
  const events = [...new Set(records.map(row => value(row, 'Event')).filter(Boolean))];
  const summary = [
    ['Metric', 'Value', 'Details'],
    [
      registered ? 'Registered students' : 'Verified check-ins',
      records.length,
      registered ? 'Registration does not confirm attendance.' : 'Listed in the Attendance sheet.'
    ],
    event?.title || events.length === 1 ? ['Event', event?.title || events[0], event?.date || ''] : ['Events', events.length, '']
  ];
  if (!registered) {
    const outside = count('Club', 'Not a member');
    if (index('Club') >= 0)
      summary.push(['Club members', records.length - outside - count('Club', ''), ''], ['Not club members', outside, '']);
    for (const [role, total] of tally('Event role'))
      if (role !== 'Attendee') summary.push([`Role: ${role}`, total, 'Included in the total.']);
    for (const [status, total] of tally('Approval status')) summary.push([`Approval: ${statusText(status)}`, total, '']);
    if (index('Time stayed') >= 0) {
      const stays = records
        .filter(row => value(row, 'Checked out at'))
        .map(row => (new Date(value(row, 'Checked out at')) - new Date(value(row, 'Checked in at'))) / 60000)
        .filter(minutes => minutes >= 0);
      const average = stays.length ? Math.round(stays.reduce((sum, minutes) => sum + minutes, 0) / stays.length) : 0;
      summary.push(
        ['Checked out', stays.length, ''],
        [
          'Left early',
          records.filter(row => /\(left early/.test(value(row, 'Time stayed'))).length,
          'Counted as attendance. Marked in blue.'
        ],
        ['Not checked out', count('Time stayed', 'Not checked out'), 'Marked in yellow.'],
        [
          'Added without a check-in',
          count('Time stayed', 'No check-in'),
          'Put on the list after the event ended or during review. Marked in purple.'
        ],
        ['Average time stayed', stays.length ? timeStayed(new Date(0), new Date(average * 60000)) : 'Not available', '']
      );
    }
  }
  const phoneFlagged = records.filter(row => value(row, 'Phone check') && value(row, 'Phone check') !== 'OK');
  if (index('Phone check') >= 0)
    summary.push([
      'Phone check alerts',
      phoneFlagged.length,
      'One phone used by several accounts, or one account on several phones. Marked in orange.'
    ]);
  for (const name of ['University ID', 'Phone', 'Major'])
    if (index(name) >= 0 && count(name, ''))
      summary.push([`Missing ${name === 'University ID' ? name : name.toLowerCase()}`, count(name, ''), 'Not in the student profile.']);
  summarySheet(workbook, [summary], letterhead);

  const activities = new Map();
  for (const row of records) {
    const cells = ['Event', 'Organizing club', 'Event date'].map(name => value(row, name)),
      key = JSON.stringify(cells);
    activities.set(key, { cells, total: (activities.get(key)?.total || 0) + 1 });
  }
  formatSheet(
    workbook,
    [
      [
        'Event',
        'Organizing club',
        'Event date',
        registered ? 'Registered students' : 'Check-ins',
        ...(event ? ['Location', 'Description'] : [])
      ],
      ...[...activities.values()].map(({ cells, total }) => [
        ...cells,
        total,
        ...(event ? [event.location || 'Not recorded', event.description || 'Not recorded'] : [])
      ])
    ],
    'Event details',
    letterhead
  );

  // Readable for people: Cairo time instead of computer time, and plain-English approval statuses.
  const shown = (row, names) =>
    names.map(name =>
      /^Checked (in|out) at$/.test(name)
        ? cairoTime(value(row, name))
        : name === 'Approval status'
          ? statusText(value(row, name))
          : value(row, name)
    );
  colourAttendance(
    formatSheet(workbook, [headings, ...records.map(row => shown(row, headings))], registered ? 'Registrations' : 'Attendance', letterhead)
  );
  if (phoneFlagged.length) {
    const columns = [...PERSON, 'Event', 'Event date', 'Checked in at', 'Checked out at', 'Time stayed', 'Phone check'].filter(
      name => index(name) >= 0
    );
    const alerts = formatSheet(workbook, [columns, ...phoneFlagged.map(row => shown(row, columns))], 'Phone alerts', letterhead);
    alerts.eachRow((row, number) => {
      if (number > HEADER_ROW) row.eachCell({ includeEmpty: true }, cell => paint(cell, 'flag'));
    });
  }
  const reviews = (details.people || []).flatMap(person =>
    (person.approvalHistory || []).map(review => [
      person.name || '',
      person.email || '',
      ROLE_NAMES[review.role] || review.role || '',
      statusText(review.action),
      cairoTime(review.createdAt),
      review.note || ''
    ])
  );
  if (!registered && reviews.length)
    formatSheet(
      workbook,
      [['Full name', 'MIU email', 'Reviewed by', 'Action', 'Date and time', 'Review note'], ...reviews],
      'Review history',
      letterhead
    );
  workbook.views = [{ activeTab: 2 }];
  return workbook.xlsx.writeBuffer();
}
module.exports = { attendanceWorkbook };
