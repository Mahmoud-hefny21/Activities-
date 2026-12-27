const { normalizeMiuId } = require('../../public/assets/js/student-fields');
const { graduatedAmong } = require('../graduates/graduate-check');
const { HEADER_ROW, PERSON, personCells, newWorkbook, formatSheet, summarySheet, paint } = require('../reports/sheets');
const MEMBER_HEADERS = [...PERSON, 'Committee', 'Position', 'Member type', 'Joined through', 'Joined on'];
// Only in the Faculty Advisor's file: how active each member is, as on the advisor's page (clubActivity).
const ACTIVITY_HEADERS = ['Events attended', 'Booths attended', 'Events organized', 'Rank'];

// Orange cell: a university ID that could not be normalized.
function flagInvalidCells(sheet) {
  let flagged = 0;
  sheet.getColumn(PERSON.indexOf('University ID') + 1).eachCell((cell, row) => {
    if (row > HEADER_ROW && String(cell.value ?? '').trim() && normalizeMiuId(cell.value) === null) {
      paint(cell, 'flag');
      flagged++;
    }
  });
  return flagged;
}

// "2026-10-10T03:09:05.616Z" -> "10 Oct 2026" (Cairo date).
function joinedOn(value) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

function activityCells(activity, member) {
  const {
    events = 0,
    booths = 0,
    organized = 0,
    rank = ''
  } = activity.get(
    String(member.email || '')
      .trim()
      .toLowerCase()
  ) || {};
  return [events, booths, organized, rank];
}

function memberRow(member, club) {
  return [
    ...personCells({ ...member, club }),
    member.committee || '',
    member.position || 'Member',
    member.memberType === 'senior' ? 'Senior' : 'New',
    member.source === 'accepted-application' ? 'Application' : 'Added by club',
    joinedOn(member.createdAt)
  ];
}

const byCommitteeThenName = (a, b) =>
  String(a.committee || '').localeCompare(String(b.committee || '')) || String(a.name || '').localeCompare(String(b.name || ''));

// Excel sheet names: max 31 characters, no []:*?/\ and unique within the workbook.
function sheetName(name, used) {
  const base =
    String(name || 'Club')
      .replace(/[[\]:*?/\\]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 31) || 'Club';
  let candidate = base;
  for (let n = 2; used.has(candidate.toLowerCase()); n++) candidate = `${base.slice(0, 31 - String(n).length - 1)} ${n}`;
  used.add(candidate.toLowerCase());
  return candidate;
}

// clubs: [{ name, members: [...] }] — one sheet per club, plus a summary and (for several clubs) an all-members sheet.
async function clubMembersWorkbook(clubs, activity) {
  const headers = [...MEMBER_HEADERS, ...(activity ? ACTIVITY_HEADERS : [])];
  const workbook = newWorkbook(),
    used = new Set(['summary', 'all members']),
    several = clubs.length > 1;
  const letterhead = { title: 'Club Members Report', subtitle: several ? 'All clubs' : clubs[0].name };
  const summary = [['Club', 'Members', 'New members', 'Senior members', 'Committees']];
  for (const club of clubs) {
    const committees = new Set(club.members.map(member => String(member.committee || '').trim()).filter(Boolean));
    const senior = club.members.filter(member => member.memberType === 'senior').length;
    summary.push([club.name, club.members.length, club.members.length - senior, senior, committees.size]);
  }
  if (several) summary.push(['Total', ...[1, 2, 3, 4].map(i => summary.slice(1).reduce((n, row) => n + row[i], 0))]);
  const overview = summarySheet(workbook, [summary], letterhead);
  if (several) overview.lastRow.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FF172033' } };
  const rowsOf = club =>
    [...club.members]
      .sort(byCommitteeThenName)
      .map(member => [...memberRow(member, club.name), ...(activity ? activityCells(activity, member) : [])]);
  if (several) flagInvalidCells(formatSheet(workbook, [headers, ...clubs.flatMap(rowsOf)], 'All members', letterhead));
  let flagged = 0;
  for (const club of clubs)
    flagged += flagInvalidCells(
      formatSheet(workbook, [headers, ...rowsOf(club)], sheetName(club.name, used), { ...letterhead, subtitle: club.name })
    );
  if (flagged) {
    const note = overview.addRow([
      `${flagged} orange cell${flagged === 1 ? '' : 's'}`,
      'University ID not in the standard form (for example, 2024/06700).'
    ]);
    paint(note.getCell(1), 'flag');
    note.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF172033' } };
  }
  workbook.views = [{ activeTab: 1 }];
  return workbook.xlsx.writeBuffer();
}

const APPLICATION_FIELDS = 'id clubId studentName email universityId major phone committee memberPosition updatedAt';

async function sendMembersWorkbook(res, { Club, Application, Graduate, buildClubMemberListing }, clubFilter, label, activity) {
  const clubDocs = await Club.find(clubFilter).select('id name memberRoster').sort({ name: 1 }).lean();
  if (!clubDocs.length) return res.status(404).json({ message: 'No clubs found.' });
  const clubIds = clubDocs.map(club => Number(club.id));
  const acceptedApplications = await Application.find({ clubId: { $in: clubIds }, status: 'accepted' })
    .select(APPLICATION_FIELDS)
    .sort({ updatedAt: -1 })
    .lean();
  const clubsForSheet = clubDocs.map(club => ({
    name: club.name || `Club ${club.id}`,
    members: buildClubMemberListing(
      club,
      acceptedApplications.filter(application => Number(application.clubId) === Number(club.id))
    ).members
  }));
  // Graduating already takes a student out of their clubs; this also covers a name a club still has in its old list.
  const graduated = await graduatedAmong(
    Graduate,
    clubsForSheet.flatMap(club => club.members.map(member => member.email))
  );
  for (const club of clubsForSheet)
    club.members = club.members.filter(
      member =>
        !graduated.has(
          String(member.email || '')
            .trim()
            .toLowerCase()
        )
    );
  const buffer = await clubMembersWorkbook(clubsForSheet, activity);
  const name = label || clubsForSheet[0].name;
  const slug =
    String(name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'club';
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${slug}-members-${new Date().toISOString().slice(0, 10)}.xlsx"`);
  return res.send(Buffer.from(buffer));
}

const exportFailed = (res, error) => {
  console.error('Club members export failed:', error.name);
  return res.status(503).json({ message: 'Could not create the members Excel file right now.' });
};

const membersHandler = (deps, clubFilter, label) => async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (!deps.requireLiveDatabase(res)) return;
    return await sendMembersWorkbook(res, deps, clubFilter(req), label, req.memberActivity);
  } catch (error) {
    return exportFailed(res, error);
  }
};

// Presidents: GET /api/club/members.xlsx — only the club whose dashboard is open (from the server-side session).
// The same file for a Faculty Advisor: the returned handler, behind the advisor's own check.
function registerClubMembersExport(app, deps) {
  const handler = membersHandler(deps, req => ({ id: Number(req.clubAccount.clubId) }));
  app.get('/api/club/members.xlsx', deps.requireClubAuth, deps.requireClubPresident, handler);
  return handler;
}

// Admin and PR: every active (not archived) club in one workbook. The caller registers it behind its own access check.
const allClubMembersHandler = deps => membersHandler(deps, () => ({ archivedAt: null }), 'all-clubs');

module.exports = { clubMembersWorkbook, sheetName, registerClubMembersExport, allClubMembersHandler };
