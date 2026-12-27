// Giving and taking the roles of a club: president, vice presidents, heads, and the member's badge that goes with them.
const persistence = require('../../database');
const { cleanText } = require('../platform/helpers');
const { Club, Application, ClubAccount, StudentAccount } = require('../../database/app-models');
const headPermissions = require('./head-permissions');
const { sameCommittee } = require('./committee-match');
const { Graduate } = require('../graduates/graduate-models');
const committeeHeads = require('./committee-heads');
const { refuseGraduates } = require('../graduates/graduate-check');
const memberBadges = require('./member-badges');
const clubCommittees = require('./club-committees');
const { emailMatches } = require('../accounts/admin-session');
const { recordClosedStaffAccount, MIU_GOOGLE_EMAIL } = require('../accounts/student-session');
const { isClubOwner } = require('./club-access');
const { refreshCachedClubAccounts } = require('./club-committee-list');
const { requireLiveDatabase, inTransaction } = require('../platform/live-database');
const { site } = require('../platform/site-state');

// A vice president or head who is removed from the club also loses its dashboard; only the president removes a vice president.
// The club's Faculty Advisor removes anyone, the president too.
async function removeMemberAccess({ account, email, position, committees, session }) {
  if (headPermissions.ownCommitteeOnly(account, 'members') && !committees.every(name => sameCommittee(name, account.committee))) {
    throw Object.assign(new Error('You can remove only members of your own committee.'), { status: 403 });
  }
  const clubId = Number(account.clubId),
    roles = (await clubRolesOf(clubId, email)).map(item => item.role);
  const advisor = account.role === 'supervisor';
  if (!advisor) {
    if (!isClubOwner(account) && isClubLeader(roles, position)) throw leadersOnlyByOwner();
    if (roles.includes('vice_president') && account.role !== 'president') throw vicePresidentOnlyByPresident();
  }
  for (const role of advisor ? ['president', 'vice_president'] : ['vice_president'])
    if (roles.includes(role)) await revokeLeader({ session, clubId, email, role });
  if (roles.includes('head')) {
    const previousAccount = await ClubAccount.findOne({ email }).session(session).lean();
    await committeeHeads.removeHead({ ClubAccount, session, clubId, email });
    await recordClosedStaffAccount(previousAccount, session);
  }
}

// After a head or vice president change: the cached roster and applications show the new badge and committee.
function refreshCachedBadges(clubId, badges, emails) {
  const club = site.clubs.find(item => item.id === clubId);
  if (club) Object.assign(club, { memberRoster: badges.roster, members: badges.members });
  for (const email of emails.filter(Boolean)) {
    const badge = badges.get(email);
    for (const application of site.applications) {
      if (
        badge &&
        application.clubId === clubId &&
        application.status === 'accepted' &&
        String(application.email || '').toLowerCase() === email
      ) {
        Object.assign(application, { memberPosition: badge.position, committee: badge.committee });
      }
    }
  }
}

