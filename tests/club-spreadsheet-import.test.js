const test = require('node:test');
const assert = require('node:assert/strict');

function createImportHarness({ clubs = [], accounts = [], failCommit = false } = {}) {
  const routes = new Map();
  const state = { clubs: structuredClone(clubs), accounts: structuredClone(accounts), undoRecords: [], imagesDeleted: [] };
  let sessionNumber = 0;
  const matchesRole = (account, role, clubId) =>
    (account.roleAssignments || []).some(item => item.role === role && item.clubId === clubId) ||
    (account.role === role && account.clubId === clubId);
  const viewAccounts = session => {
    const result = [...state.accounts, ...(session?.pendingAccounts || [])].map(account => ({ ...account }));
    for (const update of session?.pendingAccountUpdates || []) {
      const index = result.findIndex(account => account._id === update.id);
      if (index >= 0) result[index] = { ...result[index], ...update.value };
    }
    return result.filter(account => !(session?.pendingDeletes || []).includes(account._id));
  };
  const session = () => {
    const value = {
      pendingClubs: [],
      pendingClubUpdates: [],
      pendingAccounts: [],
      pendingAccountUpdates: [],
      pendingDeletes: [],
      pendingUndoRecords: [],
      pendingUndoUpdates: [],
      startTransaction() {},
      async commitTransaction() {
        if (failCommit) throw new Error('COMMIT_ACK_LOST');
        for (const update of this.pendingClubUpdates) Object.assign(update.existing, update.value);
        for (const update of this.pendingAccountUpdates) {
          const existing = [...state.accounts, ...this.pendingAccounts].find(account => account._id === update.id);
          if (existing) Object.assign(existing, update.value);
        }
        for (const update of this.pendingUndoUpdates) {
          const existing = state.undoRecords.find(record => record.id === update.id);
          if (existing) Object.assign(existing, update.value);
        }
        state.clubs.push(...this.pendingClubs);
        state.accounts.push(...this.pendingAccounts);
        state.undoRecords.push(...this.pendingUndoRecords);
        state.accounts = state.accounts.filter(account => !this.pendingDeletes.includes(account._id));
        state.clubs = state.clubs.filter(club => !(this.pendingClubDeletes || []).includes(club.id));
      },
      async abortTransaction() {
        this.pendingClubs = [];
        this.pendingClubUpdates = [];
        this.pendingAccounts = [];
        this.pendingAccountUpdates = [];
        this.pendingDeletes = [];
        this.pendingUndoRecords = [];
        this.pendingUndoUpdates = [];
        this.pendingClubDeletes = [];
      },
      async endSession() {}
    };
    return value;
  };
  const query = value => ({
    select() {
      return this;
    },
    read() {
      return this;
    },
    session() {
      return this;
    },
    lean: async () => value
  });
  const context = {
    app: {
      post: (path, ...handlers) => routes.set(`POST ${path}`, handlers.at(-1)),
      get: (path, ...handlers) => routes.set(`GET ${path}`, handlers.at(-1))
    },
    isSameOriginRequest: () => true,
    requireLiveDatabase: () => true,
    cleanText: (value, max) =>
      String(value || '')
        .trim()
        .slice(0, max),
    emailMatches: () => false,
    cloudinaryFolders: { club: 'clubs' },
    cloudinaryConfigured: true,
    cloudinary: {
      uploader: {
        destroy: async id => {
          state.imagesDeleted.push(id);
        }
      }
    },
    readCloudinaryAsset: async (url, publicId) => ({ url, publicId }),
    DEFAULT_REQUIREMENTS: 'Contact the club for current application requirements.',
    makeClub: async (payload, existing, id, image) => ({
      id,
      sortOrder: id,
      name: payload.name,
      committee: payload.committee,
      category: payload.category,
      tagline: payload.tagline,
      description: payload.description,
      requirements: payload.requirements,
      image: image.url,
      imagePublicId: image.publicId,
      imageFit: 'contain',
      status: 'open',
      seats: 0,
      members: 0,
      memberRoster: [],
      committeeAvailability: [],
      applicants: 0,
      applicationFields: [],
      archivedAt: null
    }),
    removeClubImage: async club => {
      state.imagesDeleted.push(club.imagePublicId);
    },
    writePrivateClubAccountsFile() {},
    clubs: [],
    clubAccounts: [],
    persistence: { startSession: async () => session() },
    Club: {
      find: filter => ({
        select() {
          return this;
        },
        session() {
          return this;
        },
        read() {
          return this;
        },
        lean: async () =>
          state.clubs
            .filter(
              club =>
                !filter['memberRoster.email'] || (club.memberRoster || []).some(member => member.email === filter['memberRoster.email'])
            )
            .map(club => ({ ...club }))
      }),
      findOne(filter) {
        let active;
        const view = () => {
          const club = [...state.clubs, ...(active?.pendingClubs || [])].find(item => item.id === filter.id);
          return club
            ? Object.assign(
                structuredClone(club),
                ...(active?.pendingClubUpdates || []).filter(item => item.existing === club).map(item => structuredClone(item.value))
              )
            : null;
        };
        return {
          select() {
            return this;
          },
          session(value) {
            active = value;
            return this;
          },
          read() {
            return this;
          },
          lean: async () => view(),
          then(resolve, reject) {
            const found = view();
            if (found) {
              found.memberRoster ||= [];
              found.save = async () => {
                active.pendingClubUpdates.push({
                  existing: [...state.clubs, ...active.pendingClubs].find(item => item.id === filter.id),
                  value: {
                    memberRoster: structuredClone(found.memberRoster),
                    members: found.members,
                    updatedAt: `saved-${++sessionNumber}`
                  }
                });
              };
            }
            return Promise.resolve(found).then(resolve, reject);
          }
        };
      },
      findOneAndUpdate(filter, operation, options) {
        const existing = state.clubs.find(club => club.id === filter.id && !club.archivedAt);
        if (!existing) return query(null);
        const updated = { ...existing, ...operation.$set };
        if (options.session) options.session.pendingClubUpdates.push({ existing, value: updated });
        return query(updated);
      },
      create: async ([club], options) => {
        const saved = structuredClone(club);
        options.session.pendingClubs.push(saved);
        return [saved];
      },
      deleteOne: async (filter, options) => {
        const session = options?.session;
        const club = state.clubs.find(item => item.id === filter.id);
        if (!club) return { deletedCount: 0 };
        session.pendingClubDeletes ||= [];
        session.pendingClubDeletes.push(filter.id);
        return { deletedCount: 1 };
      }
    },
    ClubAccount: {
      findOne(filter) {
        let activeSession;
        return {
          session(value) {
            activeSession = value;
            return this;
          },
          lean: async () => viewAccounts(activeSession).find(account => account.email === filter.email) || null
        };
      },
      find(filter) {
        let sessionValue;
        const alternatives = filter.$or || [];
        return {
          session(value) {
            sessionValue = value;
            return this;
          },
          lean: async () =>
            viewAccounts(sessionValue).filter(account =>
              alternatives.some(test => {
                const assignment = test.roleAssignments?.$elemMatch;
                return assignment
                  ? matchesRole(account, assignment.role, assignment.clubId)
                  : account.role === test.role && account.clubId === test.clubId;
              })
            )
        };
      },
      findOneAndUpdate(filter, operation, options) {
        const current = viewAccounts(options.session).find(account => account._id === filter._id);
        if (!current) return query(null);
        const updated = {
          ...current,
          ...operation.$set,
          sessionVersion: (current.sessionVersion || 0) + (operation.$inc?.sessionVersion || 0)
        };
        options.session.pendingAccountUpdates.push({ id: filter._id, value: updated });
        return query(updated);
      },
      deleteOne: async (filter, options) => {
        const current = viewAccounts(options.session).find(account =>
          filter._id ? account._id === filter._id : account.email === filter.email
        );
        if (current) options.session.pendingDeletes.push(current._id);
        return { deletedCount: current ? 1 : 0 };
      },
      create: async ([account], options) => {
        const created = { ...account, _id: `account-${++sessionNumber}` };
        options.session.pendingAccounts.push(created);
        return [{ toObject: () => created }];
      }
    },
    AuditLog: {
      findOne(filter) {
        let active;
        return {
          session(value) {
            active = value;
            return this;
          },
          read() {
            return this;
          },
          lean: async () => {
            const records = [...state.undoRecords, ...(active?.pendingUndoRecords || [])];
            return records.find(item => Object.entries(filter).every(([key, value]) => item[key] === value)) || null;
          }
        };
      },
      find(filter) {
        let active,
          limit = Infinity,
          ascending = false;
        return {
          session(value) {
            active = value;
            return this;
          },
          read() {
            return this;
          },
          sort(spec) {
            ascending = spec?.timestamp === 1;
            return this;
          },
          limit(value) {
            limit = value;
            return this;
          },
          lean: async () => {
            const rows = [...state.undoRecords, ...(active?.pendingUndoRecords || [])].filter(item =>
              Object.entries(filter).every(([key, value]) => item[key] === value)
            );
            return ascending ? rows.slice(0, limit) : rows.slice(-limit).reverse();
          }
        };
      },
      exists: async filter => state.undoRecords.some(item => Object.entries(filter).every(([key, value]) => item[key] === value)),
      findOneAndUpdate(filter, operation, options) {
        const current = [...state.undoRecords, ...(options.session?.pendingUndoRecords || [])].find(item => item.id === filter.id);
        if (!current) return query(null);
        const updated = { ...current, ...operation.$set };
        options.session.pendingUndoUpdates.push({ id: current.id, value: updated });
        return query(updated);
      },
      create: async ([record], options) => {
        options.session.pendingUndoRecords.push(structuredClone(record));
        return [record];
      }
    },
    StudentAccount: {
      findOne: ({ email }) => query(email === 'president@miuegypt.edu.eg' ? { email, name: 'Mona Adel Samir', major: 'Pharmacy' } : null)
    },
    Application: {
      find: () => query([]),
      countDocuments: () => ({
        session() {
          return this;
        },
        then(resolve) {
          resolve(0);
        }
      })
    },
    ContentRequest: {
      countDocuments: () => ({
        session() {
          return this;
        },
        then(resolve) {
          resolve(0);
        }
      })
    },
    EventRegistration: {
      countDocuments: () => ({
        session() {
          return this;
        },
        then(resolve) {
          resolve(0);
        }
      })
    },
    AttendanceSession: {
      countDocuments: () => ({
        session() {
          return this;
        },
        then(resolve) {
          resolve(0);
        }
      })
    },
    AttendanceAssignment: {
      countDocuments: () => ({
        session() {
          return this;
        },
        then(resolve) {
          resolve(0);
        }
      })
    },
    AttendanceRecord: {
      countDocuments: () => ({
        session() {
          return this;
        },
        then(resolve) {
          resolve(0);
        }
      })
    },
    SpeakerRequest: {
      countDocuments: () => ({
        session() {
          return this;
        },
        then(resolve) {
          resolve(0);
        }
      })
    },
    SpeakerInvite: {
      countDocuments: () => ({
        session() {
          return this;
        },
        then(resolve) {
          resolve(0);
        }
      })
    },
    StudentInterest: {
      countDocuments: () => ({
        session() {
          return this;
        },
        then(resolve) {
          resolve(0);
        }
      })
    },
    Graduate: require('./helpers/graduates.cjs').graduatesOf('gone@miuegypt.edu.eg'),
    adminEmail: () => 'admin@miuegypt.edu.eg'
  };
  require('../services/clubs/club-import-routes').registerClubImport(context.app, {
    ...context,
    getClubs: () => context.clubs,
    getClubAccounts: () => context.clubAccounts,
    getSessionSecret: () => 'test-session-secret'
  });
  async function importBatch(records, importId, source) {
    const res = {
      statusCode: 200,
      headers: {},
      status(code) {
        this.statusCode = code;
        return this;
      },
      setHeader(key, value) {
        this.headers[key] = value;
      },
      json(body) {
        this.body = body;
        return this;
      }
    };
    await routes.get('POST /api/admin/clubs/import')({ body: { records, ...(importId ? { importId } : {}), source } }, res);
    return res;
  }
  async function undoImport(importId) {
    const res = {
      statusCode: 200,
      headers: {},
      status(code) {
        this.statusCode = code;
        return this;
      },
      setHeader(key, value) {
        this.headers[key] = value;
      },
      json(body) {
        this.body = body;
        return this;
      }
    };
    await routes.get('POST /api/admin/clubs/import/undo')({ body: { importId } }, res);
    return res;
  }
  async function latestUndo() {
    const res = {
      statusCode: 200,
      headers: {},
      status(code) {
        this.statusCode = code;
        return this;
      },
      setHeader(key, value) {
        this.headers[key] = value;
      },
      json(body) {
        this.body = body;
        return this;
      }
    };
    await routes.get('GET /api/admin/clubs/import/undo/latest')({}, res);
    return res;
  }
  return { state, importBatch, undoImport, latestUndo };
}

