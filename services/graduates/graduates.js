// Graduate Students (Admin, PR and Dean): marks a student as graduated, and puts together everything they did.
// Graduation ends the club roles and memberships and deletes no history: rosters move to removedMembers, accepted
// applications become "removed", and the student account and every check-in stay as they are.
const { staffRoleAssignments } = require('../staff/staff-google-auth');
const { removeClubRoles } = require('../clubs/committee-heads');
const { endMembership } = require('../clubs/club-member-removal');
const { buildStudentAttendance } = require('../attendance/student-attendance');
const { checkoutEndTimes } = require('../attendance/event-attendance-context');
const { displayMiuId, facultyName } = require('../../public/assets/js/student-fields');
const { matchesSearch } = require('../../public/assets/js/search-text');

const CLUB_ROLES = { president: 'President', vice_president: 'Vice President', head: 'Head' };
const RESULTS = 20;
const fail = (status, message) => Object.assign(new Error(message), { status });
const norm = value => String(value || '').trim().toLowerCase();
const later = (a, b) => (new Date(b.to || b.from || 0)) - (new Date(a.to || a.from || 0));

function createGraduates({ Graduate, GraduateCertificate, Club, ClubAccount, Application, StudentAccount, AttendanceRecord, AttendanceAssignment, UniversityContent, isActivityEnded }) {
  const major = value => facultyName(value) || String(value || '').trim();
  const clubRolesOf = (account, names) => staffRoleAssignments(account).filter(item => CLUB_ROLES[item.role])
    .map(item => ({ clubId: item.clubId, club: names.get(item.clubId) || `Club ${item.clubId}`, role: CLUB_ROLES[item.role], committee: item.committee }));
  const recordsOf = people => AttendanceRecord.find({ $or: [{ email: { $in: people.map(person => person.email) } },
    { studentAccountId: { $in: people.map(person => person.studentAccountId).filter(Boolean).map(String) } }] }).lean();

  // Every check-in of these graduates as one record each, by the email of the graduate it belongs to.
  async function attendanceOf(people, names, details = false) {
    if (!people.length) return new Map();
    const byAccount = new Map(people.filter(person => person.studentAccountId).map(person => [String(person.studentAccountId), person.email]));
    const records = (await recordsOf(people)).map(record => ({ ...record, email: byAccount.get(String(record.studentAccountId)) || norm(record.email) }));
    const endOf = details ? await checkoutEndTimes(records, { Club, UniversityContent }) : undefined;
    const report = buildStudentAttendance(records, names, new Map(), endOf);
    return new Map(report.students.map(student => [student.email, { ...student, records }]));
  }
  const clubNames = async () => new Map((await Club.find({}).select('id name').lean()).map(club => [club.id, club.name]));

  async function list() {
    const graduates = await Graduate.find({}).sort({ graduatedAt: -1 }).lean();
    const attendance = await attendanceOf(graduates, new Map());
    const certificates = new Map();
    for (const { graduateId } of await GraduateCertificate.find({}).select('graduateId').lean()) certificates.set(String(graduateId), (certificates.get(String(graduateId)) || 0) + 1);
    return graduates.map(graduate => ({ id: String(graduate._id), name: graduate.name, email: graduate.email, universityId: displayMiuId(graduate.universityId, graduate.email),
      major: major(graduate.major), graduatedAt: graduate.graduatedAt, activities: attendance.get(graduate.email)?.attended || 0, certificates: certificates.get(String(graduate._id)) || 0 }));
  }

  // Students who can be marked as graduated: student accounts, and club members who never signed in.
  async function searchStudents(query) {
    const [clubs, applications, students, graduates, accounts] = await Promise.all([
      Club.find({}).select('id name memberRoster').lean(), Application.find({ status: { $in: ['accepted', 'pending'] } }).select('email studentName universityId major clubId status').lean(),
      StudentAccount.find({}).select('email name universityId major').lean(), Graduate.find({}).select('email').lean(),
      ClubAccount.find({}).select('email role clubId committee assignedClubIds roleAssignments').lean()
    ]);
    const names = new Map(clubs.map(club => [club.id, club.name])), graduated = new Set(graduates.map(item => item.email)), people = new Map();
    const add = (person, clubId) => {
      const email = norm(person.email);
      if (!email || graduated.has(email)) return;
      const known = people.get(email) || { email, name: person.name, universityId: displayMiuId(person.universityId, email), major: '', clubs: new Set(), roles: [], applications: [] };
      known.major ||= major(person.major);
      if (clubId !== undefined) known.clubs.add(names.get(clubId) || `Club ${clubId}`);
      people.set(email, known);
    };
    for (const student of students) add(student);
    for (const club of clubs) for (const member of club.memberRoster || []) add(member, club.id);
    for (const application of applications) {
      const accepted = application.status === 'accepted';
      add({ ...application, name: application.studentName }, accepted ? application.clubId : undefined);
      if (!accepted) people.get(norm(application.email))?.applications.push(names.get(application.clubId) || `Club ${application.clubId}`);
    }
    for (const account of accounts) {
      const person = people.get(norm(account.email));
      if (person) for (const { club, role, committee } of clubRolesOf(account, names)) { person.clubs.add(club); person.roles.push([role, committee, club].filter(Boolean).join(', ')); }
    }
    return [...people.values()].filter(person => matchesSearch(query, person.name, person.email, person.universityId))
      .sort((a, b) => a.name.localeCompare(b.name)).slice(0, RESULTS).map(person => ({ ...person, clubs: [...person.clubs].sort() }));
  }

  // Runs in the caller's transaction, one query after another: it uses a single database connection.
  async function graduate({ email: input, by, session, recordClosedStaffAccount }) {
    const email = norm(input);
    if (!email.includes('@')) throw fail(400, 'Choose a student from the list.');
    if (await Graduate.findOne({ email }).session(session).lean()) throw fail(409, 'This student is already marked as graduated.');
    const student = await StudentAccount.findOne({ email }).session(session).lean();
    const inRoster = await Club.find({ 'memberRoster.email': email }).select('id').session(session).lean();
    const applications = await Application.find({ email, status: 'accepted' }).session(session).lean();
    const waiting = await Application.find({ email, status: 'pending' }).session(session).lean();
    const clubIds = [...new Set([...inRoster.map(club => club.id), ...applications.map(item => Number(item.clubId))])];
    const ended = [];
    const applied = applications[0] || waiting[0];
    let person = student || applied && { ...applied, name: applied.studentName };
    for (const clubId of clubIds) {
      const club = await Club.findOne({ id: clubId }).select('id members memberRoster removedMembers').session(session);
      if (!club) continue;
      const accepted = await Application.find({ clubId, status: 'accepted' }).select('id email').session(session).lean();
      const matches = member => norm(member.email) === email;
      const member = Array.from(club.memberRoster || []).find(matches), application = applications.find(item => Number(item.clubId) === clubId);
      person ||= member;
      // An accepted application is newer than the roster, as in the members list.
      const removed = await endMembership({ Application, session, club, accepted, matches, entry: {
        id: member?.id || `application-${application.id}`, name: person.name, email,
        committee: application?.committee || member?.committee || '', position: application?.memberPosition || member?.position || 'Member',
        memberType: application?.memberType || member?.memberType || 'new', source: 'graduated', joinedAt: member?.createdAt || application?.createdAt || null
      } });
      ended.push({ club, removed });
    }
    if (!person) throw fail(404, 'This student was not found.');
    const names = new Map((await Club.find({}).select('id name').session(session).lean()).map(club => [club.id, club.name]));
    const account = await ClubAccount.findOne({ email }).session(session).lean(), roles = clubRolesOf(account, names);
    if (roles.length) {
      await removeClubRoles({ ClubAccount, session, email });
      await recordClosedStaffAccount(account, session);
    }
    const closed = waiting.map(item => item.id);
    if (closed.length) await Application.updateMany({ email, status: 'pending', id: { $in: closed } }, { $set: { status: 'removed' }, $unset: { studentClubKey: 1 } }, { session, runValidators: true });
    // Attendance tasks of events still to come end the way a president cancels them; tasks of past events stay.
    for (const task of await AttendanceAssignment.find({ memberEmail: email }).session(session).lean()) {
      if (!isActivityEnded(task.eventDate)) await AttendanceAssignment.deleteOne({ _id: task._id }, { session });
    }
    const [created] = await Graduate.create([{ email, studentAccountId: student?._id || null, name: person.name, universityId: displayMiuId(person.universityId, email),
      major: person.major || '', graduatedAt: new Date(), graduatedBy: by, roles, closedApplications: closed }], { session });
    return { id: String(created._id), name: created.name, ended, closed };
  }

  async function find(id) {
    const graduate = /^[a-f0-9]{24}$/.test(String(id)) && await Graduate.findOne({ _id: id }).lean();
    if (!graduate) throw fail(404, 'This graduate was not found.');
    return graduate;
  }
  // For a student marked by mistake. Only the mark goes: club roles, memberships and applications that ended stay ended.
  async function undo(id) {
    const graduate = await find(id);
    const { deletedCount } = await Graduate.deleteOne({ _id: graduate._id });
    if (!deletedCount) throw fail(404, 'This graduate was not found.');
    return { name: graduate.name };
  }
  // What a certificate prints: the name of the student's own account and the real number of activities.
  async function certificateFacts(graduate) {
    const account = await StudentAccount.findOne({ email: graduate.email }).select('name').lean();
    const attendance = await attendanceOf([graduate], new Map());
    return { name: account?.name || graduate.name, count: attendance.get(graduate.email)?.attended || 0 };
  }

  // One record across all clubs. Dates are given where the site has them.
  async function history(graduate) {
    const { email } = graduate;
    const clubs = await Club.find({}).select('id name memberRoster removedMembers').lean();
    const applications = await Application.find({ email, status: { $in: ['accepted', 'removed'] } }).select('id clubId committee memberPosition status createdAt').lean();
    const account = await StudentAccount.findOne({ email }).select('name phone universityId major').lean();
    const names = new Map(clubs.map(club => [club.id, club.name])), memberships = [], told = new Set(graduate.closedApplications);
    const add = (club, { committee, position }, from, to, now = false) => memberships.push({ club, committee: committee || '', position: position || 'Member', from: from || null, to: to || null, current: now });
    for (const club of clubs) {
      for (const member of club.memberRoster || []) if (norm(member.email) === email) add(club.name, member, member.createdAt, null, true);
      for (const member of club.removedMembers || []) {
        if (norm(member.email) !== email) continue;
        const ids = member.applicationIds || [];
        ids.forEach(id => told.add(id));
        add(club.name, member, member.joinedAt || applications.find(item => ids.includes(item.id))?.createdAt, member.removedAt);
      }
    }
    for (const item of applications) {
      const club = names.get(item.clubId) || `Club ${item.clubId}`, current = item.status === 'accepted';
      if (told.has(item.id) || current && memberships.some(row => row.current && row.club === club)) continue;
      add(club, { committee: item.committee, position: item.memberPosition }, item.createdAt, null, current);
    }
    const attended = (await attendanceOf([{ ...graduate, email }], names, true)).get(email);
    // A check-in keeps the clubs the student was in that day, so a membership that left no other trace is still listed.
    for (const club of new Set((attended?.records || []).flatMap(record => record.memberClubNames || []))) if (!memberships.some(row => row.club === club)) add(club, {}, null, null);
    return { id: String(graduate._id), name: account?.name || graduate.name, email, universityId: displayMiuId(graduate.universityId, email), major: major(account?.major || graduate.major), phone: account?.phone || '',
      graduatedAt: graduate.graduatedAt, graduatedBy: graduate.graduatedBy, roles: graduate.roles || [], memberships: memberships.sort(later),
      activities: attended?.attended || 0, approved: attended?.approved || 0, waiting: attended?.waiting || 0, events: attended?.events || [] };
  }

  return { list, searchStudents, graduate, undo, find, certificateFacts, history };
}

module.exports = { createGraduates };
