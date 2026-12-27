// Decided by the owner on 2026-12-25: whoever leads a club is a member of it. A president, vice president, head or co-head
// who has the dashboard but is missing from the club's members list is added, with the badge of their role and the details the
// site knows. Nobody in the list is changed or removed. fix-club-data.cjs runs this for every club, on a deployment too.
// Developer accounts hold roles for testing and graduates cannot be in a club: both are left out.
const { staffRoleAssignments } = require('../services/staff/staff-google-auth');
const { graduatedAmong } = require('../services/graduates/graduate-check');
const { LEADER_ROLES, openBadges, joinLeader } = require('../services/clubs/member-badges');

async function joinLeaders({ Club, ClubAccount, Application, StudentAccount, Graduate, session, clubId }) {
  const accounts = await ClubAccount.find({ $or: [{ clubId }, { roleAssignments: { $elemMatch: { clubId } } }] })
    .session(session)
    .lean();
  const leaders = [];
  for (const account of accounts) {
    const all = staffRoleAssignments(account),
      roles = all.filter(item => item.clubId === clubId && LEADER_ROLES.includes(item.role));
    if (roles.length && !all.some(item => item.role === 'software_development'))
      leaders.push({ email: account.email.trim().toLowerCase(), roles });
  }
  if (!leaders.length) return [];
  const badges = await openBadges({ Club, Application, StudentAccount, clubId, session });
  const missing = leaders.filter(({ email }) => !badges.get(email));
  if (!missing.length) return [];
  const graduated = await graduatedAmong(
      Graduate,
      missing.map(item => item.email),
      session
    ),
    fixed = [];
  for (const { email, roles } of missing) {
    if (graduated.has(email)) continue;
    await joinLeader(badges, email, roles);
    fixed.push(`${email}: is in the members list now, as ${badges.get(email).position}`);
  }
  return fixed;
}

module.exports = { joinLeaders };
