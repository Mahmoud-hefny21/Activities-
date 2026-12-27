// The committees of one club: the president and vice president add them and take them away.
// A committee they add is saved in the club's own committee list (`committeeAvailability`, marked `created`), so it
// exists before it has a head and everything that reads the club's committees shows it like the others.
// A committee taken away leaves its people in the club: they become General members and `unassignedFrom` remembers
// the committee they were in, until someone gives them a new one.
const { withoutHeadTitle, sameCommittee } = require('./committee-match');
const memberBadges = require('./member-badges');
const committeeHeads = require('./committee-heads');
const { staffRoleAssignments } = require('../staff/staff-google-auth');

const GENERAL = 'General';
const norm = value => withoutHeadTitle(value).trim().toLowerCase();
const { fail } = require('../platform/helpers');
// General and the Board are part of every club; they are not committees someone runs.
const isFixed = name => ['', 'general', 'board'].includes(norm(name)) || memberBadges.isBoardBadge(name);
const isCreated = (club, committee) =>
  (club?.committeeAvailability || []).some(item => item?.created && norm(item.committee) === norm(committee));
// The committee this member was in, while they still wait for a new one.
const waitingFrom = member => (norm(member?.committee) === 'general' && member.unassignedFrom) || '';
// Members as the pages show them: only who still waits keeps the old committee's name.
const markWaiting = members =>
  members.map(({ unassignedFrom, ...member }) => (waitingFrom({ ...member, unassignedFrom }) ? { ...member, unassignedFrom } : member));

// known: every committee name in use. offered: the ones on the application form (they have a head or were added here).
async function createCommittee({ Club, session, clubId, committee, known, offered }) {
  const typed = withoutHeadTitle(committee);
  if (!typed) throw fail(400, 'Enter the committee name.');
  if (isFixed(typed)) throw fail(400, `${typed} is already part of every club. Choose another name.`);
  if (offered.some(name => norm(name) === norm(typed))) throw fail(409, `${typed} is already a committee of this club.`);
  // Heads see everyone whose committee is written like theirs ("PR" and "Public Relations"), so two such names cannot be two committees.
  const alike = offered.find(name => sameCommittee(name, typed));
  if (alike) throw fail(409, `This club has ${alike}, and ${typed} reads as the same committee. Choose a clearly different name.`);
  // Members may already be listed under this name: keep the way it is written there.
  const name = known.find(item => norm(item) === norm(typed)) || typed;
  const club = await Club.findOne({ id: clubId }).select('committeeAvailability').session(session);
  if (!club) throw fail(404, 'Club not found.');
  club.committeeAvailability = [
    ...Array.from(club.committeeAvailability || []).filter(item => norm(item.committee) !== norm(name)),
    { committee: name, status: 'open', created: true }
  ];
  await club.save({ session });
  return { committee: name, committeeAvailability: club.committeeAvailability };
}

