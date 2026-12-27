// Undoing a graduation. The day someone graduates, a snapshot keeps what ends: the staff account with its club roles and
// permissions, the member rows, the applications and the attendance tasks. Undo puts exactly that back, or refuses with
// the reason and changes nothing.
const { staffRoleAssignments } = require('../staff/staff-google-auth');
const { restoreClubRoles } = require('../clubs/committee-heads');
const { restoreMembership } = require('../clubs/club-member-removal');
const { isCreated } = require('../clubs/club-committees');
const { headTitle, openBadges } = require('../clubs/member-badges');
const { bookedCounts } = require('../clubs/interview-slots');

const CLUB_ROLES = { president: 'President', vice_president: 'Vice President', head: 'Head' };
const { norm } = require('../platform/helpers');
const clubRoles = account => staffRoleAssignments(account).filter(item => CLUB_ROLES[item.role]);
const sameRole = (a, b) => a.role === b.role && a.clubId === b.clubId && norm(a.committee) === norm(b.committee);
const holdersOf = (accounts, role, except) =>
  accounts
    .filter(account => account.email !== except && clubRoles(account).some(item => sameRole(item, role)))
    .map(account => account.email);

// Taken before anything ends. applications: the accepted and waiting ones.
async function takeSnapshot({ Club, ClubAccount, session, email, account, applications, tasks }) {
  const roles = clubRoles(account),
    clubIds = new Set([...roles.map(item => item.clubId), ...applications.map(item => Number(item.clubId))]);
  const accounts = roles.length
    ? await ClubAccount.find({}).select('email role clubId committee assignedClubIds roleAssignments').session(session).lean()
    : [];
  const clubs = [];
  for (const club of await Club.find({}).select('id memberRoster committeeAvailability').session(session).lean()) {
    const members = (club.memberRoster || []).filter(member => norm(member.email) === email);
    if (members.length || clubIds.has(club.id))
      clubs.push({
        clubId: club.id,
        members,
        created: (club.committeeAvailability || []).filter(item => item.created).map(item => item.committee)
      });
  }
  return {
    account: roles.length ? account : null,
    holders: roles.map(role => holdersOf(accounts, role, email)),
    clubs,
    tasks,
    applications: applications.map(({ id, clubId, status, committee, memberPosition, studentClubKey = '' }) => ({
      id,
      clubId,
      status,
      committee: committee || '',
      position: memberPosition || 'Member',
      studentClubKey
    }))
  };
}

// The row of removedMembers that this graduation wrote in a club.
const endedRow = (club, { email, graduatedAt }) =>
  (club.removedMembers || []).find(
    row =>
      row.source === 'graduated' &&
      !row.restoredAt &&
      norm(row.email) === email &&
      Math.abs(new Date(row.removedAt) - new Date(graduatedAt)) < 60000
  );
const memberFrom = (row, graduate) => ({
  id: row.id,
  name: row.name,
  email: graduate.email,
  universityId: graduate.universityId || '',
  major: graduate.major || '',
  committee: row.committee || 'General',
  position: row.position || 'Member',
  ...(row.joinedAt ? { createdAt: row.joinedAt } : {})
});

// A graduation from before snapshots were kept: the same, from what it wrote down. applications: every one of the student.
function snapshotOf(graduate, clubs, applications) {
  if (graduate.snapshot) return graduate.snapshot;
  const keys = Object.fromEntries(Object.entries(CLUB_ROLES).map(([key, label]) => [label, key]));
  const assignments = (graduate.roles || []).map(({ role, clubId, committee }) => ({
    role: keys[role],
    clubId,
    assignedClubIds: [],
    committee: committee || ''
  }));
  const ended = clubs.map(club => ({ club, row: endedRow(club, graduate) })).filter(({ row }) => row);
  const accepted = new Set(ended.flatMap(({ row }) => row.applicationIds || [])),
    waiting = new Set(graduate.closedApplications);
  return {
    account: assignments.length ? { email: graduate.email, roleAssignments: assignments } : null,
    holders: null,
    tasks: [],
    clubs: ended.map(({ club, row }) => ({
      clubId: club.id,
      created: [],
      members: String(row.id).startsWith('application-') ? [] : [memberFrom(row, graduate)]
    })),
    applications: applications
      .filter(item => accepted.has(item.id) || waiting.has(item.id))
      .map(item => ({
        id: item.id,
        clubId: item.clubId,
        status: accepted.has(item.id) ? 'accepted' : 'pending',
        committee: item.committee || '',
        position: item.memberPosition || 'Member',
        studentClubKey: item.studentAccountId ? `${item.studentAccountId}:${item.clubId}` : ''
      }))
  };
}

// What comes back, for the question before it.
function describe(snapshot, names) {
  const club = id => names.get(id) || `Club ${id}`,
    words = (...parts) => parts.filter(Boolean).join(' · ');
  const accepted = snapshot.applications.filter(item => item.status === 'accepted');
  const members = new Map([
    ...snapshot.clubs.flatMap(({ clubId, members }) => members.map(member => [clubId, member])),
    ...accepted.map(item => [item.clubId, item])
  ]);
  return [
    ...clubRoles(snapshot.account).map(item => words(CLUB_ROLES[item.role], item.committee, club(item.clubId))),
    ...[...members].map(([clubId, member]) => words(`Member of ${club(clubId)}`, member.committee, member.position)),
    ...snapshot.applications.filter(item => item.status === 'pending').map(item => `Application to ${club(item.clubId)}`),
    ...snapshot.tasks.map(task => `Attendance task for ${task.eventTitle}`)
  ];
}