// Shared by the president and admin head routes. Head roles are per-club role
// assignments, so one MIU Google account can head committees in several clubs.
// onlyPerson: one head moves to another committee; the old committee's applications stay where they are.
// badge: the exact badge to save ("Human Resource Head"), when it came from a member's badge or a members sheet.
async function changeCommitteeHead(req, res, { clubId, mode, clubName, onlyPerson = false, badge: exactBadge = '' }) {
  const oldEmail = String(req.params.email || '')
    .trim()
    .toLowerCase();
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : oldEmail;
  const committee = require('./committee-match').withoutHeadTitle(cleanText(req.body?.committee, 100));
  if (mode !== 'remove') {
    if ((mode === 'add' || email !== oldEmail) && (email.length > 254 || !MIU_GOOGLE_EMAIL.test(email))) {
      return res.status(400).json({ message: "Enter the head's MIU Google email (@miuegypt.edu.eg)." });
    }
    if (!committee) return res.status(400).json({ message: 'Enter the committee this head will manage.' });
    if (memberBadges.isBoardBadge(committee))
      return res
        .status(400)
        .json({
          message: `${committee} is a Board position, not a committee. Add a vice president in the Vice Presidents section instead.`
        });
  }
  const requestedTitle = { head: 'Head', co_head: 'Co-Head' }[req.body?.title];
  if (!requireLiveDatabase(res)) return;
  let oldCommittee = '',
    badges,
    renamed = null,
    applicationsMoved = false;
  try {
    const session = await persistence.startSession();
    try {
      session.startTransaction();
      const args = { ClubAccount, session, clubId, committee, blockedEmail: emailMatches };
      await session.pending;
      if (mode !== 'remove') await refuseGraduates(Graduate, [email], session);
      badges = await memberBadges.openBadges({ Club, Application, StudentAccount, clubId, session });
      const heads = await committeeHeads.listHeads(ClubAccount, clubId, session);
      const previousAccount = await ClubAccount.findOne({ email: oldEmail }).session(session).lean();
      const dropHeadBadge = async address => {
        const badge = badges.get(address);
        if (!badge || !memberBadges.isHeadBadge(badge.position)) return;
        const next = memberBadges.badgeForRoles(await clubRolesOf(clubId, address, session), badge.committee);
        await badges.set(address, next.position, next.committee);
      };
      // A president or vice president who is not in the members list yet joins it on the Board, not as a plain head.
      const joinOwner = async () => {
        const roles = await clubRolesOf(clubId, email, session);
        if (roles.some(item => item.role !== 'head')) await memberBadges.joinLeader(badges, email, roles);
      };
      if (mode === 'add') {
        const title = requestedTitle || 'Head';
        if (title === 'Head') memberBadges.requireFreeHead(heads, badges, committee, [email]);
        await committeeHeads.addHead({ ...args, email });
        await joinOwner();
        await memberBadges.giveHeadBadge(badges, email, title, committee);
      } else if (mode === 'remove') {
        await committeeHeads.removeHead({ ...args, email: oldEmail });
        await dropHeadBadge(oldEmail);
      } else {
        oldCommittee = heads.find(head => head.email === oldEmail)?.committee || '';
        const previousTitle = memberBadges.headTitle(badges.get(oldEmail)),
          title = requestedTitle || previousTitle;
        const moved = oldCommittee.trim().toLowerCase() !== committee.toLowerCase();
        if (onlyPerson) oldCommittee = '';
        if (title === 'Head' && (moved || previousTitle !== 'Head'))
          memberBadges.requireFreeHead(heads, badges, committee, [oldEmail, email]);
        await committeeHeads.updateHead({ ...args, oldEmail, email });
        if (email !== oldEmail) await dropHeadBadge(oldEmail);
        await joinOwner();
        if (email !== oldEmail || moved || title !== previousTitle || !badges.get(email))
          await memberBadges.giveHeadBadge(badges, email, title, committee);
        if (oldCommittee && oldCommittee !== committee) {
          const remaining = await committeeHeads.listHeads(ClubAccount, clubId, session);
          // A committee added by the club's owners stays when its head moves to another committee; a new name renames it.
          const before = await Club.findOne({ id: clubId }).select('committeeAvailability').session(session).lean();
          const exists = [...heads, ...(before?.committeeAvailability || []).filter(item => item.created)].some(
            item => item.committee.trim().toLowerCase() === committee.toLowerCase()
          );
          const created = clubCommittees.isCreated(before, oldCommittee);
          if (
            !(created && exists) &&
            !remaining.some(head => head.committee.trim().toLowerCase() === oldCommittee.trim().toLowerCase() && head.email !== email)
          ) {
            await Application.updateMany({ clubId, committee: oldCommittee }, { $set: { committee } }, { session });
            applicationsMoved = true;
            if (created) renamed = await clubCommittees.renameCreated({ Club, session, clubId, from: oldCommittee, to: committee });
          }
        }
      }
      if (exactBadge && mode !== 'remove') await badges.set(email, exactBadge, committee);
      await recordClosedStaffAccount(previousAccount, session);
      await session.commitTransaction();
    } catch (error) {
      await session.abortTransaction().catch(() => {});
      throw error;
    } finally {
      await session.endSession();
    }
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    console.error('Committee head change failed:', error.name);
    return res.status(error.code === 11000 ? 409 : 503).json({
      message: error.code === 11000 ? 'That email changed at the same time. Refresh and try again.' : 'Could not save this committee head.'
    });
  }
  if (applicationsMoved) {
    for (const application of site.applications) {
      if (application.clubId === clubId && application.committee === oldCommittee) application.committee = committee;
    }
  }
  await refreshCachedClubAccounts([oldEmail, email]);
  refreshCachedBadges(clubId, badges, [oldEmail, email]);
  if (renamed) Object.assign(site.clubs.find(item => item.id === clubId) || {}, renamed);
  if (mode === 'remove') return res.status(204).end();
  res
    .status(mode === 'add' ? 201 : 200)
    .json({
      clubId,
      ...(clubName ? { clubName } : {}),
      email,
      committee,
      role: 'head',
      ...(mode === 'update' ? { applicationsMoved } : {})
    });
}

