// Checks every member, student account, staff account and active club, and makes the saved data agree with itself:
// names, badges, dashboard roles, committees, member numbers, MIU IDs and majors. An older database first gets its
// missing tables and columns (database-structure.cjs).
// Trial run (saves nothing):  node "changed database script/fix-club-data.cjs"
// Save:                       node "changed database script/fix-club-data.cjs" --apply --database <name>
// Every deployment, "npm start" and fix-club-data.cmd run it with --auto, on the database in .env. Decided by the owner on 2026-12-25: --auto never
// replaces or deletes what is saved there, except expired rows, chosen staff passwords and old administrator sign-ins (remove-temporary-and-passwords.cjs) and the numbers of testing before 2026-12-26 (reset-test-numbers.cjs); the owner asked for both. It fills in what is empty; the rest is only printed ("LEFT AS IT IS") for a person to decide. Uses the site's own .env database settings. Nobody is removed and nobody loses a role. A second run finds nothing to do.
// The trial run makes the same changes in a transaction and rolls them back, so what it prints is what --apply saves.
const path = require('node:path');
const { committeeKey, sameCommittee, withoutHeadTitle } = require('../services/clubs/committee-match');
const badgeRules = require('../services/clubs/member-badges');
const committeeHeads = require('../services/clubs/committee-heads');
const { leadersByClub, countMembers } = require('../services/clubs/club-member-count');
const { staffRoleAssignments } = require('../services/staff/staff-google-auth');
const { facultyName, miuIdFromEmail } = require('../public/assets/js/student-fields');
const { personNameCase } = require('../services/clubs/excel-autofix');
const { CLUB_ROLES, clubsRunning } = require('../services/attendance/attendance-participation');
const structure = require('./database-structure.cjs');
const { removeTestEvents } = require('./remove-test-club-events.cjs');
const { removeOldNotifications } = require('./remove-old-notifications.cjs');
const { removeTestLeftovers } = require('./remove-test-leftovers.cjs');
const { fixTaglines } = require('./fix-taglines.cjs');
const { fixTexts } = require('./fix-club-texts.cjs');
const { resetTestNumbers, removeOldVisits } = require('./reset-test-numbers.cjs');
const { removeTestRole } = require('./remove-test-role.cjs');
const { CustomStaffRole } = require('../services/staff/custom-staff-role-model');
const { WorkflowDefinition } = require('../services/workflow/workflow-models');
const { fixWrongDetails, removePasswords, removeExpired } = require('./remove-temporary-and-passwords.cjs');
const { joinLeaders } = require('./add-leaders-to-members.cjs');
const { addSignedCertificate } = require('./add-signed-certificate.cjs');
const { connect, request } = require('../database/runtime');

const norm = value =>
  String(value || '')
    .trim()
    .toLowerCase();
const MIU_EMAIL = /^[a-z0-9._%+-]+@miuegypt\.edu\.eg$/;
const noCommittee = name => ['', 'general', 'board'].includes(norm(name));

// "2023-Pharmacy", "BI" and "computer science" -> the name the site's own list uses. Anything unclear stays as it is.
const SHORT_MAJORS = {
  bi: 'business intelligence',
  cs: 'computer science',
  'computer scienc': 'computer science',
  ece: 'electronics and communication engineering',
  dental: 'dentistry',
  masscomm: 'mass communication',
  'mass comm': 'mass communication',
  alsun: 'al-alsun',
  'faculty of al- alsun': 'al-alsun',
  bus: 'business administration',
  bussiness: 'business administration',
  'clinical pharmacy': 'pharmacy',
  'pharmacy (pharm-d)': 'pharmacy',
  'computer science / senior (fourth )': 'computer science',
  'computer science / third (junior)': 'computer science'
};
function standardMajor(value) {
  const typed = String(value || '').trim();
  const bare = typed
    .toLowerCase()
    .replace(/\(([^)]*\d[^)]*)\)/g, '$1')
    .replace(/\b\d+(st|nd|rd|th)?\b/g, ' ')
    .replace(/\b(year|level)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-/.,]+|[\s\-/.,]+$/g, '');
  return facultyName(typed) || facultyName(SHORT_MAJORS[bare] || bare) || typed;
}

// Decided by the owner on 2026-12-23: these names mean one committee. { club: { name written now: right name } }
const SAME_COMMITTEE = {
  DIMAS: { DI: 'Drug information', 'Drug info': 'Drug information' },
  'Kinetic Ground': { PR: 'Psychology & Research' },
  'MIU-MUNAL': { IT: 'Innovation & Technology' }
};
const decidedName = (clubName, committee) =>
  Object.entries(SAME_COMMITTEE[clubName] || {}).find(([from]) => norm(from) === norm(committee))?.[1] || '';