const image = index => ({
  url: `https://res.cloudinary.com/test/image/upload/clubs/club-${index}.jpg`,
  publicId: `clubs/clubs-00000000-0000-4000-8000-${String(index).padStart(12, '0')}`
});
const row = (name, index, presidentEmail = 'president@miuegypt.edu.eg', vicePresidentEmail = 'vice@miuegypt.edu.eg') => ({
  name,
  category: 'Student club',
  description: `${name} description`,
  presidentName: 'President Name',
  presidentEmail,
  vicePresidentName: 'Vice President Name',
  vicePresidentEmail,
  image: image(index),
  newClub: { committee: 'Main Committee', tagline: `${name} activities`, requirements: 'Open to MIU students' }
});

test('club import creates clubs, verifies images, and saves both MIU dashboard roles atomically', async () => {
  const harness = createImportHarness();
  const result = await harness.importBatch([{ ...row('New Club', 1), rowNumber: 43 }]);
  assert.equal(result.statusCode, 200);
  assert.equal(result.body.imported, 1);
  assert.equal(result.body.created, 1);
  assert.equal(result.body.updated, 0);
  assert.equal(result.body.rolesAssigned, 2);
  assert.equal(result.body.rowResults[0].rowNumber, 43);
  assert.equal(result.body.rowResults[0].status, 'inserted');
  assert.equal(result.body.rowResults[0].clubId, harness.state.clubs[0].id);
  assert.equal(harness.state.clubs.length, 1);
  assert.equal(harness.state.clubs[0].name, 'New Club');
  assert.equal(harness.state.clubs[0].imagePublicId, image(1).publicId);
  assert.equal(harness.state.clubs[0].sortOrder, -1);
  assert.equal(harness.state.accounts.find(account => account.role === 'president').email, 'president@miuegypt.edu.eg');
  assert.equal(harness.state.accounts.find(account => account.role === 'vice_president').email, 'vice@miuegypt.edu.eg');
});

