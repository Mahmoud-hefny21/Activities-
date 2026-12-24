const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8').replace(/\r/g, '');
const take = name => source.match(new RegExp(`^(async )?function ${name}\\([\\s\\S]*?^}`, 'm'))[0];

test('My Clubs has the clubs of the roster and the clubs that accepted the student', async () => {
  const email = 'a@miuegypt.edu.eg';
  const clubs = [
    { id: 1, memberRoster: [{ email: 'A@miuegypt.edu.eg', committee: 'PR' }] },
    { id: 2, memberRoster: [] },
    { id: 3, memberRoster: [{ email: 'b@miuegypt.edu.eg', committee: 'HR' }] }
  ];
  const query = value => ({ select: () => ({ lean: async () => value }) });
  const Club = { find: () => query(clubs) };
  const Application = { find(filter) { assert.deepEqual(filter, { email, status: 'accepted' }); return query([{ id: 9, clubId: 2, email, committee: 'Media' }]); } };
  const find = new Function('Club', 'Application', ['acceptedApplicationsAsMembers', 'buildClubMemberListing', 'findStudentClubMemberships'].map(take).join('\n') + '\nreturn findStudentClubMemberships;')(Club, Application);
  assert.deepEqual((await find({ email })).map(({ club, member }) => [club.id, member.committee]), [[1, 'PR'], [2, 'Media']]);
  assert.deepEqual(await find({ email: '' }), []);
});