// Decided by the owner on 2026-12-23: a co-head whose badge names another committee than their dashboard leads the one on the
// badge, with the same dashboard as its Head. { club: { dashboard now: committee on the badge } }
const LEADS_BY_BADGE = { 'MIU Choir': { Vocalist: 'Marketing & Media' } };
const words = value =>
  String(value || '')
    .toLowerCase()
    .match(/[a-z]+/g) || [];
function committeeOnBadge(clubName, committee, position) {
  const to = Object.entries(LEADS_BY_BADGE[clubName] || {}).find(([from]) => norm(from) === norm(committee))?.[1] || '';
  return to && badgeRules.isHeadTitle(position) && words(to).every(word => words(position).includes(word)) ? to : '';
}

// Arabic names are typed in many ways: "Mohammed" and "Mohamed", "Eldeen" and "Elden" sound the same without their vowels.
const sound = word => {
  const plain = word.toLowerCase().replace(/[^\p{L}]/gu, '');
  return (
    plain
      .replace(/g/g, 'j')
      .replace(/[aeiou]/g, '')
      .replace(/(.)\1+/g, '$1') || plain
  );
};
const wordsOf = name => name.split(' ').filter(Boolean);

// names: every way one person's name is saved, the student account first. The fullest one wins, spelled like the
// student account. Decided by the owner on 2026-12-23: one email is one person, also when the names are different. Then the
// name that starts like the MIU email wins, or else the student account's: { name, other }.
function oneName(names, email = '') {
  const typed = [
    ...new Set(
      names.map(name =>
        String(name || '')
          .replace(/\([^)]*\)/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      )
    )
  ].filter(name => name && !/\d/.test(name) && norm(name) !== norm(email).split('@')[0]);
  if (!typed.length) return {};
  const joined = joinNames(typed[0], typed);
  if (!joined.other) return joined;
  const letters = norm(email)
      .split('@')[0]
      .replace(/[^a-z]/g, ''),
    likeEmail = typed.find(name => norm(wordsOf(name)[0]) === letters);
  return joinNames(likeEmail || typed[0], typed);
}
function joinNames(first, typed) {
  const base = wordsOf(first);
  let best = base,
    different = '';
  for (const other of typed) {
    const words = wordsOf(other);
    if (sound(first) === sound(other)) continue;
    let at = 0;
    const joined = words.map(word => (at < base.length && sound(word) === sound(base[at]) ? base[at++] : word));
    const shared = base.filter(word => words.some(item => sound(item) === sound(word))).length;
    if (sound(words[0]) !== sound(base[0]) || shared < Math.min(2, words.length, base.length)) {
      different ||= other;
      continue;
    }
    if (at === base.length && joined.length > best.length) best = joined;
  }
  return { name: personNameCase(best.join(' ')), ...(different ? { other: different } : {}) };
}

// What is wrong in one person's details. known: their one name, and the major and phone their other records have.
function tidyPerson(person, known = {}) {
  const right = {
    name: known.name || person.name || '',
    universityId: miuIdFromEmail(norm(person.email)) || person.universityId || '',
    major: standardMajor(person.major) || known.major || '',
    phone: person.phone || known.phone || ''
  };
  return Object.fromEntries(Object.entries(right).filter(([key, value]) => value && value !== person[key]));
}
// Only what is empty: what someone typed stays.
const fillPerson = (person, known) =>
  Object.fromEntries(Object.entries(tidyPerson(person, known)).filter(([key]) => !String(person[key] || '').trim()));
function describe(changes, was) {
  const filled = key => changes.filter((change, i) => change[key] && !was[i][key]).length,
    all = key => changes.filter(change => change[key]).length;
  return [
    [all('major') - filled('major'), 'majors written the standard way'],
    [filled('major'), 'missing majors filled in'],
    [filled('phone'), 'missing phone numbers filled in'],
    [all('name'), "names written like in the person's other records"],
    [all('universityId'), 'MIU IDs now match the MIU email']
  ]
    .filter(([count]) => count)
    .map(([count, text]) => `${count} ${text}`);
}

// "A.C" and "AC" are one committee; "DI" and "Drug info" may not be, so those are only listed.
// counts: Map(name -> people). used: names that a head or the club's settings already have.
function planSpellings(counts, used) {
  const names = [...counts.keys()].filter(name => !noCommittee(name)),
    rename = new Map(),
    ask = [];
  const best = (a, b) => used.has(b) - used.has(a) || counts.get(b) - counts.get(a) || a.length - b.length || a.localeCompare(b);
  for (const name of names) {
    const [target] = names.filter(other => committeeKey(other) && committeeKey(other) === committeeKey(name)).sort(best);
    if (!target || target === name) continue;
    if (used.has(name)) ask.push([name, target]);
    else rename.set(name, target);
  }
  names.forEach((a, i) =>
    names.slice(i + 1).forEach(b => {
      if (committeeKey(a) !== committeeKey(b) && sameCommittee(a, b)) ask.push([a, b]);
    })
  );
  return { rename, ask };
}