test('a graduate cannot become president or vice president through the import, and nothing of the workbook is saved', async () => {
  for (const officers of [['gone@miuegypt.edu.eg'], [undefined, 'gone@miuegypt.edu.eg']]) {
    const harness = createImportHarness();
    const result = await harness.importBatch([
      row('First Club', 1, 'other@miuegypt.edu.eg', 'another@miuegypt.edu.eg'),
      row('New Club', 2, ...officers)
    ]);
    assert.equal(result.statusCode, 409);
    assert.match(result.body.message, /marked as graduated/);
    assert.deepEqual([harness.state.clubs.length, harness.state.accounts.length], [0, 0]);
  }
});

test('a club without a tagline gets whole sentences or whole words of its description', async () => {
  const harness = createImportHarness(),
    words = 'drawing '.repeat(30).trim();
  await harness.importBatch([
    { name: 'One', description: `We draw together. ${words}`, image: image(12) },
    { name: 'Two', description: words, image: image(13) }
  ]);
  assert.equal(harness.state.clubs[0].tagline, 'We draw together.');
  assert.match(harness.state.clubs[1].tagline, /^(?:drawing )+drawing…$/);
  assert.ok(harness.state.clubs[1].tagline.length <= 140);
});

test('club-only import creates a club with safe defaults and no officer accounts', async () => {
  const harness = createImportHarness();
  const clubOnly = { name: 'Sketching Club', description: 'A club for drawing and design.', image: image(11) };
  const result = await harness.importBatch([clubOnly]);
  assert.equal(result.statusCode, 200);
  assert.equal(result.body.created, 1);
  assert.equal(result.body.rolesAssigned, 0);
  assert.equal(harness.state.clubs[0].category, 'Other');
  assert.equal(harness.state.clubs[0].committee, 'Sketching Club');
  assert.equal(harness.state.clubs[0].tagline, 'A club for drawing and design.');
  assert.equal(harness.state.clubs[0].requirements, 'Contact the club for current application requirements.');
  assert.equal(harness.state.accounts.length, 0);
});

