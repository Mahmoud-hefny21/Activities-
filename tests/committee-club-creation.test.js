// The Dean and the PR Department add clubs through the administrator's own code (createClub in server.js).
const test = require('node:test');
const { serverSource, serverPart } = require('./helpers/server-source');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const source = serverSource();

test("only the Dean and PR pass the committee route, and it runs the administrator's handler", () => {
  const routes = new Map(),
    requireClubAuth = () => {};
  let sameOrigin = true;
  const context = {
    app: { post: (path, ...handlers) => routes.set(path, handlers) },
    requireClubAuth,
    isSameOriginRequest: () => sameOrigin
  };
  vm.runInNewContext(serverPart("app.post('/api/admin/clubs'", "app.post('/api/committee/clubs'", 'async function createClub('), context);
  const [auth, allow, create] = routes.get('/api/committee/clubs');
  assert.equal(auth, requireClubAuth);
  assert.equal(create, routes.get('/api/admin/clubs').at(-1));
  const status = role => {
    let code = 200;
    allow(
      { clubAccount: { role } },
      {
        status(value) {
          code = value;
          return this;
        },
        json() {}
      },
      () => {
        code = 'next';
      }
    );
    return code;
  };
  for (const role of ['dean', 'pr']) assert.equal(status(role), 'next', role);
  for (const role of ['english', 'security', 'sso', 'supervisor', 'president', 'vice_president', 'head', 'miu_events', undefined])
    assert.equal(status(role), 403, String(role));
  sameOrigin = false;
  assert.equal(status('dean'), 403);
});

test('what the "Add a club" forms send is a complete club for the database, and an edit keeps the saved requirements', async () => {
  const { Club } = require('../database/app-models');
  const context = {
    cloudinaryFolders: { club: 'clubs' },
    normalizeApplicationFields: () => [],
    cleanText: (value, max) =>
      String(value ?? '')
        .trim()
        .slice(0, max),
    readCloudinaryAsset: async (url, publicId) => ({ url, publicId })
  };
  vm.createContext(context);
  vm.runInContext(serverPart('const DEFAULT_REQUIREMENTS =', 'async function makeClub('), context);
  // Exactly the fields of client/components/staff/add-club.jsx.
  const form = {
    name: 'Robotics',
    category: 'Technology',
    tagline: 'We build robots',
    description: 'Robots.',
    status: 'closed',
    clubLoginEmail: '',
    supervisorEmail: '',
    imageUrl: 'https://res.cloudinary.com/x/logo.png',
    imagePublicId: 'clubs/logo',
    imageFit: 'contain'
  };
  const club = JSON.parse(JSON.stringify(await context.makeClub(form, null, 30)));
  assert.equal(new Club(club).validateSync(), undefined);
  assert.equal(club.committee, 'Technology');
  assert.equal(
    (await context.makeClub({ ...form, imageUrl: undefined, imagePublicId: undefined }, { ...club, requirements: 'Bring a laptop.' }, 30))
      .requirements,
    'Bring a laptop.'
  );
});