// Decided by the owner on 2026-12-23: a committee has one Head, and its other Heads are Co-Heads (the same dashboard).
// heads: [{ email, position }] of one committee in the order of the member list. The Head is the first whose badge names
// exactly this committee ("Event Planning Head" before "Event Planning (Coordination) Head"), or else the first.
function extraHeads(committee, heads) {
  const main = heads.filter(item => badgeRules.isHeadTitle(item.position) && badgeRules.headTitle(item) === 'Head');
  const keep = main.find(item => sameCommittee(withoutHeadTitle(item.position), committee)) || main[0];
  return main.filter(item => item !== keep);
}

// The same count as the site shows: the list, accepted students, and the president, vice presidents and heads.
async function memberTotal({ ClubAccount, session, clubId, roster, accepted }) {
  const joined = accepted.filter(item => item.status === 'accepted').map(item => norm(item.email));
  const staffAccounts = await ClubAccount.find({})
    .select('email role clubId committee assignedClubIds roleAssignments')
    .session(session)
    .lean();
  return countMembers({
    roster: Array.from(roster),
    acceptedEmails: joined,
    blankEmailCount: joined.filter(email => !email).length,
    leaders: leadersByClub(staffAccounts).get(clubId)
  });
}

// The part of fixClub that is safe on a database others work in: missing details, and the number of members (nobody types it).
async function fillClub({ Club, ClubAccount, Application, StudentAccount, Graduate, session, clubId, known = new Map() }) {
  const joined = await joinLeaders({ Club, ClubAccount, Application, StudentAccount, Graduate, session, clubId });
  const club = await Club.findOne({ id: clubId }).select('members memberRoster').session(session),
    changes = [],
    was = [];
  for (const member of club.memberRoster) {
    const change = fillPerson(member, known.get(norm(member.email)));
    if (!Object.keys(change).length) continue;
    was.push({ name: member.name, universityId: member.universityId, major: member.major, phone: member.phone });
    changes.push(change);
    Object.assign(member, change);
  }
  const fixed = describe(changes, was),
    accepted = await Application.find({ clubId, status: 'accepted' }).select('email status').session(session).lean();
  const total = await memberTotal({ ClubAccount, session, clubId, roster: club.memberRoster, accepted });
  if (club.members !== total) {
    fixed.push(`number of members: ${total} (was ${club.members})`);
    club.members = total;
  }
  if (fixed.length) await club.save({ session });
  return { fixed: [...joined, ...fixed], ask: [] };
}

