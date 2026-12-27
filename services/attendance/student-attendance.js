// Student event attendance: how many events each student actually attended.
// Only recorded check-ins count (QR scan / verified self check-in); registrations never count,
// and check-ins a reviewer rejected are excluded. Students are identified by their MIU account:
// "mahmoud2406700@miuegypt.edu.eg" -> enrollment year 2024, university ID 06700.
const { displayMiuId } = require('../../public/assets/js/student-fields');
const {
  HEADER_ROW,
  PERSON,
  personCells,
  newWorkbook,
  formatSheet,
  summarySheet,
  colourAttendance,
  cairoTime,
  periodText,
  statusText
} = require('../reports/sheets');
const { eventRoleLabel, isOrganizer } = require('./attendance-participation');
const { checkedInAt, stayLabel } = require('./event-attendance-context');

function parseMiuAccount(email) {
  const local = String(email || '')
    .trim()
    .toLowerCase()
    .split('@')[0];
  const match = local.match(/(\d{2})(\d{5})$/);
  if (!match) return { account: local, enrollmentYear: '', universityId: '' };
  return { account: local, enrollmentYear: String(2000 + Number(match[1])), universityId: match[2] };
}

const { norm } = require('../platform/helpers');
const eventKeyOf = r =>
  `${r.clubId}:${r.itemType || 'event'}:${r.eventRequestId > 0 ? r.eventRequestId : `${r.eventTitle}|${r.eventDate}`}`;
// Students who scan: with an attendance task, or as president, vice president or head. Before 25 December 2026 a student with a task was saved as 'admin'.
const SCANNERS = ['student', 'president', 'vice_president', 'head', 'admin'];
// Whoever scanned others at an event was there and ran it, also without a check-in of their own (nobody can scan their own QR).
// isStudent: tells students from the administrator and the other staff who scan.
function withScanners(records, isStudent) {
  const scanned = new Map(),
    keyOf = (email, record) => `${norm(email)} ${eventKeyOf(record)}`;
  for (const r of records) {
    const { scannedBy, scannedByRole } = r.reverseAttendance || {},
      email = norm(scannedBy);
    if (!email || r.approvalStatus === 'rejected' || !SCANNERS.includes(scannedByRole) || !isStudent(email)) continue;
    const key = keyOf(email, r),
      { clubId, itemType, eventRequestId, eventTitle, eventDate, approvalStatus } = r;
    if (!scanned.has(key) || approvalStatus === 'approved')
      scanned.set(key, {
        clubId,
        itemType,
        eventRequestId,
        eventTitle,
        eventDate,
        approvalStatus,
        email,
        eventParticipation: { role: 'organizer' }
      });
  }
  const own = new Set(records.map(r => keyOf(r.email, r)));
  return [
    ...records.map(r => (scanned.has(keyOf(r.email, r)) && !isOrganizer(r) ? { ...r, eventParticipation: { role: 'organizer' } } : r)),
    ...[...scanned].filter(([key]) => !own.has(key)).map(([, record]) => record)
  ];
}

// records: AttendanceRecord rows; clubNames: Map(clubId -> name); profiles: Map(email -> StudentAccount)
function buildStudentAttendance(records, clubNames = new Map(), profiles = new Map(), endOf = () => '') {
  const students = new Map(),
    events = new Set();
  let checkIns = 0;
  for (const r of records) {
    const email = String(r.email || '')
      .trim()
      .toLowerCase();
    if (!email || r.approvalStatus === 'rejected') continue;
    const type = r.itemType || 'event';
    const eventKey = eventKeyOf(r);
    let s = students.get(email);
    if (!s) {
      const profile = profiles.get(email) || {},
        parsed = parseMiuAccount(email);
      s = {
        name: profile.name || r.name || parsed.account,
        email,
        account: parsed.account,
        phone: profile.phone || '',
        universityId: displayMiuId(r.universityId || profile.universityId, email),
        enrollmentYear: parsed.enrollmentYear,
        major: r.major || profile.major || '',
        club: profile.club || '',
        attended: 0,
        organized: 0,
        approved: 0,
        waiting: 0,
        clubs: new Set(),
        lastDate: '',
        events: [],
        keys: new Set()
      };
      students.set(email, s);
    }
    if (s.keys.has(eventKey)) continue; // one count per event, even if recorded twice
    s.keys.add(eventKey);
    events.add(eventKey);
    checkIns++;
    const club = r.clubId === 0 ? 'MIU events' : clubNames.get(r.clubId) || `Club ${r.clubId}`;
    s.attended++;
    if (isOrganizer(r)) s.organized++;
    if (r.approvalStatus === 'approved') s.approved++;
    else s.waiting++;
    s.clubs.add(club);
    if (String(r.eventDate || '') > s.lastDate) s.lastDate = String(r.eventDate || '');
    s.events.push({
      title: r.eventTitle || 'Event',
      club,
      date: r.eventDate || '',
      type: type === 'booth' ? 'Booth' : 'Event',
      role: eventRoleLabel(r),
      status: statusText(r.approvalStatus) || 'Recorded',
      checkedInAt: checkedInAt(r) ? new Date(r.attendedAt).toISOString() : '',
      checkedOutAt: r.checkedOutAt ? new Date(r.checkedOutAt).toISOString() : '',
      stayed: stayLabel(r, endOf(r))
    });
  }
  const list = [...students.values()]
    .map(({ keys, clubs, ...s }) => ({
      ...s,
      clubs: [...clubs].sort(),
      events: s.events.sort((a, b) => String(b.date).localeCompare(String(a.date)))
    }))
    .sort((a, b) => b.attended - a.attended || a.name.localeCompare(b.name));
  const byYear = {};
  for (const s of list) {
    const y = s.enrollmentYear || 'Unknown';
    byYear[y] ||= { students: 0, attended: 0 };
    byYear[y].students++;
    byYear[y].attended += s.attended;
  }
  const levels = { 1: 0, '2-4': 0, '5-9': 0, '10+': 0 };
  for (const s of list) levels[s.attended >= 10 ? '10+' : s.attended >= 5 ? '5-9' : s.attended >= 2 ? '2-4' : '1']++;
  return {
    totals: {
      students: list.length,
      checkIns,
      events: events.size,
      average: list.length ? Math.round((checkIns / list.length) * 10) / 10 : 0
    },
    byYear,
    levels,
    students: list
  };
}

