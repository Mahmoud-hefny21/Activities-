// Graduate Students (Admin, PR and Dean): marks a student as graduated, and puts together everything they did.
// Graduation ends the club roles and memberships and deletes no history: rosters move to removedMembers, accepted
// applications become "removed", and the student account and every check-in stay as they are.
const crypto = require('node:crypto');
const { staffRoleAssignments } = require('../staff/staff-google-auth');
const { removeClubRoles } = require('../clubs/committee-heads');
const { endMembership } = require('../clubs/club-member-removal');
const { buildStudentAttendance, withScanners } = require('../attendance/student-attendance');
const { checkoutEndTimes } = require('../attendance/event-attendance-context');
const { displayMiuId, faculties, facultyName } = require('../../public/assets/js/student-fields');
const { CLUB_ROLES, takeSnapshot, snapshotOf, describe, restoreGraduate } = require('./graduation-undo');

const OTHER_MAJOR = 'Other or no major recorded';
const { fail, norm } = require('../platform/helpers');
const active = graduates => graduates.filter(graduate => !graduate.undoneAt);
// The year a student entered the university: the start of their MIU ID.
const batchOf = person => displayMiuId(person.universityId, person.email).match(/^(\d{4})\//)?.[1] || '';
const later = (a, b) => new Date(b.to || b.from || 0) - new Date(a.to || a.from || 0);

function createGraduates({
  Graduate,
  GraduateCertificate,
  Club,
  ClubAccount,
  Application,
  StudentAccount,
  AttendanceRecord,
  AttendanceAssignment,
  AttendanceActivityClosure,
  UniversityContent,
  AuditLog,
  isActivityEnded
}) {
  const major = value => facultyName(value) || String(value || '').trim();
  const clubRolesOf = (account, names) =>
    staffRoleAssignments(account)
      .filter(item => CLUB_ROLES[item.role])
      .map(item => ({
        clubId: item.clubId,
        club: names.get(item.clubId) || `Club ${item.clubId}`,
        role: CLUB_ROLES[item.role],
        committee: item.committee
      }));
  const recordsOf = people =>
    AttendanceRecord.find({
      $or: [
        { email: { $in: people.map(person => person.email) } },
        {
          studentAccountId: {
            $in: people
              .map(person => person.studentAccountId)
              .filter(Boolean)
              .map(String)
          }
        },
        { 'reverseAttendance.scannedBy': { $in: people.map(person => person.email) } }
      ]
    }).lean();

  // Every check-in of these graduates, and every event where they scanned others, as one record each, by the email of the graduate it belongs to.
  async function attendanceOf(people, names, details = false) {
    if (!people.length) return new Map();
    const { students, records } = await reportOf(people, await recordsOf(people), names, details);
    return new Map(
      students.map(student => [student.email, { ...student, records: records.filter(record => record.email === student.email) }])
    );
  }
  // A check-in belongs to the account it is linked to, also when it was saved under an older email.
  async function reportOf(people, found, names, details = false) {
    const byAccount = new Map(
      people.filter(person => person.studentAccountId).map(person => [String(person.studentAccountId), person.email])
    );
    const emails = new Set(people.map(person => person.email));
    const records = withScanners(
      found.map(record => ({ ...record, email: byAccount.get(String(record.studentAccountId)) || norm(record.email) })),
      email => emails.has(email)
    );
    const endOf = details ? await checkoutEndTimes(records, { Club, UniversityContent, AttendanceActivityClosure }) : undefined;
    return { records, students: buildStudentAttendance(records, names, new Map(), endOf).students };
  }

  async function list() {
    const graduates = active(await Graduate.find({}).sort({ graduatedAt: -1 }).lean());
    const attendance = await attendanceOf(graduates, new Map());
    const certificates = new Map();
    for (const { graduateId } of await GraduateCertificate.find({}).select('graduateId').lean())
      certificates.set(String(graduateId), (certificates.get(String(graduateId)) || 0) + 1);
    return graduates.map(graduate => ({
      id: String(graduate._id),
      name: graduate.name,
      email: graduate.email,
      universityId: displayMiuId(graduate.universityId, graduate.email),
      major: major(graduate.major),
      batch: batchOf(graduate),
      graduatedAt: graduate.graduatedAt,
      activities: attendance.get(graduate.email)?.attended || 0,
      certificates: certificates.get(String(graduate._id)) || 0
    }));
  }

  // The majors in the student records and the years their students entered. Text that names no major of the university is
  // left out here; a graduate who has it is still listed under it.
  async function majors() {
    const found = new Map();
    for (const student of await StudentAccount.find({}).select('email universityId major').lean()) {
      const name = facultyName(student.major),
        batch = batchOf(student);
      if (!name) continue;
      if (!found.has(name)) found.set(name, new Set());
      if (batch) found.get(name).add(batch);
    }
    return [...found].map(([name, batches]) => ({ name, batches: [...batches] }));
  }

  // Students who can be marked as graduated: student accounts, and club members who never signed in.
  // They come with every major of the university. Students whose typed major names none of them share one group.
  async function eligibleStudents() {
    const [clubs, applications, students, graduates, accounts] = await Promise.all([
      Club.find({}).select('id name memberRoster').lean(),
      Application.find({ status: { $in: ['accepted', 'pending'] } })
        .select('email studentName universityId major clubId status')
        .lean(),
      StudentAccount.find({}).select('email name universityId major').lean(),
      Graduate.find({}).select('email undoneAt').lean(),
      ClubAccount.find({}).select('email role clubId committee assignedClubIds roleAssignments').lean()
    ]);
    const names = new Map(clubs.map(club => [club.id, club.name])),
      graduated = new Set(active(graduates).map(item => item.email)),
      people = new Map();
    const add = (person, clubId) => {
      const email = norm(person.email);
      if (!email || graduated.has(email)) return;
      const known = people.get(email) || {
        email,
        name: person.name,
        universityId: displayMiuId(person.universityId, email),
        major: '',
        typedMajor: '',
        clubs: new Set(),
        roles: [],
        applications: []
      };
      known.major ||= facultyName(person.major);
      known.typedMajor ||= String(person.major || '').trim();
      known.universityId ||= displayMiuId(person.universityId, email);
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
      if (person)
        for (const { club, role, committee } of clubRolesOf(account, names)) {
          person.clubs.add(club);
          person.roles.push([role, committee, club].filter(Boolean).join(', '));
        }
    }
    return {
      majors: faculties.map(({ name }) => ({ name, batches: [] })),
      students: [...people.values()]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(person => ({
          ...person,
          major: person.major || OTHER_MAJOR,
          typedMajor: person.major ? '' : person.typedMajor,
          batch: batchOf(person),
          clubs: [...person.clubs].sort()
        }))
    };
  }

  // Runs in the caller's transaction, one query after another: it uses a single database connection.
  async function graduate({ email: input, by, session, recordClosedStaffAccount }) {
    const email = norm(input);
    if (!email.includes('@')) throw fail(400, 'Choose a student from the list.');
    const earlier = await Graduate.findOne({ email }).session(session).lean();
    if (earlier && !earlier.undoneAt) throw fail(409, 'This student is already marked as graduated.');
    const student = await StudentAccount.findOne({ email }).session(session).lean();
    const inRoster = await Club.find({ 'memberRoster.email': email }).select('id').session(session).lean();
    const applications = await Application.find({ email, status: 'accepted' }).session(session).lean();
    const waiting = await Application.find({ email, status: 'pending' }).session(session).lean();
    const account = await ClubAccount.findOne({ email }).session(session).lean();
    // Attendance tasks of events still to come end the way a president cancels them; tasks of past events stay.
    const tasks = (await AttendanceAssignment.find({ memberEmail: email }).session(session).lean()).filter(
      task => !isActivityEnded(task.eventDate)
    );
    const snapshot = await takeSnapshot({ Club, ClubAccount, session, email, account, applications: [...applications, ...waiting], tasks });
    const clubIds = [...new Set([...inRoster.map(club => club.id), ...applications.map(item => Number(item.clubId))])];
    const ended = [];
    const applied = applications[0] || waiting[0];
    let person = student || (applied && { ...applied, name: applied.studentName });
    for (const clubId of clubIds) {
      const club = await Club.findOne({ id: clubId }).select('id members memberRoster removedMembers').session(session);
      if (!club) continue;
      const accepted = await Application.find({ clubId, status: 'accepted' }).select('id email').session(session).lean();
      const matches = member => norm(member.email) === email;
      const member = Array.from(club.memberRoster || []).find(matches),
        application = applications.find(item => Number(item.clubId) === clubId);
      person ||= member;
      // An accepted application is newer than the roster, as in the members list.
      const removed = await endMembership({
        Application,
        session,
        club,
        accepted,
        matches,
        entry: {
          id: member?.id || `application-${application.id}`,
          name: person.name,
          email,
          committee: application?.committee || member?.committee || '',
          position: application?.memberPosition || member?.position || 'Member',
          source: 'graduated',
          joinedAt: member?.createdAt || application?.createdAt || null
        }
      });
      ended.push({ club, removed });
    }
    if (!person && clubRolesOf(account, new Map()).length) person = { ...account, name: account.name || email.split('@')[0] }; // a club role and nothing else
    if (!person) throw fail(404, 'This student was not found.');
    const names = new Map((await Club.find({}).select('id name').session(session).lean()).map(club => [club.id, club.name]));
    const roles = clubRolesOf(account, names);
    if (roles.length) {
      await removeClubRoles({ ClubAccount, session, email });
      await recordClosedStaffAccount(account, session);
    }
    const closed = waiting.map(item => item.id);
    if (closed.length)
      await Application.updateMany(
        { email, status: 'pending', id: { $in: closed } },
        { $set: { status: 'removed' }, $unset: { studentClubKey: 1 } },
        { session, runValidators: true }
      );
    for (const task of tasks) await AttendanceAssignment.deleteOne({ _id: task._id }, { session });
    const record = {
      email,
      studentAccountId: student?._id || null,
      name: person.name,
      universityId: displayMiuId(person.universityId, email),
      major: person.major || '',
      graduatedAt: new Date(),
      graduatedBy: by,
      roles,
      closedApplications: closed,
      snapshot
    };
    // Someone whose graduation was undone keeps their row, and with it their certificates.
    if (earlier)
      await Graduate.updateOne({ _id: earlier._id }, { $set: record, $unset: { undoneAt: 1 } }, { session, runValidators: true });
    const id = earlier?._id || (await Graduate.create([record], { session }))[0]._id;
    return { id: String(id), name: record.name, ended, closed };
  }

  async function find(id) {
    const graduate = /^[a-f0-9]{24}$/.test(String(id)) && (await Graduate.findOne({ _id: id }).lean());
    if (!graduate || graduate.undoneAt) throw fail(404, 'This graduate was not found.');
    return graduate;
  }
  // For a student marked by mistake: they are a student again with everything the graduation ended. In the caller's transaction.
  async function undo({ id, by, role, session }) {
    const graduate = await find(id);
    const { notes, ...restored } = await restoreGraduate({ Club, ClubAccount, Application, AttendanceAssignment, session, graduate });
    await Graduate.updateOne({ _id: graduate._id }, { $set: { undoneAt: new Date() }, $unset: { snapshot: 1 } }, { session });
    await AuditLog.create(
      [
        {
          id: Date.now() * 1000 + crypto.randomInt(1000),
          actorEmail: by,
          actorRole: role,
          action: 'graduation_undone',
          targetType: 'graduates',
          targetId: String(graduate._id),
          targetName: graduate.name,
          details: JSON.stringify({ student: graduate.email, graduatedAt: graduate.graduatedAt, roles: graduate.roles, notes }),
          timestamp: new Date()
        }
      ],
      { session }
    );
    return { name: graduate.name, email: graduate.email, notes, ...restored };
  }
  // What a certificate prints: the name and faculty of the student's own account, the real number of activities, how many
  // of them they organized, and their place among all students when it is one of the first three. Students with the same
  // number share a place; a place that more than three students reach is not a top 3, so it is left out.
  async function certificateFacts(graduate) {
    const accounts = await StudentAccount.find({}).select('email name major').lean(),
      account = accounts.find(item => norm(item.email) === graduate.email);
    const { students } = await reportOf(
      [...accounts.map(item => ({ email: norm(item.email), studentAccountId: item._id })), graduate],
      await AttendanceRecord.find({}).lean()
    );
    const own = students.find(student => student.email === graduate.email),
      count = own?.attended || 0;
    const reached = count && students.filter(student => student.attended >= count).length;
    return {
      name: account?.name || graduate.name,
      count,
      faculty: major(account?.major || graduate.major),
      organized: own?.organized || 0,
      rank: reached && reached <= 3 ? students.filter(student => student.attended > count).length + 1 : 0
    };
  }

  // One record across all clubs. Dates are given where the site has them.
  async function history(graduate) {
    const { email } = graduate;
    const clubs = await Club.find({}).select('id name memberRoster removedMembers').lean();
    const applications = await Application.find({ email, status: { $in: ['accepted', 'removed'] } })
      .select('id clubId committee memberPosition status studentAccountId createdAt')
      .lean();
    const account = await StudentAccount.findOne({ email }).select('name phone universityId major').lean();
    const names = new Map(clubs.map(club => [club.id, club.name])),
      memberships = [],
      told = new Set(graduate.closedApplications);
    const add = (club, { committee, position }, from, to, now = false) =>
      memberships.push({
        club,
        committee: committee || '',
        position: position || 'Member',
        from: from || null,
        to: to || null,
        current: now
      });
    for (const club of clubs) {
      for (const member of club.memberRoster || []) if (norm(member.email) === email) add(club.name, member, member.createdAt, null, true);
      for (const member of club.removedMembers || []) {
        if (norm(member.email) !== email || member.restoredAt) continue;
        const ids = member.applicationIds || [];
        ids.forEach(id => told.add(id));
        add(club.name, member, member.joinedAt || applications.find(item => ids.includes(item.id))?.createdAt, member.removedAt);
      }
    }
    for (const item of applications) {
      const club = names.get(item.clubId) || `Club ${item.clubId}`,
        current = item.status === 'accepted';
      if (told.has(item.id) || (current && memberships.some(row => row.current && row.club === club))) continue;
      add(club, { committee: item.committee, position: item.memberPosition }, item.createdAt, null, current);
    }
    const attended = (await attendanceOf([{ ...graduate, email }], names, true)).get(email);
    // A check-in keeps the clubs the student was in that day, so a membership that left no other trace is still listed.
    for (const club of new Set((attended?.records || []).flatMap(record => record.memberClubNames || [])))
      if (!memberships.some(row => row.club === club)) add(club, {}, null, null);
    return {
      id: String(graduate._id),
      name: account?.name || graduate.name,
      email,
      universityId: displayMiuId(graduate.universityId, email),
      major: major(account?.major || graduate.major),
      phone: account?.phone || '',
      graduatedAt: graduate.graduatedAt,
      graduatedBy: graduate.graduatedBy,
      roles: graduate.roles || [],
      returns: describe(snapshotOf(graduate, clubs, applications), names),
      complete: Boolean(graduate.snapshot),
      memberships: memberships.sort(later),
      activities: attended?.attended || 0,
      approved: attended?.approved || 0,
      waiting: attended?.waiting || 0,
      events: attended?.events || []
    };
  }

  return { list, majors, eligibleStudents, graduate, undo, find, certificateFacts, history };
}

module.exports = { createGraduates };
