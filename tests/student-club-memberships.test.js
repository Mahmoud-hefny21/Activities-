const test = require('node:test');
const { serverSource } = require('./helpers/server-source');
const assert = require('node:assert/strict');
const path = require('node:path');
const studentFields = require('../public/assets/js/student-fields');

const source = serverSource();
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
  const Application = {
    find(filter) {
      assert.deepEqual(filter, { email, status: 'accepted' });
      return query([{ id: 9, clubId: 2, email, committee: 'Media' }]);
    }
  };
  const find = new Function(
    'studentFields',
    'Club',
    'Application',
    ['acceptedApplicationsAsMembers', 'buildClubMemberListing', 'findStudentClubMemberships'].map(take).join('\n') +
      '\nreturn findStudentClubMemberships;'
  )(studentFields, Club, Application);
  assert.deepEqual(
    (await find({ email })).map(({ club, member }) => [club.id, member.committee]),
    [
      [1, 'PR'],
      [2, 'Media']
    ]
  );
  assert.deepEqual(await find({ email: '' }), []);
});

test('the member lists of the administrator, staff and president have all details of accepted students, once each', async () => {
  const applications = [
    { id: 8, clubId: 1, studentName: 'In Both', email: 'a@miuegypt.edu.eg', committee: 'PR', phone: '0100', status: 'accepted' },
    {
      id: 9,
      clubId: 1,
      studentName: 'Accepted',
      email: 'c@miuegypt.edu.eg',
      committee: 'Media',
      memberPosition: 'Designer',
      major: 'Business',
      phone: '0111',
      status: 'accepted'
    }
  ];
  // Like the database: only the selected fields come back.
  const query = rows => ({
    fields: null,
    select(fields) {
      this.fields = fields.split(' ');
      return this;
    },
    sort() {
      return this;
    },
    lean() {
      return Promise.resolve(rows.map(row => Object.fromEntries(Object.entries(row).filter(([key]) => this.fields.includes(key)))));
    }
  });
  const Club = {
    find: () =>
      query([{ id: 1, name: 'Utopia', memberRoster: [{ id: 'r1', name: 'In Both', email: 'A@miuegypt.edu.eg', committee: 'PR' }] }])
  };
  const directory = new Function(
    'studentFields',
    'Club',
    'Application',
    'dbReady',
    'persistence',
    ['acceptedApplicationsAsMembers', 'buildClubMemberListing', 'getClubMemberDirectory'].map(take).join('\n') +
      '\nreturn getClubMemberDirectory;'
  )(studentFields, Club, { find: () => query(applications) }, true, { connection: { readyState: 1 } });
  const [club] = await directory();
  assert.equal(club.totalCount, 2);
  const { name, email, committee, position, major, phone } = club.members[1];
  assert.deepEqual(
    { name, email, committee, position, major, phone },
    { name: 'Accepted', email: 'c@miuegypt.edu.eg', committee: 'Media', position: 'Designer', major: 'Business', phone: '0111' }
  );
  const own = source.slice(source.indexOf("app.get('/api/club/members'"));
  for (const field of ['email', 'major', 'phone', 'memberPosition'])
    assert.match(own.match(/status: 'accepted' \}\)\s+\.select\('([^']+)'/)[1], new RegExp('\\b' + field + '\\b'));
});