const vicePresidentOnlyByPresident = () =>
  Object.assign(new Error('Only the club president can give or remove the Vice President badge.'), { status: 403 });
// A head who may manage members still never changes the people who lead the club, nor makes someone a leader.
const leadersOnlyByOwner = () =>
  Object.assign(new Error('Only the club president or vice president can add, change or remove the Board and committee heads.'), {
    status: 403
  });
const isClubLeader = (roles, ...positions) =>
  roles.length > 0 || positions.some(position => memberBadges.isBoardBadge(position) || memberBadges.isHeadBadge(position));
const clubRolesOf = async (clubId, email, session = null) =>
  require('../staff/staff-google-auth')
    .staffRoleAssignments(
      email ? await (session ? ClubAccount.findOne({ email }).session(session) : ClubAccount.findOne({ email })).lean() : null
    )
    .filter(item => item.clubId === clubId);

// Before a member's badge is saved: a Vice President or Head badge gives its dashboard, and taking that badge away
// closes it. Someone whose badge never matched their role keeps the role.
async function applyBadgeAccess(account, memberId, position, committee) {
  const clubId = Number(account.clubId);
  const application =
    memberId.startsWith('application-') &&
    (await Application.findOne({ id: Number(memberId.slice('application-'.length)), clubId, status: 'accepted' })
      .select('email committee memberPosition')
      .lean());
  const member = application
    ? { ...application, position: application.memberPosition }
    : (await Club.findOne({ id: clubId }).select('memberRoster').lean())?.memberRoster?.find(item => item.id === memberId);
  if (!member) return;
  const email = String(member.email || '')
    .trim()
    .toLowerCase();
  const held = await clubRolesOf(clubId, email);
  if (headPermissions.headCan(account, 'members') && isClubLeader(held, position, member.position)) throw leadersOnlyByOwner();
  const isVice = held.some(item => item.role === 'vice_president'),
    wantsVice = memberBadges.isViceBadge(position);
  const viceChanges = wantsVice ? !isVice : isVice && memberBadges.isViceBadge(member.position);
  let headMode = '',
    headCommittee = '';
  // The president and vice presidents can head a committee too. A head who becomes vice president gives it up in saveLeader.
  if (!(wantsVice && viceChanges)) {
    const head = held.find(item => item.role === 'head');
    if (memberBadges.isHeadTitle(position)) {
      headCommittee = committee || member.committee || '';
      if (!head || !sameCommittee(head.committee, headCommittee) || memberBadges.headTitle(member) !== memberBadges.headTitle({ position }))
        headMode = head ? 'update' : 'add';
      // Taking the Vice President badge away also closes a committee they headed, unless the new badge is a Head badge.
    } else if (head && (viceChanges || memberBadges.isHeadBadge(member.position))) headMode = 'remove';
  }
  if (viceChanges && account.role !== 'president') throw vicePresidentOnlyByPresident();
  if (headMode && !isClubOwner(account))
    throw Object.assign(new Error('Only the club president or vice president can give or remove a Head badge.'), { status: 403 });
  if (headMode && headMode !== 'remove' && /^\s*(general|board)?\s*$/i.test(headCommittee))
    throw Object.assign(new Error('Choose the committee this head will manage.'), { status: 400 });
  if (viceChanges) await saveLeader({ clubId, email, add: wantsVice, badge: { position, committee: committee || 'General' } });
  if (headMode) await saveHeadBadge({ clubId, mode: headMode, email, committee: headCommittee, position });
}

