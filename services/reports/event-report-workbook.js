const { newWorkbook, formatSheet, summarySheet, cairoTime, periodText, statusText } = require('./sheets');

async function eventReportWorkbook(rows, range, undatedEvents = 0) {
  const workbook = newWorkbook(),
    letterhead = { title: 'Post-Event Reports', subtitle: periodText(range) };
  const data = rows.slice(1).sort((a, b) => String(a[5]).localeCompare(String(b[5])) || String(a[2]).localeCompare(String(b[2])));
  const known = index => data.filter(r => typeof r[index] === 'number'),
    total = index => known(index).reduce((n, r) => n + r[index], 0);
  const submitted = list => list.filter(r => !['No report', 'draft'].includes(r[6])).length;
  const clubs = [...new Set(data.map(r => r[2]))].map(club => data.filter(r => r[2] === club));
  // Zero "missing / draft / invalid" rows are left out, so the summary shows only what matters.
  summarySheet(
    workbook,
    [
      [
        ['Metric', 'Value', 'Details'],
        ...[
          ['Events', data.length, 'Published club events in this period.'],
          ['Reports submitted', submitted(data), 'Drafts are not counted.'],
          ['Events without a report', data.filter(r => r[6] === 'No report').length, ''],
          ['Draft reports', data.filter(r => r[6] === 'draft').length, 'Saved but not submitted.'],
          ['Verified check-ins', total(13), 'Attendances, not unique students.'],
          ['Registrations', total(12), 'Registration does not confirm attendance.'],
          ['Events missing attendance data', data.length - known(13).length, 'The total above is partial.'],
          ['Events missing registration data', data.length - known(12).length, 'The total above is partial.'],
          ['Events with a missing or invalid date', undatedEvents, 'Excluded from this report.']
        ].filter(row => row[1] !== 0 || !/missing|Draft|without/.test(row[0]))
      ],
      ...(clubs.length
        ? [
            [
              ['Club', 'Events', 'Reports'],
              ...clubs.map(group => [
                group[0][2],
                group.length,
                `${submitted(group)} submitted, ${group.filter(r => r[6] === 'reviewed').length} reviewed`
              ])
            ]
          ]
        : [])
    ],
    letterhead
  );
  formatSheet(
    workbook,
    [
      ['Event', 'Club', 'Event date', 'Report status', 'Registrations', 'Verified check-ins', 'Submitted at', 'Last updated'],
      ...data.map(r => [r[4], r[2], r[5], statusText(r[6]), r[12], r[13], cairoTime(r[14]), cairoTime(r[15])])
    ],
    'Events',
    letterhead
  );
  formatSheet(
    workbook,
    [
      ['Event', 'Club', 'Event date', 'Report status', 'Summary', 'Objectives', 'Activities', 'Outcomes', 'Lessons learned'],
      ...data.map(r => [r[4], r[2], r[5], statusText(r[6]), ...r.slice(7, 12)])
    ],
    'Report details',
    letterhead
  );
  const reviews = data.flatMap(r =>
    (r[17] ? JSON.parse(r[17]) : []).map(entry => [
      r[4],
      r[2],
      statusText(entry.action),
      entry.actor,
      cairoTime(entry.at),
      entry.note || ''
    ])
  );
  if (reviews.length)
    formatSheet(
      workbook,
      [['Event', 'Club', 'Action', 'Completed by', 'Date and time', 'Review note'], ...reviews],
      'Review history',
      letterhead
    );
  return workbook.xlsx.writeBuffer();
}
module.exports = { eventReportWorkbook };