async function fixClub({ Club, ClubAccount, Application, StudentAccount, Graduate, session, clubId, isAdmin, known = new Map() }) {
  const fixed = await joinLeaders({ Club, ClubAccount, Application, StudentAccount, Graduate, session, clubId }),
    ask = [];
  const club = await Club.findOne({ id: clubId }).session(session);
  const accepted = await Application.find({ clubId, status: { $in: ['accepted', 'pending'] } })
    .select('id email status studentName committee memberPosition')
    .session(session)
    .lean();
  const accounts = async () =>
    (
      await ClubAccount.find({ $or: [{ clubId }, { roleAssignments: { $elemMatch: { clubId } } }] })
        .session(session)
        .lean()
    ).map(account => ({
      email: norm(account.email),
      all: staffRoleAssignments(account),
      here: staffRoleAssignments(account).filter(item => item.clubId === clubId)
    }));

  // 1. One name for each committee: first the ones the owner decided, with their heads, badges, forms and settings.
  const right = name => decidedName(club.name, name),
    moved = new Map();
  const rename = (item, key) => {
    const to = right(item[key]);
    if (to) {
      moved.set(`"${item[key]}" is now "${to}"`, (moved.get(`"${item[key]}" is now "${to}"`) || 0) + 1);
      item[key] = to;
    }
    return to;
  };
  for (const member of club.memberRoster) {
    const to = rename(member, 'committee');
    if (to && badgeRules.isHeadTitle(member.position)) member.position = `${badgeRules.headTitle(member)} of ${to}`;
  }
  for (const item of club.applicationFields || []) rename(item, 'committee');
  // A committee has one status and one interview form: two of them are never joined by the script.
  for (const [list, key, what] of [
    [club.committeeAvailability || [], 'committee', 'application status'],
    [club.interviewForms || [], 'scope', 'interview form']
  ]) {
    for (const item of list) {
      if (right(item[key]) && list.some(other => norm(other[key]) === norm(right(item[key]))))
        ask.push(`"${item[key]}" and "${right(item[key])}" both have an ${what}: keep one`);
      else rename(item, key);
    }
  }
  for (const item of accepted) {
    const to = rename(item, 'committee');
    if (!to) continue;
    const position = badgeRules.isHeadTitle(item.memberPosition)
      ? { memberPosition: `${badgeRules.headTitle({ position: item.memberPosition })} of ${to}` }
      : {};
    await Application.updateOne({ id: item.id, clubId }, { $set: { committee: to, ...position } }, { session, runValidators: true });
  }
  for (const { email, here } of await accounts()) {
    const head = here.find(item => item.role === 'head'),
      to = head && right(head.committee);
    if (!to) continue;
    await committeeHeads.updateHead({ ClubAccount, session, oldEmail: email, email, clubId, committee: to });
    fixed.push(`${email}: heads ${to} (was ${head.committee})`);
  }
  if (moved.size) await club.save({ session });
  for (const [text, count] of moved) fixed.push(`committee ${text} (${count} places)`);

  const counts = new Map();
  for (const person of [...club.memberRoster, ...accepted]) counts.set(person.committee, (counts.get(person.committee) || 0) + 1);
  const used = new Set([
    ...(await accounts()).flatMap(account => account.here.filter(item => item.role === 'head').map(item => item.committee)),
    ...[...(club.committeeAvailability || []), ...(club.applicationFields || [])].map(item => item.committee),
    ...(club.interviewForms || []).map(item => item.scope)
  ]);
  const spellings = planSpellings(counts, used);
  for (const [from, to] of spellings.rename) {
    for (const member of club.memberRoster) if (member.committee === from) member.committee = to;
    for (const item of accepted)
      if (item.committee === from)
        await Application.updateOne({ id: item.id, clubId }, { $set: { committee: to } }, { session, runValidators: true });
    fixed.push(`committee "${from}" is written "${to}" (${counts.get(from)} people)`);
  }
  if (spellings.rename.size) await club.save({ session });
  for (const [a, b] of spellings.ask) ask.push(`"${a}" and "${b}" may be the same committee`);

  // 2. An accepted application is the live record of its member: the member list says the same.
  const badges = await badgeRules.openBadges({ Club, Application, clubId, session });
  for (const member of badges.roster) {
    const live = badges.get(member.email);
    if (norm(live?.position) === norm(member.position || 'Member') && norm(live?.committee) === norm(member.committee)) continue;
    await badges.set(member.email, live.position, live.committee);
    fixed.push(`${member.email}: the member list now says ${live.position}, ${live.committee}`);
  }

  // 3. A Vice President or Head badge opens its dashboard.
  const people = new Set(
    [
      ...badges.roster.map(member => norm(member.email)),
      ...accepted.filter(item => item.status === 'accepted').map(item => norm(item.email))
    ].filter(Boolean)
  );
  const before = new Map((await accounts()).map(account => [account.email, account.here]));
  for (const email of people) {
    const { position, committee } = badges.get(email),
      roles = (before.get(email) || []).map(item => item.role);
    const vice = badgeRules.isViceBadge(position) && !roles.includes('vice_president');
    const head = badgeRules.isHeadTitle(position) && !roles.includes('head');
    if (/^\s*(co[\s-]*)?president\s*$/i.test(position) && !roles.includes('president'))
      ask.push(`${email} has the President badge without the president's dashboard`);
    if (!vice && !head) continue;
    if (!MIU_EMAIL.test(email) || (head && noCommittee(committee))) {
      ask.push(`${email}: ${position} in ${committee || 'no committee'} cannot get a dashboard`);
      continue;
    }
    const change = { ClubAccount, session, email, clubId, blockedEmail: isAdmin };
    try {
      await (vice ? committeeHeads.addVicePresident(change) : committeeHeads.addHead({ ...change, committee }));
      fixed.push(`${email}: ${position} now opens ${vice ? 'the vice president dashboard' : `the ${committee} dashboard`}`);
    } catch (error) {
      if (!error.status) throw error;
      ask.push(`${email}: ${position}: ${error.message}`);
    }
  }

  // 4. Someone who has a role but a plain badge gets the badge. Developer accounts hold roles for testing: left alone.
  for (const { email, all, here } of await accounts()) {
    const current = badges.get(email),
      head = here.find(item => item.role === 'head');
    if (!current || !here.some(item => ['president', 'vice_president', 'head'].includes(item.role))) continue;
    if (head && badgeRules.isHeadBadge(current.position) && !sameCommittee(head.committee, current.committee))
      ask.push(`${email} heads ${head.committee} but is a member of ${current.committee}`);
    if (
      badgeRules.isBoardBadge(current.position) ||
      badgeRules.isHeadBadge(current.position) ||
      all.some(item => item.role === 'software_development')
    )
      continue;
    await badgeRules.followRoles(badges, email, [], here);
    const now = badges.get(email);
    if (now.position !== current.position) fixed.push(`${email}: the badge is now ${now.position} (was ${current.position})`);
  }

  // Decided by the owner on 2026-12-23: a "Board" badge means the Board, whatever committee it was saved in.
  for (const email of people) {
    const { position, committee } = badges.get(email);
    if (norm(position) !== 'board' || norm(committee) === 'board' || before.get(email)?.some(item => item.role === 'head')) continue;
    await badges.set(email, position, 'Board');
    fixed.push(`${email}: is on the Board now (was in ${committee || 'no committee'})`);
  }
  for (const { email, here } of await accounts()) {
    const head = here.find(item => item.role === 'head'),
      to = head && committeeOnBadge(club.name, head.committee, badges.get(email)?.position);
    if (!to) continue;
    const title = badgeRules.headTitle(badges.get(email));
    await committeeHeads.updateHead({ ClubAccount, session, oldEmail: email, email, clubId, committee: to });
    await badges.set(email, `${title} of ${to}`, to);
    fixed.push(`${email}: ${title} of ${to} now, with its dashboard (was ${head.committee})`);
  }
  // One Head for each committee.
  const committeesLed = new Map(),
    holding = new Map((await accounts()).map(account => [account.email, account]));
  for (const email of people) {
    const account = holding.get(email),
      role = account?.here.find(item => item.role === 'head');
    if (!role || account.all.some(item => item.role === 'software_development')) continue;
    committeesLed.set(norm(role.committee), [
      ...(committeesLed.get(norm(role.committee)) || []),
      { email, committee: role.committee, position: badges.get(email).position }
    ]);
  }
  for (const heads of committeesLed.values())
    for (const { email, committee, position } of extraHeads(heads[0].committee, heads)) {
      await badges.set(email, `Co-Head of ${committee}`, badges.get(email).committee);
      fixed.push(`${email}: the badge is now Co-Head of ${committee} (was ${position}): one Head for each committee`);
    }

  // 5. Member details, and the saved number of members.
  const last = await Club.findOne({ id: clubId }).select('members memberRoster').session(session);
  const changes = [],
    was = [];
  for (const member of last.memberRoster) {
    const change = tidyPerson(member, known.get(norm(member.email)));
    if (!Object.keys(change).length) continue;
    was.push({ name: member.name, universityId: member.universityId, major: member.major, phone: member.phone });
    changes.push(change);
    Object.assign(member, change);
  }
  for (const item of accepted) {
    const { name } = known.get(norm(item.email)) || {};
    if (item.status !== 'accepted' || !name || name === item.studentName) continue;
    await Application.updateOne({ id: item.id, clubId }, { $set: { studentName: name } }, { session, runValidators: true });
    fixed.push(`${item.email}: the application has the same name now`);
  }
  fixed.push(...describe(changes, was));
  const total = await memberTotal({ ClubAccount, session, clubId, roster: last.memberRoster, accepted });
  const countWrong = last.members !== total;
  if (countWrong) {
    fixed.push(`number of members: ${total} (was ${last.members})`);
    last.members = total;
  }
  if (changes.length || countWrong) await last.save({ session });

  // 6. What only a person can decide.
  const staff = await accounts(),
    developer = account => account.all.some(item => item.role === 'software_development');
  const holders = role => staff.filter(account => !developer(account) && account.here.some(item => item.role === role));
  if (holders('president').length !== 1) ask.push(`${holders('president').length} presidents`);
  if (!holders('vice_president').length) ask.push('no vice president');
  const noMajor = last.memberRoster.filter(member => !norm(member.major)).length;
  if (noMajor) ask.push(`${noMajor} members have no major in any record: they can add it in their profile`);
  const mainHeads = new Map();
  for (const { email, here } of staff)
    for (const item of here) {
      if (item.role === 'head' && !(badges.get(email) && badgeRules.headTitle(badges.get(email)) === 'Co-Head'))
        mainHeads.set(norm(item.committee), [...(mainHeads.get(norm(item.committee)) || []), email]);
    }
  for (const [committee, emails] of mainHeads)
    if (emails.length > 1) ask.push(`${committee} has ${emails.length} Heads, who is the Co-Head? ${emails.join(', ')}`);
  for (const member of last.memberRoster)
    if (norm(member.position) === 'board' && norm(member.committee) !== 'board')
      ask.push(`${member.email} has the badge "Board" in ${member.committee}: head, or on the Board?`);
  return { fixed, ask };
}