test('the first and second vice president both receive the standard vice president role for the same club', async () => {
  const harness = createImportHarness();
  const secondVicePresidentEmail = 'second-vice@miuegypt.edu.eg';
  const result = await harness.importBatch([{ ...row('Two Vice Presidents Club', 12), secondVicePresidentEmail }]);
  assert.equal(result.statusCode, 200);
  assert.equal(result.body.rolesAssigned, 3);
  const club = harness.state.clubs[0];
  const vicePresidents = harness.state.accounts.filter(account => account.role === 'vice_president' && account.clubId === club.id);
  assert.deepEqual(vicePresidents.map(account => account.email).sort(), [secondVicePresidentEmail, 'vice@miuegypt.edu.eg']);
  assert.equal(club.officers.secondVicePresident.email, secondVicePresidentEmail);
});

test('omitting officer emails preserves existing club role assignments', async () => {
  const existing = {
    id: 8,
    name: 'Existing Club',
    category: 'Arts',
    description: 'Old description',
    image: 'old-image',
    imagePublicId: 'clubs/old-image',
    archivedAt: null
  };
  const president = {
    _id: 'president-8',
    email: 'president@miuegypt.edu.eg',
    role: 'president',
    clubId: 8,
    roleAssignments: [{ role: 'president', clubId: 8, committee: '' }]
  };
  const vice = {
    _id: 'vice-8',
    email: 'vice@miuegypt.edu.eg',
    role: 'vice_president',
    clubId: 8,
    roleAssignments: [{ role: 'vice_president', clubId: 8, committee: '' }]
  };
  const harness = createImportHarness({ clubs: [existing], accounts: [president, vice] });
  const result = await harness.importBatch([{ name: 'Existing Club', description: 'Updated description', image: image(12) }]);
  assert.equal(result.statusCode, 200);
  assert.equal(result.body.rolesAssigned, 0);
  assert.deepEqual(harness.state.accounts.map(account => account.email).sort(), [president.email, vice.email].sort());
  assert.equal(harness.state.clubs[0].category, 'Arts');
  assert.deepEqual(
    harness.state.accounts[0].roleAssignments.map(item => item.role),
    ['president']
  );
  assert.deepEqual(
    harness.state.accounts[1].roleAssignments.map(item => item.role),
    ['vice_president']
  );
});

