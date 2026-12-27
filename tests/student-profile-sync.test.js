const test = require('node:test');
const assert = require('node:assert/strict');
const {
  syncStudentProfileFromMember,
  hydrateStudentProfileFromRosters,
  syncRostersFromStudent,
  correctMisspelledEmail
} = require('../services/accounts/student-profile-sync');

function fakeStudentModel(rows) {
  let created = 0;
  let updates = [];
  return {
    rows,
    get created() {
      return created;
    },
    updates,
    findOne(filter) {
      const found = rows.find(r => r.email === filter.email) || null;
      const chain = {
        select: () => chain,
        lean: async () => (found ? { ...found } : null)
      };
      return chain;
    },
    async updateOne(filter, update) {
      const target = rows.find(row => Object.entries(filter).every(([key, value]) => (row[key] ?? null) === value));
      if (target && update?.$set) Object.assign(target, update.$set);
      updates.push({ filter, set: update?.$set });
      return { modifiedCount: target ? 1 : 0 };
    },
    async create() {
      created += 1;
      throw new Error('Should never create passwordless StudentAccount');
    }
  };
}

function fakeClubModel(clubs) {
  let queries = 0;
  return {
    get queries() {
      return queries;
    },
    find(filter) {
      queries += 1;
      const email = filter['memberRoster.email'];
      const matched = clubs.filter(c => !c.archivedAt && (c.memberRoster || []).some(m => String(m.email || '').toLowerCase() === email));
      const chain = {
        select: () => chain,
        lean: async () => matched
      };
      return chain;
    }
  };
}

test('syncStudentProfileFromMember updates an existing student account with canonical fields', async () => {
  const StudentAccount = fakeStudentModel([
    { _id: 's1', email: 'mahmoud2406700@miuegypt.edu.eg', name: 'mahmoud2406700', universityId: '', major: '', phone: '', age: '' }
  ]);
  const res = await syncStudentProfileFromMember(
    StudentAccount,
    {
      name: 'mahmoud ahmed',
      email: 'MAHMOUD2406700@MIUEGYPT.EDU.EG',
      universityId: '2406700',
      major: 'Computer Science',
      phone: '01012345678',
      age: '20'
    },
    { overwrite: true }
  );
  assert.equal(res.synced, true);
  assert.equal(StudentAccount.rows[0].name, 'Mahmoud Ahmed');
  assert.equal(StudentAccount.rows[0].universityId, '2024/06700');
  assert.equal(StudentAccount.rows[0].major, 'Faculty of Computer Science');
  assert.equal(StudentAccount.rows[0].phone, '01012345678');
});

test('syncStudentProfileFromMember never inserts a passwordless StudentAccount for unsigned-in emails', async () => {
  const StudentAccount = fakeStudentModel([]);
  const res = await syncStudentProfileFromMember(
    StudentAccount,
    {
      name: 'New Member',
      email: 'new2401234@miuegypt.edu.eg',
      universityId: '2024/01234',
      major: 'Faculty of Pharmacy',
      phone: '01099999999',
      age: '21'
    },
    { overwrite: true }
  );
  assert.equal(res.synced, false);
  assert.equal(StudentAccount.rows.length, 0);
  assert.equal(StudentAccount.created, 0);
});

test('a roster cannot replace existing profile data or supply a conflicting MIU ID', async () => {
  const email = 'student2406700@miuegypt.edu.eg';
  const account = { _id: 's3', email, name: 'Student Name', phone: '01012345678', universityId: '' };
  const StudentAccount = fakeStudentModel([account]);
  await syncStudentProfileFromMember(StudentAccount, { email, name: 'Other Name', phone: '01999999999', universityId: '2024/01234' });
  assert.equal(account.name, 'Student Name');
  assert.equal(account.phone, '01012345678');
  assert.equal(account.universityId, '2024/06700');
});

test('a profile edit saved during roster synchronization wins', async () => {
  const account = { _id: 's4', email: 'student@miuegypt.edu.eg', name: 'Student Name', phone: '' };
  const StudentAccount = fakeStudentModel([account]);
  const update = StudentAccount.updateOne;
  StudentAccount.updateOne = (filter, operation) => {
    account.phone = '01012345678';
    return update(filter, operation);
  };
  const result = await syncStudentProfileFromMember(StudentAccount, { email: account.email, phone: '01999999999' });
  assert.equal(result.synced, false);
  assert.equal(account.phone, '01012345678');
});