// Student accounts: the same rules. The student's own major and phone are never replaced by a club's.
async function fixStudents({ StudentAccount, session, known, tidy = tidyPerson }) {
  const changes = [],
    was = [],
    names = [];
  for (const student of await StudentAccount.find({}).select('email name universityId major phone').session(session).lean()) {
    const change = tidy(student, known.get(norm(student.email)));
    if (!Object.keys(change).length) continue;
    await StudentAccount.updateOne({ _id: student._id }, { $set: change }, { session, runValidators: true });
    was.push(student);
    changes.push(change);
    if (change.name) names.push(`${student.email}: "${student.name}" is now "${change.name}"`);
  }
  return { fixed: [...describe(changes, was), ...names], ask: [] };
}

// SSO is the last step of attendance now. Migration 019 approves what waited for the Dean in the column only; the site
// reads the record itself, where it would wait forever.
async function fixAttendance({ AttendanceRecord, AttendanceAssignment, Club, ClubAccount, Graduate, session }) {
  const waiting = (
    await request(session).query(
      "SELECT [_id] FROM dbo.AttendanceRecord WHERE JSON_VALUE([_payload], '$.approvalStatus') = N'pending_dean'"
    )
  ).recordset;
  for (const { _id } of waiting)
    await AttendanceRecord.updateOne({ _id }, { $set: { approvalStatus: 'approved' } }, { session, runValidators: true });
  const fixed = waiting.length ? [`${waiting.length} records that waited for the Dean are approved (SSO is the last step now)`] : [];
  // New check-ins save the student's permanent account; earlier ones get it here, by their MIU email.
  const unlinked = (
    await request(session)
      .query(`SELECT a.[_id], s.[_id] AS studentId FROM dbo.AttendanceRecord a JOIN dbo.StudentAccount s ON s.[email] = a.[email]
    WHERE a.[studentAccountId] IS NULL`)
  ).recordset;
  for (const { _id, studentId } of unlinked)
    await AttendanceRecord.updateOne({ _id }, { $set: { studentAccountId: studentId } }, { session, runValidators: true });
  if (unlinked.length) fixed.push(`${unlinked.length} check-ins are linked to their student account`);
  // Check-ins now save who ran the event. Earlier ones get it from the accepted attendance task and from the club role.
  const roles = missedRoles(
    await AttendanceRecord.find({}).select('clubId itemType eventRequestId email attendedAt eventParticipation').session(session).lean(),
    await AttendanceAssignment.find({ status: 'accepted' }).session(session).lean(),
    [
      ...(await ClubAccount.find({}).session(session).lean()),
      ...(await Graduate.find({}).session(session).lean()).map(graduate => graduate.snapshot?.account).filter(Boolean)
    ],
    await Club.find({}).select('id events').session(session).lean()
  );
  for (const { _id, role } of roles)
    await AttendanceRecord.updateOne({ _id }, { $set: { eventParticipation: { role } } }, { session, runValidators: true });
  if (roles.length) fixed.push(`${roles.length} check-ins of organizers, presidents, vice presidents and heads are saved with that role`);
  return { fixed, ask: [] };
}