test('known club name variants update the existing record and use the workbook name and description', async () => {
  const existing = {
    id: 14,
    name: 'Theater',
    category: 'Arts',
    description: 'Current website description',
    image: 'old-image',
    imagePublicId: 'clubs/old-image',
    archivedAt: null
  };
  const harness = createImportHarness({ clubs: [existing] });
  const result = await harness.importBatch([
    { name: 'MIU Theatre', category: 'Official theatre', description: 'Description from workbook', image: image(13) }
  ]);
  assert.equal(result.statusCode, 200);
  assert.equal(result.body.created, 0);
  assert.equal(result.body.updated, 1);
  assert.equal(result.body.rowResults[0].status, 'updated');
  assert.match(result.body.rowResults[0].reason, /no duplicate/);
  assert.equal(harness.state.clubs.length, 1);
  assert.equal(harness.state.clubs[0].id, 14);
  assert.equal(harness.state.clubs[0].name, 'MIU Theatre');
  assert.equal(harness.state.clubs[0].description, 'Description from workbook');
  assert.equal(harness.state.clubs[0].category, 'Official theatre');
  assert.deepEqual(harness.state.imagesDeleted, []);
});

test('each configured workbook variant maps to its current website club', async () => {
  for (const [workbookName, currentName] of [
    ['Tuners', 'Tunners'],
    ['IEEE MIU SB', 'IEEE'],
    ['MIU-MUNAL', 'MUN']
  ]) {
    const harness = createImportHarness({
      clubs: [{ id: 21, name: currentName, description: 'Old', imagePublicId: 'clubs/old-image', archivedAt: null }]
    });
    const result = await harness.importBatch([{ name: workbookName, description: `${workbookName} description`, image: image(20) }]);
    assert.equal(result.statusCode, 200, `${workbookName} should update ${currentName}`);
    assert.equal(result.body.created, 0);
    assert.equal(result.body.updated, 1);
    assert.equal(harness.state.clubs.length, 1);
    assert.equal(harness.state.clubs[0].name, workbookName);
    assert.equal(harness.state.clubs[0].description, `${workbookName} description`);
  }
});