// The Committee Heads change, called for a badge: a refusal is thrown instead of answered.
async function saveHeadBadge({ clubId, mode, email, committee, position }) {
  const res = {
    code: 200,
    status(code) {
      this.code = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
    end() {
      return this;
    }
  };
  await changeCommitteeHead(
    { params: { email }, body: { email, committee, title: memberBadges.headTitle({ position }) === 'Co-Head' ? 'co_head' : 'head' } },
    res,
    { clubId, mode, onlyPerson: true, badge: position }
  );
  if (res.code >= 400) throw Object.assign(new Error(res.body.message), { status: res.code });
}

// The administrator saved or deleted an account: its President, Vice President and Head badges follow the roles it has now.
async function syncBadgesWithRoles(email, before, after) {
  const { staffRoleAssignments } = require('../staff/staff-google-auth');
  for (const clubId of new Set(
    [before, after]
      .flatMap(staffRoleAssignments)
      .map(item => item.clubId)
      .filter(Boolean)
  )) {
    const badges = await inTransaction(session =>
      memberBadges.syncClubBadges({ Club, Application, StudentAccount, session, clubId, people: [{ email, before, after }] })
    );
    if (badges) refreshCachedBadges(clubId, badges, [email]);
  }
}

async function revokeLeader({ session, clubId, email, role }) {
  const previousAccount = await ClubAccount.findOne({ email }).session(session).lean();
  await committeeHeads.removeLeader({ ClubAccount, session, clubId, email, role });
  await recordClosedStaffAccount(previousAccount, session);
}

// Access and badge change in one transaction. `badge` is the new badge; the Vice Presidents section leaves it out.
// A new president takes the place of the one before, who stays a member.
async function saveLeader({ clubId, email, role = 'vice_president', add, badge }) {
  const title = role === 'president' ? 'President' : 'Vice President';
  if (add && !MIU_GOOGLE_EMAIL.test(email))
    throw Object.assign(new Error(`A ${title.toLowerCase()} needs an MIU Google email (@miuegypt.edu.eg).`), { status: 400 });
  let badges,
    before = [];
  const session = await persistence.startSession();
  try {
    session.startTransaction();
    await session.pending;
    if (add) await refuseGraduates(Graduate, [email], session);
    badges = await memberBadges.openBadges({ Club, Application, StudentAccount, clubId, session });
    if (add && role === 'president')
      before = (await committeeHeads.listLeaders(ClubAccount, clubId, role, session))
        .map(item => item.email)
        .filter(address => address !== email);
    for (const address of add ? before : [email]) {
      await revokeLeader({ session, clubId, email: address, role });
      const next =
        badge ||
        (memberBadges.isBoardBadge(badges.get(address)?.position) &&
          memberBadges.badgeForRoles(await clubRolesOf(clubId, address, session)));
      if (next) await badges.set(address, next.position, next.committee);
    }
    if (add) {
      await committeeHeads.addLeader({ ClubAccount, session, clubId, email, role, blockedEmail: emailMatches });
      await badges.set(email, badge?.position || title, badge?.committee || 'Board');
    }
    await session.commitTransaction();
  } catch (error) {
    await session.abortTransaction().catch(() => {});
    throw error;
  } finally {
    await session.endSession();
  }
  await refreshCachedClubAccounts([email, ...before]);
  refreshCachedBadges(clubId, badges, [email, ...before]);
}

async function changeVicePresident(req, res, mode) {
  const email = String((mode === 'add' ? req.body?.email : req.params.email) || '')
    .trim()
    .toLowerCase();
  if (mode === 'add' && (email.length > 254 || !MIU_GOOGLE_EMAIL.test(email))) {
    return res.status(400).json({ message: "Enter the vice president's MIU Google email (@miuegypt.edu.eg)." });
  }
  if (!requireLiveDatabase(res)) return;
  try {
    await saveLeader({ clubId: Number(req.clubAccount.clubId), email, add: mode === 'add' });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    console.error('Vice president change failed:', error.name);
    return res.status(error.code === 11000 ? 409 : 503).json({
      message: error.code === 11000 ? 'That email changed at the same time. Refresh and try again.' : 'Could not save this vice president.'
    });
  }
  if (mode === 'remove') return res.status(204).end();
  res.status(201).json({ email });
}

module.exports = {
  clubRolesOf,
  refreshCachedBadges,
  applyBadgeAccess,
  removeMemberAccess,
  isClubLeader,
  leadersOnlyByOwner,
  vicePresidentOnlyByPresident,
  changeCommitteeHead,
  changeVicePresident,
  saveLeader,
  saveHeadBadge,
  syncBadgesWithRoles
};
