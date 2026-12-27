// A member's badge (roster position) and committee, and how the Committee Heads section keeps them in step.
// Vice President and Head badges come and go with their dashboard access (applyBadgeAccess in club-roles.js); every
// other badge is a title only. services/clubs/committee-heads.js decides who can sign in to a dashboard.
const { committeeFromPosition } = require('./committee-names');
const { staffRoleAssignments } = require('../staff/staff-google-auth');
const { newMember } = require('./new-member');
const { countMembers } = require('./club-member-count');

const { fail, norm } = require('../platform/helpers');
const isHeadBadge = position => /\bhead\b/i.test(String(position || ''));
const isCoHead = position => /\bco[\s-]*head\b/i.test(String(position || ''));
// President, Vice/Co-Vice President, Secretary, Treasurer… sit on the Board, not in a committee.
const isBoardBadge = position =>
  /^\s*(co[\s-]*)?(vice|vp)\s*$/i.test(String(position || '')) || (!isHeadBadge(position) && committeeFromPosition(position) === 'board');
// The whole badge must read Vice President, so "Assistant to the VP" never opens the club's dashboard.
const isViceBadge = position => /^\s*(co[\s-]*|first\s+|second\s+)?(vice([\s-]*president)?|vp)\s*$/i.test(String(position || ''));
// A badge that really makes someone a committee's head, unlike "Assistant Head" or "Vice Head of IT".
const isOwnerBadge = position => isViceBadge(position) || /^\s*(co[\s-]*)?president\s*$/i.test(String(position || ''));
const isHeadTitle = position => isHeadBadge(position) && !/\b(vice|deputy|assistant|former|ex|to|for)\b/i.test(position);

// The badges of one club inside a transaction. Accepted applications are the live source of a member's badge,
// so a change is written to both the roster and the application. Someone who gets a badge without being in the club joins its members list.
async function openBadges({ Club, Application, StudentAccount, clubId, session }) {
  const club = await Club.findOne({ id: clubId }).select('members memberRoster').session(session);
  if (!club) throw fail(404, 'Club not found.');
  const accepted = await Application.find({ clubId, status: 'accepted' })
    .select('id email committee memberPosition')
    .session(session)
    .lean();
  const rosterEntry = email => club.memberRoster.find(member => norm(member.email) === norm(email));
  const application = email => accepted.find(item => norm(item.email) === norm(email));
  return {
    get roster() {
      return club.memberRoster;
    },
    get members() {
      return club.members;
    },
    get(email) {
      const live = application(email),
        member = rosterEntry(email);
      return live
        ? { committee: live.committee, position: live.memberPosition || 'Member' }
        : member
          ? { committee: member.committee, position: member.position }
          : null;
    },
    async set(email, position, committee) {
      const live = application(email),
        member = rosterEntry(email);
      if (!member && !live) {
        club.memberRoster.push(await newMember({ Club, StudentAccount, session, email: norm(email), position, committee }));
        club.members = countMembers({
          roster: Array.from(club.memberRoster),
          acceptedEmails: accepted.map(item => norm(item.email)),
          blankEmailCount: accepted.filter(item => !norm(item.email)).length
        });
        await club.save({ session });
      }
      if (member) {
        Object.assign(member, { position, committee });
        await club.save({ session });
      }
      if (live) {
        Object.assign(live, { memberPosition: position, committee });
        await Application.updateOne(
          { id: live.id, clubId, status: 'accepted' },
          { $set: { memberPosition: position, committee } },
          { session, runValidators: true }
        );
      }
    }
  };
}

const headTitle = badge => (isCoHead(badge?.position) ? 'Co-Head' : 'Head');

// One Head per committee; co-heads share the same committee dashboard.
function requireFreeHead(heads, badges, committee, exceptEmails) {
  if (
    heads.some(
      head => !exceptEmails.includes(head.email) && norm(head.committee) === norm(committee) && headTitle(badges.get(head.email)) === 'Head'
    )
  ) {
    throw fail(409, `${committee} already has a head. Choose Co-Head to give this person the same committee dashboard.`);
  }
}

async function giveHeadBadge(badges, email, title, committee) {
  const current = badges.get(email);
  if (!current) return badges.set(email, `${title} of ${committee}`, committee);
  if (isHeadBadge(current.position) && headTitle(current) === title && norm(current.committee) === norm(committee)) return;
  // The president or a vice president who also heads a committee keeps the Board badge.
  if (title === 'Head' && isOwnerBadge(current.position)) return;
  await badges.set(email, `${title} of ${committee}`, committee);
}

// The badge that goes with the roles someone still has in this club, after one of them ended.
function badgeForRoles(roles, committee = 'General') {
  const head = roles.find(item => item.role === 'head');
  if (roles.some(item => item.role === 'president')) return { position: 'President', committee: 'Board' };
  if (roles.some(item => item.role === 'vice_president')) return { position: 'Vice President', committee: 'Board' };
  return head ? { position: `Head of ${head.committee}`, committee: head.committee } : { position: 'Member', committee };
}

// The president, a vice president or a head who is not in the members list yet joins it, with the badge of their role.
const LEADER_ROLES = ['president', 'vice_president', 'head'];
async function joinLeader(badges, email, roles) {
  if (badges.get(email) || !roles.some(item => LEADER_ROLES.includes(item.role))) return false;
  const { position, committee } = badgeForRoles(roles);
  await badges.set(email, position, committee);
  return true;
}

// The administrator changed someone's roles in this club: the President, Vice President and Head badges follow.
// A badge that never matched a role is left alone.
async function followRoles(badges, email, before, after) {
  const current = badges.get(email);
  // Someone who leads the club is always in its members list.
  if (!current) return joinLeader(badges, email, after);
  const { position } = current,
    had = role => before.find(item => item.role === role),
    has = role => after.find(item => item.role === role);
  const badgeRole = isViceBadge(position) ? 'vice_president' : isOwnerBadge(position) ? 'president' : isHeadBadge(position) ? 'head' : '';
  const gained = role => has(role) && !had(role);
  let next = null;
  if (badgeRole && had(badgeRole) && !has(badgeRole)) next = badgeForRoles(after, badgeRole === 'head' ? current.committee : 'General');
  else if (has('head') && norm(had('head')?.committee) !== norm(has('head').committee))
    return giveHeadBadge(badges, email, headTitle(current), has('head').committee);
  else if ((gained('president') || gained('vice_president')) && badgeRole !== 'head') next = badgeForRoles(after);
  if (next) await badges.set(email, next.position, next.committee);
}

// people: [{ email, before, after }], their accounts around a change. Returns the badges, or null when nothing changed in this club.
async function syncClubBadges({ Club, Application, StudentAccount, session, clubId, people }) {
  const rolesIn = account => staffRoleAssignments(account).filter(item => item.clubId === clubId && LEADER_ROLES.includes(item.role));
  const key = account =>
    rolesIn(account)
      .map(item => `${item.role}:${item.committee}`)
      .sort()
      .join('|');
  const changed = people.filter(person => key(person.before) !== key(person.after));
  if (!changed.length) return null;
  const badges = await openBadges({ Club, Application, StudentAccount, clubId, session });
  for (const { email, before, after } of changed) await followRoles(badges, email, rolesIn(before), rolesIn(after));
  return badges;
}

module.exports = {
  isHeadBadge,
  isBoardBadge,
  isViceBadge,
  isHeadTitle,
  headTitle,
  openBadges,
  requireFreeHead,
  giveHeadBadge,
  badgeForRoles,
  joinLeader,
  followRoles,
  syncClubBadges,
  LEADER_ROLES
};
