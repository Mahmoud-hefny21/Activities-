// A member's badge (roster position) and committee, and how the Committee Heads section keeps them in step.
// Vice President and Head badges come and go with their dashboard access (applyBadgeAccess in server.js); every
// other badge is a title only. services/clubs/committee-heads.js decides who can sign in to a dashboard.
const { committeeFromPosition } = require('./committee-names');
const { memberTypeFor } = require('./club-member-intake');

const norm = value => String(value || '').trim().toLowerCase();
const fail = (status, message) => Object.assign(new Error(message), { status });
const isHeadBadge = position => /\bhead\b/i.test(String(position || ''));
const isCoHead = position => /\bco[\s-]*head\b/i.test(String(position || ''));
// President, Vice/Co-Vice President, Secretary, Treasurer… sit on the Board, not in a committee.
const isBoardBadge = position => /^\s*(co[\s-]*)?(vice|vp)\s*$/i.test(String(position || ''))
  || !isHeadBadge(position) && committeeFromPosition(position) === 'board';
// The whole badge must read Vice President, so "Assistant to the VP" never opens the club's dashboard.
const isViceBadge = position => /^\s*(co[\s-]*|first\s+|second\s+)?(vice([\s-]*president)?|vp)\s*$/i.test(String(position || ''));
// A badge that really makes someone a committee's head, unlike "Assistant Head" or "Vice Head of IT".
const isHeadTitle = position => isHeadBadge(position) && !/\b(vice|deputy|assistant|former|ex|to|for)\b/i.test(position);

// The badges of one club inside a transaction. Accepted applications are the live source of a member's badge,
// so a change is written to both the roster and the application.
async function openBadges({ Club, Application, clubId, session }) {
  const club = await Club.findOne({ id: clubId }).select('memberRoster').session(session);
  if (!club) throw fail(404, 'Club not found.');
  const accepted = await Application.find({ clubId, status: 'accepted' }).select('id email committee memberPosition').session(session).lean();
  const rosterEntry = email => club.memberRoster.find(member => norm(member.email) === norm(email));
  const application = email => accepted.find(item => norm(item.email) === norm(email));
  return {
    roster: club.memberRoster,
    get(email) {
      const live = application(email), member = rosterEntry(email);
      return live ? { committee: live.committee, position: live.memberPosition || 'Member' } : member ? { committee: member.committee, position: member.position } : null;
    },
    async set(email, position, committee) {
      const live = application(email), member = rosterEntry(email), memberType = memberTypeFor(position);
      if (member) { Object.assign(member, { position, committee, memberType }); await club.save({ session }); }
      if (live) {
        Object.assign(live, { memberPosition: position, committee });
        await Application.updateOne({ id: live.id, clubId, status: 'accepted' }, { $set: { memberPosition: position, committee, memberType } }, { session, runValidators: true });
      }
    }
  };
}

const headTitle = badge => isCoHead(badge?.position) ? 'Co-Head' : 'Head';

// One Head per committee; co-heads share the same committee dashboard.
function requireFreeHead(heads, badges, committee, exceptEmails) {
  if (heads.some(head => !exceptEmails.includes(head.email) && norm(head.committee) === norm(committee) && headTitle(badges.get(head.email)) === 'Head')) {
    throw fail(409, `${committee} already has a head. Choose Co-Head to give this person the same committee dashboard.`);
  }
}

async function giveHeadBadge(badges, email, title, committee) {
  const current = badges.get(email);
  if (!current) {
    if (title === 'Co-Head') throw fail(400, 'Add this person to the club members first, then make them a co-head.');
    return;
  }
  if (isHeadBadge(current.position) && headTitle(current) === title && norm(current.committee) === norm(committee)) return;
  await badges.set(email, `${title} of ${committee}`, committee);
}

module.exports = { isHeadBadge, isBoardBadge, isViceBadge, isHeadTitle, headTitle, openBadges, requireFreeHead, giveHeadBadge };