// How active each member is in one club, from that club's records: email -> { events, booths, organized, rank }.
// Rank 1 attended the most; on a tie, whoever helped organize more. Someone who attended nothing has no rank.
function clubActivity(records, emails) {
  const active = buildStudentAttendance(withScanners(records, email => emails.has(email)))
    .students.filter(student => emails.has(student.email))
    .sort((a, b) => b.attended - a.attended || b.organized - a.organized);
  const result = new Map();
  active.forEach((student, index) => {
    const above = active[index - 1],
      tied = above && above.attended === student.attended && above.organized === student.organized;
    const booths = student.events.filter(event => event.type === 'Booth').length;
    result.set(student.email, {
      events: student.attended - booths,
      booths,
      organized: student.organized,
      rank: tied ? result.get(above.email).rank : index + 1
    });
  });
  return result;
}

async function studentAttendanceWorkbook(report, period = {}) {
  const book = newWorkbook(),
    { totals, byYear, levels, students } = report;
  const letterhead = { title: 'Student Attendance Report', subtitle: periodText(period) };
  const share = count => `${totals.students ? Math.round((count / totals.students) * 100) : 0}%`;
  summarySheet(
    book,
    [
      [
        ['Metric', 'Value', 'Details'],
        ['Students with recorded attendance', totals.students, 'Checked in, or scanned attendance, at one event or more.'],
        ['Total attendances', totals.checkIns, 'Each student is counted once per event. Rejected check-ins are excluded.'],
        ['Events with attendance', totals.events, 'Events and booths with at least one check-in.'],
        ['Average events per student', totals.average, '']
      ],
      ...(students.length
        ? [
            [
              ['Events attended', 'Students', 'Percentage of students'],
              ...Object.entries(levels).map(([range, count]) => [`${range} event${range === '1' ? '' : 's'}`, count, share(count)])
            ],
            [
              ['Enrollment year', 'Students', 'Total attendances'],
              ...Object.keys(byYear)
                .sort()
                .map(year => [year === 'Unknown' ? 'Not available' : year, byYear[year].students, byYear[year].attended])
            ]
          ]
        : [])
    ],
    letterhead
  );

  const columns = [...PERSON, 'Events attended', 'Events organized', 'Approved', 'Pending review', 'Last event date'],
    attended = PERSON.length + 1;
  const sheet = formatSheet(
    book,
    [columns, ...students.map(s => [...personCells(s), s.attended, s.organized, s.approved, s.waiting, s.lastDate])],
    'Students',
    letterhead
  );
  // Shade the "Events attended" cell: darker green = more events.
  const shades = ['FFE8F5E9', 'FFC8E6C9', 'FFA5D6A7', 'FF81C784'];
  students.forEach(({ attended: count }, index) => {
    const cell = sheet.getCell(HEADER_ROW + 1 + index, attended);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: shades[count >= 10 ? 3 : count >= 5 ? 2 : count >= 2 ? 1 : 0] } };
    cell.font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FF1B5E20' } };
  });

  colourAttendance(
    formatSheet(
      book,
      [
        [
          ...PERSON,
          'Event',
          'Organizing club',
          'Event type',
          'Event date',
          'Event role',
          'Checked in at',
          'Checked out at',
          'Time stayed',
          'Approval status'
        ],
        ...students.flatMap(s =>
          s.events.map(e => [
            ...personCells(s),
            e.title,
            e.club,
            e.type,
            e.date,
            e.role,
            cairoTime(e.checkedInAt),
            cairoTime(e.checkedOutAt),
            e.stayed,
            e.status
          ])
        )
      ],
      'Attendance details',
      letterhead
    )
  );
  book.views = [{ activeTab: 1 }];
  return book.xlsx.writeBuffer();
}

module.exports = { parseMiuAccount, withScanners, buildStudentAttendance, clubActivity, studentAttendanceWorkbook };