async function removeCommittee({ Club, ClubAccount, Application, session, clubId, committee, known, onHeadRemoved }) {
  const name = known.find(item => norm(item) === norm(committee));
  if (!name || isFixed(name)) throw fail(404, 'Committee not found.');
  const inCommittee = value => norm(value) === norm(name);
  // The heads lose the committee's dashboard first, whatever other roles they have.
  const heads = (await committeeHeads.listHeads(ClubAccount, clubId, session))
    .filter(head => inCommittee(head.committee))
    .map(head => head.email);
  const boardBadges = new Map(); // a president or vice president who headed it goes back to the Board
  for (const email of heads) {
    const previous = await ClubAccount.findOne({ email }).session(session).lean();
    const badge = memberBadges.badgeForRoles(
      staffRoleAssignments(previous).filter(item => item.clubId === clubId && item.role !== 'head'),
      GENERAL
    );
    if (badge.position !== 'Member') boardBadges.set(email.trim().toLowerCase(), badge);
    await committeeHeads.removeHead({ ClubAccount, session, email, clubId });
    await onHeadRemoved(previous, session);
  }
  const club = await Club.findOne({ id: clubId })
    .select('memberRoster committeeAvailability applicationFields interviewForms questionHistory')
    .session(session);
  if (!club) throw fail(404, 'Club not found.');
  // A Head badge goes with the committee; every other badge is the member's own and stays.
  const badgeOf = position => (memberBadges.isHeadBadge(position) ? 'Member' : position || 'Member');
  const placeOf = (email, position) => {
    const board =
      memberBadges.isHeadBadge(position) &&
      boardBadges.get(
        String(email || '')
          .trim()
          .toLowerCase()
      );
    return board ? { ...board, unassignedFrom: '' } : { position: badgeOf(position), committee: GENERAL, unassignedFrom: name };
  };
  const applications = (
    await Application.find({ clubId, status: { $in: ['accepted', 'pending'] } })
      .select('id email status committee memberPosition')
      .session(session)
      .lean()
  )
    .filter(item => inCommittee(item.committee))
    .map(item => {
      const { position, ...place } = placeOf(item.email, item.memberPosition);
      return { ...item, ...place, memberPosition: position };
    });
  for (const item of applications) {
    await Application.updateOne(
      { id: item.id, clubId },
      { $set: { committee: item.committee, unassignedFrom: item.unassignedFrom, memberPosition: item.memberPosition } },
      { session, runValidators: true }
    );
  }
  const people = new Set(
    applications
      .filter(item => item.status === 'accepted')
      .map(
        item =>
          String(item.email || '')
            .trim()
            .toLowerCase() || `application-${item.id}`
      )
  );
  for (const member of club.memberRoster) {
    if (!inCommittee(member.committee)) continue;
    const place = placeOf(member.email, member.position);
    Object.assign(member, { ...place, unassignedFrom: place.unassignedFrom || undefined });
    people.add(
      String(member.email || '')
        .trim()
        .toLowerCase() || member.id
    );
  }
  // Its questions leave the forms; the club's question history keeps them, as after every question change.
  const applicationFields = Array.from(club.applicationFields || []),
    interviewForms = Array.from(club.interviewForms || []);
  const fieldsLeft = applicationFields.filter(field => !inCommittee(field.committee)),
    formsLeft = interviewForms.filter(form => !inCommittee(form.scope));
  const history = [
    ...(fieldsLeft.length < applicationFields.length
      ? [{ kind: 'application', scope: name, changedAt: new Date(), applicationFields }]
      : []),
    ...(formsLeft.length < interviewForms.length ? [{ kind: 'interview', scope: name, changedAt: new Date(), interviewForms }] : [])
  ];
  if (history.length)
    Object.assign(club, {
      applicationFields: fieldsLeft,
      interviewForms: formsLeft,
      questionHistory: [...(club.questionHistory || []), ...history]
    });
  club.committeeAvailability = Array.from(club.committeeAvailability || []).filter(item => !inCommittee(item.committee));
  await club.save({ session });
  const { memberRoster, committeeAvailability, questionHistory } = club;
  return {
    committee: name,
    heads,
    moved: people.size,
    applications,
    club: { memberRoster, committeeAvailability, applicationFields: fieldsLeft, interviewForms: formsLeft, questionHistory }
  };
}

// A committee added here got a new name while its head was edited: its settings and members take the new name too.
async function renameCreated({ Club, session, clubId, from, to }) {
  const club = await Club.findOne({ id: clubId }).select('memberRoster committeeAvailability').session(session);
  club.committeeAvailability = Array.from(club.committeeAvailability || []).map(item =>
    norm(item.committee) === norm(from) ? { committee: to, status: item.status, created: true } : item
  );
  for (const member of club.memberRoster) if (norm(member.committee) === norm(from)) member.committee = to;
  await club.save({ session });
  return { memberRoster: club.memberRoster, committeeAvailability: club.committeeAvailability };
}

// The list on the president's page: every committee with its heads, members and application status.
function committeeOverview({ known, availability, heads, members }) {
  const status = new Map(availability.map(item => [norm(item.committee), item.status]));
  return {
    committees: known
      .filter(name => !isFixed(name))
      .map(committee => ({
        committee,
        status: status.get(norm(committee)) || '',
        heads: heads.filter(head => norm(head.committee) === norm(committee)).map(({ email, title }) => ({ email, title })),
        members: members.filter(member => norm(member.committee) === norm(committee)).length
      })),
    general: members.filter(member => ['', 'general'].includes(norm(member.committee))).length,
    needCommittee: members.filter(waitingFrom).length
  };
}

module.exports = { createCommittee, removeCommittee, renameCreated, committeeOverview, isCreated, waitingFrom, markWaiting };