test('hydrateStudentProfileFromRosters seeds a new student account from their club roster data', async () => {
  const StudentAccount = fakeStudentModel([
    { _id: 's2', email: 'salma2405555@miuegypt.edu.eg', name: 'salma2405555', universityId: '', major: '', phone: '', age: '' }
  ]);
  const Club = fakeClubModel([
    {
      id: 1,
      archivedAt: null,
      memberRoster: [
        {
          name: 'Salma Hassan',
          email: 'salma2405555@miuegypt.edu.eg',
          universityId: '2024/05555',
          major: 'Business Administration',
          phone: '01122334455',
          age: '19',
          committee: 'PR',
          position: 'Member',
          createdAt: '2026-12-01T10:00:00.000Z'
        }
      ]
    }
  ]);
  const hydrated = await hydrateStudentProfileFromRosters(Club, StudentAccount, StudentAccount.rows[0]);
  assert.equal(hydrated.name, 'Salma Hassan');
  assert.equal(hydrated.universityId, '2024/05555');
  assert.equal(hydrated.major, 'Faculty of Business Administration and International Trade');
  assert.equal(hydrated.phone, '01122334455');
  assert.equal(StudentAccount.updates.length, 1);
  assert.equal(StudentAccount.updates[0].set.age, undefined);

  // Calling again when all fields are populated skips querying Club.
  const beforeQueries = Club.queries;
  await hydrateStudentProfileFromRosters(Club, StudentAccount, hydrated);
  assert.equal(Club.queries, beforeQueries);
});

test('profile hydration prefers the student’s linked application over older roster details', async () => {
  const account = { _id: 's5', email: 'student2406700@miuegypt.edu.eg', name: 'Student Name' };
  const StudentAccount = fakeStudentModel([account]);
  const Club = fakeClubModel([{ memberRoster: [{ email: account.email, major: 'Pharmacy', phone: '01912345678' }] }]);
  const Application = {
    findOne(filter) {
      assert.equal(filter.studentAccountId, account._id);
      assert.equal(filter.email, account.email);
      const query = {
        sort: () => query,
        select: () => query,
        lean: async () => ({ studentName: 'Student Name', major: 'Computer Science', phone: '01012345678' })
      };
      return query;
    }
  };
  const profile = await hydrateStudentProfileFromRosters(Club, StudentAccount, account, Application);
  assert.equal(profile.major, 'Faculty of Computer Science');
  assert.equal(profile.phone, '01012345678');
  assert.equal(profile.universityId, '2024/06700');
});

test('a saved profile reaches every club of the student: changed values replace, untouched ones only fill blanks', async () => {
  const email = 'student2406700@miuegypt.edu.eg',
    other = { email: 'other2406701@miuegypt.edu.eg', name: 'Other Person', major: '', phone: '' };
  const rosters = {
    1: [{ email, name: 'Student Name', major: '', phone: '0100', position: 'Member', committee: 'PR' }, { ...other }],
    2: [{ email, name: 'Student Name', major: 'Faculty of Pharmacy', phone: '', position: 'Head of HR', committee: 'HR' }]
  };
  let saves = 0,
    applied;
  const Club = {
    find: () => ({ select: () => ({ lean: async () => [{ id: 1 }, { id: 2 }] }) }),
    findOne: ({ id }) => ({
      select: () => ({
        session: async () => ({
          memberRoster: rosters[id],
          save: async () => {
            saves += 1;
          }
        })
      })
    })
  };
  const Application = {
    find: () => ({
      select: () => ({ lean: async () => [{ id: 5, studentName: 'Student Name', major: applications[0].major, phone: '0109' }] })
    }),
    updateOne: async (filter, update) => {
      applied = { filter, set: update.$set };
    }
  };
  const persistence = { startSession: async () => ({ withTransaction: work => work(), endSession: async () => {} }) };
  const clubs = [{ id: 1, memberRoster: [] }],
    applications = [
      { id: 5, email, status: 'accepted', major: '' },
      { id: 6, email, status: 'pending', major: '' }
    ];
  const stores = { Club, Application, persistence, clubs, applications },
    before = { email, name: 'Student Name', major: '', phone: '0109' };
  await syncRostersFromStudent(stores, before, { ...before, major: 'computer science' });
  assert.deepEqual(rosters[1], [
    { email, name: 'Student Name', major: 'Faculty of Computer Science', phone: '0100', position: 'Member', committee: 'PR' },
    other
  ]);
  assert.deepEqual(rosters[2], [
    { email, name: 'Student Name', major: 'Faculty of Computer Science', phone: '0109', position: 'Head of HR', committee: 'HR' }
  ]);
  assert.deepEqual(applied, { filter: { id: 5, email, status: 'accepted' }, set: { major: 'Faculty of Computer Science' } });
  assert.equal(clubs[0].memberRoster, rosters[1]);
  assert.deepEqual(
    applications.map(item => item.major),
    ['Faculty of Computer Science', '']
  );
  // Saving again without a change writes nothing, and a cleared value never empties a club's list.
  saves = 0;
  applied = null;
  await syncRostersFromStudent(stores, { ...before, major: 'Faculty of Computer Science' }, { ...before, major: '' });
  assert.deepEqual([saves, applied, rosters[1][0].major], [0, null, 'Faculty of Computer Science']);
});