// Nobody wrote down when a role was given. An account with one role got it when it was made, so only check-ins after that count.
function missedRoles(records, tasks, accounts, clubs) {
  const keyOf = (item, email) => `${norm(email)} ${item.clubId}:${item.itemType || 'event'}:${item.eventRequestId}`,
    taken = new Set(tasks.map(task => keyOf(task, task.memberEmail)));
  const held = new Map(),
    events = new Map(clubs.map(club => [club.id, club.events]));
  for (const account of accounts) {
    const [only, ...more] = staffRoleAssignments(account);
    if (only && !more.length && CLUB_ROLES.includes(only.role) && account.createdAt)
      held.set(`${norm(account.email)} ${only.clubId}`, { role: only.role, since: new Date(account.createdAt) });
  }
  return records
    .filter(record => record.clubId > 0 && ['attendee', undefined, null].includes(record.eventParticipation?.role))
    .flatMap(record => {
      const club = clubsRunning(record, events.get(record.clubId))
        .map(id => held.get(`${norm(record.email)} ${id}`))
        .find(item => item && item.since <= new Date(record.attendedAt));
      const role = taken.has(keyOf(record, record.email)) ? 'organizer' : club?.role;
      return role ? [{ _id: record._id, role }] : [];
    });
}

// Applications, check-ins and graduates keep the major that was saved with them: the same names there too.
async function fixSavedMajors({ models, session }) {
  const fixed = [];
  for (const [what, Model] of Object.entries(models)) {
    let changed = 0;
    for (const { _id, major } of await Model.find({}).select('major').session(session).lean()) {
      const right = standardMajor(major);
      if (!major || right === major) continue;
      await Model.updateOne({ _id }, { $set: { major: right } }, { session, runValidators: true });
      changed += 1;
    }
    if (changed) fixed.push(`${changed} ${what}: major written the standard way`);
  }
  return { fixed, ask: [] };
}

