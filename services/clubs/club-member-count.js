const { staffRoleAssignments } = require('../staff/staff-google-auth');

const CLUB_ROLES = new Set(['president', 'vice_president', 'head']);
const normalizeEmail = value => String(value || '').trim().toLowerCase();

// clubId -> emails of its president, vice presidents and committee heads. Developer accounts hold roles for testing: left out.
function leadersByClub(accounts) {
  const leaders = new Map();
  for (const account of accounts) {
    const assignments = staffRoleAssignments(account);
    if (assignments.some(item => item.role === 'software_development')) continue;
    for (const { role, clubId } of assignments) {
      if (CLUB_ROLES.has(role)) leaders.set(clubId, [...(leaders.get(clubId) || []), normalizeEmail(account.email)]);
    }
  }
  return leaders;
}

// Everyone in the club, once each: the members list, accepted applications and the people with a role in it.
function countMembers({ roster = [], acceptedEmails = [], blankEmailCount = 0, leaders = [] }) {
  const listed = roster.map(member => normalizeEmail(member.email));
  const people = new Set([...listed, ...acceptedEmails, ...leaders].filter(Boolean));
  return people.size + listed.filter(email => !email).length + blankEmailCount;
}

module.exports = { leadersByClub, countMembers };