test('signing in only fills what a club does not know: a correction written in the members list stays', async () => {
  const email = 'maria2306564@miuegypt.edu.eg',
    profile = { email, name: 'Maria Adel', major: 'Pharmacy', phone: '0111' };
  const rosters = {
    1: [{ email, name: 'maria2306564', major: '', phone: '0100' }],
    2: [{ email, name: 'Maria Adel Samir', major: 'Faculty of Dentistry', phone: '0111' }]
  };
  const saved = [],
    updates = [];
  const Club = {
    find: () => ({ select: () => ({ lean: async () => [1, 2].map(id => ({ id, memberRoster: rosters[id] })) }) }),
    findOne: ({ id }) => ({
      select: () => ({
        session: async () => ({
          memberRoster: rosters[id],
          save: async () => {
            saved.push(id);
          }
        })
      })
    })
  };
  const Application = {
    find: () => ({ select: () => ({ lean: async () => [{ id: 7, studentName: 'M. Adel', major: 'Faculty of Dentistry', phone: '' }] }) }),
    updateOne: async (filter, change) => {
      updates.push([filter.id, change.$set]);
    }
  };
  const persistence = { startSession: async () => ({ withTransaction: work => work(), endSession: async () => {} }) };
  await syncRostersFromStudent({ Club, Application, persistence }, profile, profile);
  assert.deepEqual(rosters[1], [{ email, name: 'Maria Adel', major: 'Faculty of Pharmacy', phone: '0100' }]);
  assert.deepEqual(rosters[2], [{ email, name: 'Maria Adel Samir', major: 'Faculty of Dentistry', phone: '0111' }]);
  assert.deepEqual(saved, [1]);
  assert.deepEqual(updates, [[7, { phone: '0111' }]]);
});

test('a Google sign-in corrects the misspelled email in a club list, and only when the MIU ID proves it is the same student', async () => {
  const right = 'sara2412345@miuegypt.edu.eg',
    wrong = 'sarra2412345@miuegypt.edu.eg',
    id = '2024/12345';
  const run = async ({ twin = {}, staff = false, memberId = id, already = false } = {}) => {
    const club = {
      id: 7,
      saved: 0,
      memberRoster: [{ email: wrong, universityId: memberId, phone: '1' }, ...(already ? [{ email: right, universityId: id }] : [])],
      async save() {
        this.saved += 1;
      }
    };
    const accounts = [{ email: right }, { email: wrong, googleSub: null, lastLoginAt: null, ...twin }],
      cache = [{ id: 7, memberRoster: [] }];
    const chain = value => ({
      select() {
        return this;
      },
      session: async () => value,
      lean: async () => value
    });
    await correctMisspelledEmail(
      {
        Club: {
          find: filter => chain(club.memberRoster.some(m => m.email === filter['memberRoster.email']) ? [{ id: 7 }] : []),
          findOne: () => chain(club)
        },
        StudentAccount: {
          find: filter => {
            assert.equal(filter.universityId, id);
            return chain(accounts.filter(a => a.email !== filter.email.$ne));
          }
        },
        ClubAccount: { exists: async () => staff },
        clubs: cache,
        persistence: { startSession: async () => ({ withTransaction: work => work(), endSession: async () => {} }) }
      },
      right
    );
    return { email: club.memberRoster[0].email, saved: club.saved, cached: cache[0].memberRoster.length };
  };
  assert.deepEqual(await run(), { email: right, saved: 1, cached: 1 });
  const untouched = { email: wrong, saved: 0, cached: 0 };
  assert.deepEqual(await run({ twin: { googleSub: 'g' } }), untouched, 'someone signs in with that email');
  assert.deepEqual(await run({ twin: { lastLoginAt: new Date() } }), untouched);
  assert.deepEqual(await run({ staff: true }), untouched, 'that email has a role');
  assert.deepEqual(await run({ memberId: '2024/99999' }), untouched, 'the club wrote another ID');
  assert.deepEqual(await run({ already: true }), untouched, 'the student is in the list already');
});