test('undo restores an updated club record and removes the imported image', async () => {
  const existing = {
    id: 30,
    name: 'Theater',
    category: 'Arts',
    description: 'Original description',
    image: 'old-url',
    imagePublicId: 'clubs/old-image',
    archivedAt: null
  };
  const harness = createImportHarness({ clubs: [existing] });
  const imported = await harness.importBatch([
    { name: 'MIU Theatre', category: 'Official theatre', description: 'Workbook description', image: image(30) }
  ]);
  assert.equal(imported.statusCode, 200);
  assert.equal(imported.body.undoAvailable, true);
  const latest = await harness.latestUndo();
  assert.equal(latest.body.available, true);
  assert.equal(latest.body.importId, imported.body.importId);
  const undone = await harness.undoImport(imported.body.importId);
  assert.equal(undone.statusCode, 200, JSON.stringify(undone.body));
  assert.equal(harness.state.clubs.length, 1);
  assert.equal(harness.state.clubs[0].name, 'Theater');
  assert.equal(harness.state.clubs[0].description, 'Original description');
  assert.equal(harness.state.clubs[0].imagePublicId, 'clubs/old-image');
  assert.deepEqual(harness.state.imagesDeleted, [image(30).publicId]);
  const secondUndo = await harness.undoImport(imported.body.importId);
  assert.equal(secondUndo.statusCode, 409);
});

test('undo refuses to overwrite club edits made after the import', async () => {
  const existing = {
    id: 32,
    name: 'Theater',
    category: 'Arts',
    description: 'Original',
    imagePublicId: 'clubs/old-image',
    archivedAt: null
  };
  const harness = createImportHarness({ clubs: [existing] });
  const imported = await harness.importBatch([{ name: 'MIU Theatre', description: 'Workbook', image: image(32) }]);
  harness.state.clubs[0].description = 'Later admin change';
  const undone = await harness.undoImport(imported.body.importId);
  assert.equal(undone.statusCode, 409);
  assert.equal(harness.state.clubs[0].description, 'Later admin change');
});

test('the president and vice president of a newly imported club are in its members list, and the import can still be undone', async () => {
  const harness = createImportHarness();
  const imported = await harness.importBatch([row('New Club', 1)]);
  assert.equal(imported.statusCode, 200, JSON.stringify(imported.body));
  const [club] = harness.state.clubs;
  assert.deepEqual(
    club.memberRoster.map(item => [item.email, item.position, item.committee]),
    [
      ['president@miuegypt.edu.eg', 'President', 'Board'],
      ['vice@miuegypt.edu.eg', 'Vice President', 'Board']
    ]
  );
  assert.equal(club.memberRoster[0].name, 'Mona Adel Samir');
  assert.equal(club.members, 2);
  const undone = await harness.undoImport(imported.body.importId);
  assert.equal(undone.statusCode, 200, JSON.stringify(undone.body));
  assert.equal(harness.state.clubs.length, 0);
});

test('undo takes the president of the sheet out of the members list of a club that existed, and the next import keeps logos in use', async () => {
  const member = { id: 'm1', name: 'Old Member', email: 'old@miuegypt.edu.eg', position: 'Member', committee: 'HR' };
  const harness = createImportHarness({
    clubs: [
      {
        id: 4,
        name: 'Old Club',
        description: 'Saved',
        image: 'x',
        imagePublicId: 'live-logo',
        members: 1,
        memberRoster: [member],
        archivedAt: null
      }
    ]
  });
  const sheet = [
    { name: 'Old Club', description: 'Workbook', presidentName: 'New President', presidentEmail: 'president@miuegypt.edu.eg' }
  ];
  const imported = await harness.importBatch(sheet);
  assert.equal(imported.statusCode, 200, JSON.stringify(imported.body));
  assert.deepEqual([harness.state.clubs[0].members, harness.state.clubs[0].memberRoster.length], [2, 2]);
  const undone = await harness.undoImport(imported.body.importId);
  assert.equal(undone.statusCode, 200, JSON.stringify(undone.body));
  assert.deepEqual([harness.state.clubs[0].members, harness.state.clubs[0].memberRoster], [1, [member]]);
  assert.equal((await harness.importBatch(sheet)).statusCode, 200);
  assert.deepEqual(harness.state.imagesDeleted, []);
});