// Staff accounts as a whole: every role is real and points to a club that exists.
function checkStaff(accounts, clubs) {
  const ask = [],
    ids = new Set(clubs.map(club => club.id));
  for (const account of accounts) {
    const roles = staffRoleAssignments(account);
    if (!MIU_EMAIL.test(account.email)) ask.push(`${account.email} is not an MIU email`);
    if (!roles.length) ask.push(`${account.email} has no dashboard role`);
    for (const item of roles) {
      for (const id of [item.clubId, ...item.assignedClubIds])
        if (id && !ids.has(id)) ask.push(`${account.email}: ${item.role} of a club that does not exist (${id})`);
      if (item.role === 'head' && !norm(item.committee)) ask.push(`${account.email}: head without a committee`);
    }
  }
  const advised = new Set(
    accounts
      .flatMap(staffRoleAssignments)
      .filter(item => item.role === 'supervisor')
      .flatMap(item => item.assignedClubIds)
  );
  for (const club of clubs) if (!club.archivedAt && !advised.has(club.id)) ask.push(`${club.name} has no Faculty Advisor`);
  return ask;
}

async function main() {
  process.chdir(path.resolve(__dirname, '..'));
  require('dotenv').config({ quiet: true });
  const { sqlPrefix } = require('../database/config');
  const auto = process.argv.includes('--auto'),
    apply = auto || process.argv.includes('--apply'),
    named = process.argv[process.argv.indexOf('--database') + 1],
    database = process.env[`${sqlPrefix()}_DATABASE`];
  if (apply && !auto && (!process.argv.includes('--database') || named !== database))
    throw new Error(`Add --database ${database} to confirm the database to change.`);
  process.env[`${sqlPrefix()}_REQUEST_TIMEOUT_MS`] ||= '120000'; // the upgrade takes longer than a page
  const persistence = require('../database');
  if (auto) console.log(`Updating the database ${database}\n`);
  await connect({ readiness: false }); // an older database is not ready for the site yet
  const missing = await structure.missingStructure();
  for (const line of missing) console.log(`Structure: ${line}`);
  if (apply) {
    if (missing.length) {
      await structure.updateStructure();
      console.log('Structure: updated');
    }
  } else if (missing.length) {
    console.log(`${database}: the structure is updated first. The list of data fixes comes after that.`);
    process.exit(0);
  }
  // A new connection: the SQL above leaves settings behind (NOCOUNT) that make every save look like a conflict.
  await persistence.disconnect();
  await persistence.connect();
  const {
    Club,
    ClubAccount,
    Application,
    StudentAccount,
    AttendanceRecord,
    AttendanceAssignment,
    AttendanceSession,
    EventRegistration,
    UniversityContent,
    NotificationDispatch,
    ContentRequest,
    SpeakerInvite,
    AdminAuthState,
    SiteSetting
  } = require('../database/app-models');
  const { QuizSubmission } = require('../services/clubs/quiz-analytics');
  const { AccountPhoto } = require('../services/accounts/account-photo');
  const { StudentFeedback } = require('../services/content/student-feedback');
  const { CirclePass } = require('../services/attendance/circle-pass-model');
  const { WorkflowNotification } = require('../services/workflow/workflow-models');
  const { Graduate, CertificateFile, CertificateTemplate, GraduateCertificate } = require('../services/graduates/graduate-models');
  const adminEmail = norm(process.env.ADMIN_EMAIL);
  const allClubs = await Club.find({}).select('id name archivedAt members memberRoster').sort({ name: 1 }).lean(),
    clubs = allClubs.filter(club => !club.archivedAt);
  const accounts = await ClubAccount.find({}).select('email role clubId committee assignedClubIds roleAssignments').lean();
  const students = await StudentAccount.find({}).select('email name universityId major phone').lean();
  // What we know about each person: their own account first, then the clubs they are in.
  const known = new Map();
  for (const person of [...students, ...allClubs.flatMap(club => club.memberRoster || [])]) {
    const old = known.get(norm(person.email)) || {};
    if (norm(person.email))
      known.set(norm(person.email), { major: old.major || standardMajor(person.major), phone: old.phone || person.phone || '' });
  }
  const applications = await Application.find({ status: { $in: ['accepted', 'pending'] } })
    .select('id clubId email studentName status committee memberPosition memberType')
    .lean();
  const names = new Map(),
    joinedNames = [];
  for (const person of [
    ...students,
    ...clubs.flatMap(club => club.memberRoster || []),
    ...applications.filter(item => item.status === 'accepted').map(item => ({ email: item.email, name: item.studentName }))
  ]) {
    if (norm(person.email)) names.set(norm(person.email), [...(names.get(norm(person.email)) || []), person.name]);
  }
  for (const [email, all] of names) {
    if (new Set(all).size < 2 && !/[\d(]/.test(all[0])) continue;
    const { name, other } = oneName(all, email);
    if (name) known.get(email) ? (known.get(email).name = name) : known.set(email, { name });
    if (other) joinedNames.push(`${email}: "${other}" is now "${name}", one name for one email`);
  }
  let fixes = 0,
    questions = 0,
    failures = 0;
  // [name, work, saves]. With --auto the full fixes run after the safe ones, and are rolled back: they are only printed.
  const jobs = [
    ...(auto
      ? [
          ...clubs.map(({ id, name }) => [
            name,
            session => fillClub({ Club, ClubAccount, Application, StudentAccount, Graduate, session, clubId: id, known }),
            true
          ]),
          ['Student accounts', session => fixStudents({ StudentAccount, session, known, tidy: fillPerson }), true]
        ]
      : []),
    ...clubs.map(({ id, name }) => [
      name,
      session =>
        fixClub({
          Club,
          ClubAccount,
          Application,
          StudentAccount,
          Graduate,
          session,
          clubId: id,
          isAdmin: email => norm(email) === adminEmail,
          known
        })
    ]),
    ['Student accounts', session => fixStudents({ StudentAccount, session, known })],
    ['Attendance', session => fixAttendance({ AttendanceRecord, AttendanceAssignment, Club, ClubAccount, Graduate, session }), true],
    [
      'Saved majors',
      session => fixSavedMajors({ models: { applications: Application, 'check-ins': AttendanceRecord, graduates: Graduate }, session })
    ],
    [
      'Certificate',
      session => addSignedCertificate({ CertificateFile, CertificateTemplate, GraduateCertificate, session, keep: auto }),
      true
    ],
    [
      'Test events',
      session => removeTestEvents({ Club, UniversityContent, EventRegistration, AttendanceRecord, AttendanceSession, session })
    ],
    ['Notifications', session => removeOldNotifications({ WorkflowNotification, NotificationDispatch, session })],
    [
      'Test leftovers',
      session =>
        removeTestLeftovers({
          StudentFeedback,
          CirclePass,
          UniversityContent,
          AccountPhoto,
          StudentAccount,
          ClubAccount,
          ContentRequest,
          SpeakerInvite,
          EventRegistration,
          AttendanceRecord,
          session
        })
    ],
    ['Wrong details', session => fixWrongDetails({ Club, StudentAccount, session })],
    ['Sign-in', session => removePasswords({ ClubAccount, AdminAuthState, session }), true],
    ['Taglines', session => fixTaglines({ Club, session }), true],
    ['Club texts', session => fixTexts({ Club, session }), true],
    ['Test numbers', session => resetTestNumbers({ SiteSetting, StudentFeedback, QuizSubmission, UniversityContent, session }), true],
    ['Test role', session => removeTestRole({ CustomStaffRole, WorkflowDefinition, ClubAccount, session }), true],
    ['Activity log', session => removeOldVisits({ request, session }), true],
    ['Expired rows', session => removeExpired({ request, session }), true]
  ];
  let left = 0;
  for (const [name, work, safe] of jobs) {
    const saves = apply && (safe || !auto);
    const session = await persistence.startSession();
    try {
      session.startTransaction();
      await session.pending;
      const { fixed, ask } = await work(session);
      await (saves ? session.commitTransaction() : session.abortTransaction());
      for (const line of fixed) console.log(`${name}: ${auto && !saves ? 'LEFT AS IT IS, the full command would do this: ' : ''}${line}`);
      for (const line of ask) console.log(`${name}: PLEASE CHECK: ${line}`);
      if (auto && !saves) left += fixed.length;
      else fixes += fixed.length;
      questions += ask.length;
    } catch (error) {
      await session.abortTransaction().catch(() => {});
      failures += 1;
      console.log(`${name}: NOT CHANGED: ${error.message}`);
    } finally {
      await session.endSession();
    }
  }
  if (!auto) for (const line of joinedNames) console.log(`Names: ${line}`);
  for (const line of checkStaff(accounts, allClubs)) {
    console.log(`Staff: PLEASE CHECK: ${line}`);
    questions += 1;
  }
  console.log(
    `\nChecked ${clubs.length} clubs, ${clubs.reduce((sum, club) => sum + (club.memberRoster || []).length, 0)} memberships, ${students.length} student accounts, ${accounts.length} accounts with a role.`
  );
  console.log(
    `${database}: ${fixes} ${apply ? 'fixed' : 'to fix (trial run, nothing saved)'}, ${left} left as they are, ${questions} for you to check, ${failures} failed`
  );
  process.exit(failures ? 1 : 0);
}

module.exports = {
  decidedName,
  committeeOnBadge,
  oneName,
  extraHeads,
  planSpellings,
  standardMajor,
  tidyPerson,
  fillPerson,
  checkStaff,
  fixClub,
  fillClub,
  fixSavedMajors,
  missedRoles
};
if (require.main === module)
  main().catch(error => {
    console.error(error.message);
    process.exit(1);
  });
