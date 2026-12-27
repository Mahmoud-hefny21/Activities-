const test = require('node:test');
const assert = require('node:assert/strict');
const { leadersByClub, countMembers } = require('../services/clubs/club-member-count');

test('a club counts its list, accepted students and people with a role, each once', () => {
  const leaders = leadersByClub([
    { email: 'Pres@x.eg', role: 'president', clubId: 1 },
    {
      email: 'both@x.eg',
      roleAssignments: [
        { role: 'vice_president', clubId: 1 },
        { role: 'head', clubId: 1, committee: 'PR' },
        { role: 'head', clubId: 2, committee: 'HR' }
      ]
    },
    {
      email: 'dev@x.eg',
      roleAssignments: [
        { role: 'software_development', clubId: 0 },
        { role: 'president', clubId: 1 }
      ]
    },
    { email: 'advisor@x.eg', role: 'supervisor', clubId: 0, assignedClubIds: [1] }
  ]);
  const club = { roster: [{ email: 'pres@x.eg ' }, { name: 'No email' }], acceptedEmails: ['pres@x.eg', 'new@x.eg'], blankEmailCount: 1 };
  assert.equal(countMembers({ ...club, leaders: leaders.get(1) }), 5);
  assert.equal(countMembers({ ...club, roster: [], acceptedEmails: [], leaders: leaders.get(2) }), 2);
  assert.equal(countMembers({ leaders: leaders.get(3) }), 0, 'the number falls when the last person leaves');
});