test('undo removes a newly imported club when no activity was added afterward', async () => {
  const harness = createImportHarness();
  const imported = await harness.importBatch([{ name: 'Undo New Club', description: 'New club description', image: image(31) }]);
  assert.equal(imported.statusCode, 200);
  const undone = await harness.undoImport(imported.body.importId);
  assert.equal(undone.statusCode, 200, JSON.stringify(undone.body));
  assert.equal(harness.state.clubs.length, 0);
  assert.deepEqual(harness.state.imagesDeleted, [image(31).publicId]);
});

test('duplicate rows that use a known name variant are rejected before database changes', async () => {
  const harness = createImportHarness();
  const result = await harness.importBatch([
    { name: 'MIU Theatre', description: 'First description', image: image(14) },
    { name: 'Theater', description: 'Second description', image: image(15) }
  ]);
  assert.equal(result.statusCode, 400);
  assert.equal(harness.state.clubs.length, 0);
  assert.equal(harness.state.accounts.length, 0);
});

test('club import replaces the old officers, preserves their unrelated roles, and updates an existing club in place', async () => {
  const harness = createImportHarness({
    clubs: [
      {
        id: 7,
        name: 'Existing Club',
        category: 'Old',
        description: 'Old description',
        image: 'old-image',
        imagePublicId: 'clubs/old-image',
        archivedAt: null
      }
    ],
    accounts: [
      {
        _id: 'old-president',
        email: 'old-president@miuegypt.edu.eg',
        role: 'president',
        clubId: 7,
        sessionVersion: 2,
        roleAssignments: [
          { role: 'president', clubId: 7, committee: '' },
          { role: 'head', clubId: 9, committee: 'Media' }
        ]
      },
      {
        _id: 'old-vice',
        email: 'old-vice@miuegypt.edu.eg',
        role: 'vice_president',
        clubId: 7,
        sessionVersion: 0,
        roleAssignments: [{ role: 'vice_president', clubId: 7, committee: '' }]
      }
    ]
  });
  const result = await harness.importBatch([row('Existing Club', 2, 'new-president@miuegypt.edu.eg', 'new-vice@miuegypt.edu.eg')]);
  assert.equal(result.statusCode, 200);
  assert.equal(result.body.created, 0);
  assert.equal(result.body.updated, 1);
  assert.equal(harness.state.clubs.length, 1);
  assert.equal(harness.state.clubs[0].id, 7);
  assert.equal(harness.state.clubs[0].description, 'Existing Club description');
  assert.equal(
    harness.state.accounts.some(account => account.email === 'old-vice@miuegypt.edu.eg'),
    false
  );
  const previousPresident = harness.state.accounts.find(account => account.email === 'old-president@miuegypt.edu.eg');
  assert.deepEqual(
    previousPresident.roleAssignments.map(item => item.role),
    ['head']
  );
  assert.equal(
    harness.state.accounts.some(account => account.email === 'new-president@miuegypt.edu.eg' && account.role === 'president'),
    true
  );
  assert.equal(
    harness.state.accounts.some(account => account.email === 'new-vice@miuegypt.edu.eg' && account.role === 'vice_president'),
    true
  );
  assert.deepEqual(harness.state.imagesDeleted, []);
});

test('club import moves the President and Vice President badges with the roles, and undo moves them back', async () => {
  const mail = name => `${name}@miuegypt.edu.eg`;
  const member = (name, position, committee) => ({ id: name, name, email: mail(name), position, committee });
  const harness = createImportHarness({
    clubs: [
      {
        id: 7,
        name: 'Existing Club',
        category: 'Old',
        description: 'Old',
        image: 'old-image',
        imagePublicId: 'clubs/old-image',
        archivedAt: null,
        memberRoster: [
          member('old-president', 'President', 'Board'),
          member('old-vice', 'Vice President', 'Board'),
          member('new-president', 'Member', 'PR'),
          member('other', 'Head of PR', 'PR')
        ]
      }
    ],
    accounts: [
      ['old-president', 'president'],
      ['old-vice', 'vice_president']
    ].map(([name, role]) => ({
      _id: name,
      email: mail(name),
      role,
      clubId: 7,
      sessionVersion: 0,
      roleAssignments: [{ role, clubId: 7, committee: '' }]
    }))
  });
  const badges = () => harness.state.clubs[0].memberRoster.map(item => `${item.position}|${item.committee}`);
  // The old president becomes the vice president.
  const result = await harness.importBatch([row('Existing Club', 2, mail('new-president'), mail('old-president'))]);
  assert.equal(result.statusCode, 200, JSON.stringify(result.body));
  assert.deepEqual(badges(), ['Vice President|Board', 'Member|General', 'President|Board', 'Head of PR|PR']);
  const undone = await harness.undoImport(result.body.importId);
  assert.equal(undone.statusCode, 200, JSON.stringify(undone.body));
  assert.deepEqual(badges(), ['President|Board', 'Vice President|Board', 'Member|General', 'Head of PR|PR']);
});

