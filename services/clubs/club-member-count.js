const { staffRoleAssignments } = require('../staff/staff-google-auth');

const CLUB_ROLES = new Set(['president', 'vice_president', 'head']);
const normalizeEmail = value => String(value || '').trim().toLowerCase();

// clubId -> emails of its president, vice presidents and committee heads.
function leadersByClub(accounts) {
  const leaders = new Map();
  for (const account of accounts) {
    for (const { role, clubId } of staffRoleAssignments(account)) {
      if (CLUB_ROLES.has(role)) leaders.set(clubId, [...(leaders.get(clubId) || []), normalizeEmail(account.email)]);
    }
  }
  return leaders;
}

// Everyone in the club, once each: the members list, accepted applications and the people with a role in it.
function countMembers({ roster = [], acceptedEmails = [], blankEmailCount = 0, leaders = [] }) {
  const listed = new Set(roster.map(member => normalizeEmail(member.email)).filter(Boolean));
  const others = new Set([...acceptedEmails, ...leaders].filter(email => email && !listed.has(email)));
  return roster.length + blankEmailCount + others.size;
}

module.exports = { leadersByClub, countMembers };