// Runs in the caller's transaction. Answers what changed and, in notes, the few things that could not come back.
async function restoreGraduate({ Club, ClubAccount, Application, AttendanceAssignment, session, graduate }) {
  const { email } = graduate,
    notes = [],
    problems = [];
  const clubs = new Map(
    (await Club.find({}).select('id name removedMembers committeeAvailability interviewSlots').session(session).lean()).map(club => [
      club.id,
      club
    ])
  );
  const current = new Map((await Application.find({ email }).session(session).lean()).map(item => [item.id, item]));
  const snapshot = snapshotOf(graduate, [...clubs.values()], [...current.values()]),
    roles = clubRoles(snapshot.account);
  const accounts = roles.length
    ? await ClubAccount.find({}).select('email role clubId committee assignedClubIds roleAssignments').session(session).lean()
    : [];

  const gone = new Set([...roles, ...snapshot.clubs, ...snapshot.applications].map(item => item.clubId).filter(id => !clubs.has(id)));
  if (gone.size)
    notes.push(
      `${gone.size === 1 ? 'One of their clubs was' : `${gone.size} of their clubs were`} deleted since then, so nothing comes back there.`
    );
  const memberIn = clubId => {
    const accepted = snapshot.applications.find(item => item.status === 'accepted' && item.clubId === clubId);
    return accepted || snapshot.clubs.find(item => item.clubId === clubId)?.members[0];
  };
  for (const [index, role] of roles.entries()) {
    const club = clubs.get(role.clubId);
    if (!club || role.role === 'vice_president') continue; // a club can have more than one vice president
    const before = snapshot.holders?.[index];
    let others = holdersOf(accounts, role, email).filter(holder => !before?.includes(holder));
    if (role.role === 'president') {
      if (before && others.length) problems.push(`${club.name} has a new president (${others.join(', ')}).`);
    } else if (others.length && headTitle(memberIn(role.clubId)) === 'Head') {
      const badges = await openBadges({ Club, Application, clubId: role.clubId, session });
      others = others.filter(holder => headTitle(badges.get(holder)) === 'Head');
      if (others.length) problems.push(`${role.committee} in ${club.name} has a new head (${others.join(', ')}).`);
    }
  }
  for (const { clubId, created } of snapshot.clubs) {
    const club = clubs.get(clubId),
      used = [memberIn(clubId), ...roles.filter(item => item.clubId === clubId)].map(item => norm(item?.committee));
    for (const committee of created)
      if (club && used.includes(norm(committee)) && !isCreated(club, committee))
        problems.push(`The committee ${committee} of ${club.name} was removed or renamed.`);
  }
  if (problems.length)
    throw Object.assign(
      new Error(
        `Nothing was changed. ${graduate.name} cannot get everything back: ${problems.join(' ')} Correct this first, then undo the graduation again.`
      ),
      { status: 409 }
    );

  if (roles.some(item => clubs.has(item.clubId))) {
    const kept = staffRoleAssignments(snapshot.account).filter(item => !CLUB_ROLES[item.role] || clubs.has(item.clubId));
    await restoreClubRoles({ ClubAccount, session, account: { ...snapshot.account, roleAssignments: kept } });
  }
  const applications = [];
  for (const item of snapshot.applications) {
    const now = current.get(item.id),
      club = clubs.get(item.clubId);
    if (!club) continue;
    if (now?.status !== 'removed') {
      notes.push(`Their application to ${club.name} was deleted${item.status === 'accepted' ? '; the membership itself came back' : ''}.`);
      continue;
    }
    const slot =
      item.status === 'pending' && now.interviewSlotId && (club.interviewSlots || []).find(entry => entry?.id === now.interviewSlotId);
    const full = slot && ((await bookedCounts(Application, club.id)).get(slot.id) || 0) >= slot.capacity;
    if (full) notes.push(`Their interview time in ${club.name} was taken: they need to choose another one.`);
    const change = {
      status: item.status,
      ...(item.studentClubKey ? { studentClubKey: item.studentClubKey } : {}),
      ...(full ? { slot: '', interviewSlotId: '' } : {})
    };
    await Application.updateOne({ id: item.id, status: 'removed' }, { $set: change }, { session, runValidators: true });
    applications.push({ id: item.id, ...change });
  }
  const restored = [];
  for (const { clubId, members } of snapshot.clubs) {
    if (!clubs.has(clubId)) continue;
    const row = endedRow(clubs.get(clubId), graduate),
      accepted = snapshot.applications.some(item => item.clubId === clubId && item.status === 'accepted');
    const lost =
      !members.length &&
      accepted &&
      !applications.some(
        item => item.status === 'accepted' && snapshot.applications.some(saved => saved.id === item.id && saved.clubId === clubId)
      );
    if (members.length || accepted)
      restored.push(
        await restoreMembership({
          Club,
          Application,
          session,
          clubId,
          members: lost && row ? [memberFrom(row, graduate)] : members,
          isEnded: item => item.source === 'graduated' && !item.restoredAt && norm(item.email) === email
        })
      );
  }
  for (const { __v, updatedAt, ...task } of snapshot.tasks) {
    if (!clubs.has(task.clubId)) continue;
    await AttendanceAssignment.create([task], { session }); // several members can have the task of one event
  }
  return { clubs: restored, applications, notes };
}

module.exports = { CLUB_ROLES, takeSnapshot, snapshotOf, describe, restoreGraduate };