test('club import rejects malformed manager identities before making any database changes', async () => {
  const harness = createImportHarness();
  const invalid = row('Invalid Club', 3, 'student@example.com');
  invalid.rowNumber = 53;
  const result = await harness.importBatch([invalid]);
  assert.equal(result.statusCode, 400);
  assert.match(result.body.message, /row 53/);
  assert.equal(harness.state.clubs.length, 0);
  assert.equal(harness.state.accounts.length, 0);
});

test('ambiguous transaction commit keeps uploaded images and tells the admin to verify before retrying', async () => {
  const harness = createImportHarness({ failCommit: true });
  const result = await harness.importBatch([row('Unconfirmed Club', 4)]);
  assert.equal(result.statusCode, 503);
  assert.equal(result.body.commitUncertain, true);
  assert.equal(result.body.rowResults, undefined);
  assert.equal(harness.state.clubs.length, 0);
  assert.equal(harness.state.accounts.length, 0);
  assert.deepEqual(harness.state.imagesDeleted, []);
});

test('a two-batch import adds one undo record per batch and undo restores both without updating the audit log', async () => {
  const first = {
    id: 40,
    name: 'First Club',
    category: 'Arts',
    description: 'Old first',
    image: 'old-1',
    imagePublicId: 'clubs/old-1',
    archivedAt: null
  };
  const second = {
    id: 41,
    name: 'Second Club',
    category: 'Arts',
    description: 'Old second',
    image: 'old-2',
    imagePublicId: 'clubs/old-2',
    archivedAt: null
  };
  const harness = createImportHarness({ clubs: [first, second] });
  const importId = '11111111-2222-4333-8444-555555555555';
  const source = { fileName: 'C:/private/Club officers.xlsx', sheetNames: ['Leaders', 'Club Profiles'] };
  assert.equal(
    (await harness.importBatch([{ name: 'First Club', description: 'New first', image: image(40) }], importId, source)).statusCode,
    200
  );
  assert.equal(
    (await harness.importBatch([{ name: 'Second Club', description: 'New second', image: image(41) }], importId, source)).statusCode,
    200
  );
  assert.equal(harness.state.undoRecords.filter(record => record.targetId === importId).length, 2);
  const latest = (await harness.latestUndo()).body;
  assert.equal(latest.available, true);
  assert.equal(latest.updated, 2);
  assert.equal(latest.created, 0);
  assert.equal(latest.source.fileName, 'Club officers.xlsx');
  assert.deepEqual(Array.from(latest.source.sheetNames), source.sheetNames);
  const undone = await harness.undoImport(importId);
  assert.equal(undone.statusCode, 200);
  assert.equal(undone.body.undone, 2);
  assert.equal(harness.state.clubs.find(club => club.id === 40).description, 'Old first');
  assert.equal(harness.state.clubs.find(club => club.id === 41).description, 'Old second');
  const history = (await harness.latestUndo()).body;
  assert.equal(history.available, false);
  assert.equal(history.undone, true);
  assert.equal(history.source.fileName, 'Club officers.xlsx');
});

test('an undo record sealed by another server is reported as such, not as an outage', async () => {
  const harness = createImportHarness();
  await harness.importBatch([{ ...row('New Club', 1), rowNumber: 2 }]);
  harness.state.undoRecords[0].details = require('../services/clubs/club-import-undo').seal({ clubs: [] }, 'another secret');
  const latest = await harness.latestUndo();
  assert.equal(latest.statusCode, 200);
  assert.deepEqual({ ...latest.body }, { available: false, unreadable: true });
});
