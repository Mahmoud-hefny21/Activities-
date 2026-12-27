const test = require('node:test');
const assert = require('node:assert/strict');
const {
  allowsCollaborators,
  acceptedIds,
  resolveCollaborators,
  decorateItems,
  collaborationsFor
} = require('../services/content/collaboration');
const { pageQuery } = require('../database/public-content-query');

const Club = {
  find: filter => ({
    select: () => ({
      lean: async () =>
        [
          { id: 2, name: 'ACM' },
          { id: 3, name: 'Enactus' }
        ].filter(club => filter.id.$in.includes(club.id))
    })
  })
};

test('collaborators are allowed on events and feed posts, not stories or other content', () => {
  assert.equal(allowsCollaborators('event'), true);
  assert.equal(allowsCollaborators('feed', 'post'), true);
  assert.equal(allowsCollaborators('feed', 'story'), false);
  assert.equal(allowsCollaborators('sponsor'), false);
});

test('the publisher cannot add itself, the same club twice, or an unknown club', async () => {
  assert.match((await resolveCollaborators(Club, [1], 1)).error, /Primary Organizer/);
  assert.match((await resolveCollaborators(Club, [2, 2], 1)).error, /only once/);
  assert.match((await resolveCollaborators(Club, [2, 99], 1)).error, /not available/);
  assert.match((await resolveCollaborators(Club, 'x', 1)).error, /Choose collaborators/);
  assert.deepEqual(await resolveCollaborators(Club, undefined, 1), {});
  assert.deepEqual((await resolveCollaborators(Club, [], 1)).value, []);
});

test('new invitations start pending and kept clubs keep their answer', async () => {
  const { value } = await resolveCollaborators(Club, [2, 3], 1, [{ clubId: 3, clubName: 'Old', status: 'accepted' }]);
  assert.deepEqual(
    value.map(item => [item.clubId, item.status, item.clubName]),
    [
      [2, 'pending', 'ACM'],
      [3, 'accepted', 'Enactus']
    ]
  );
});

test('only accepted clubs are public', () => {
  assert.deepEqual(
    acceptedIds({
      collaborators: [
        { clubId: 2, status: 'accepted' },
        { clubId: 3, status: 'declined' },
        { clubId: 4, status: 'pending' }
      ]
    }),
    [2]
  );
});

test('a shared item is listed once per collaborating club page and points at the owner record', () => {
  const clubs = [
    {
      id: 1,
      name: 'IEEE',
      image: 'i.png',
      events: [{ requestId: 10, title: 'Summit', collaboratorIds: [2], feedKey: '1.events.r10' }],
      posts: []
    },
    { id: 2, name: 'ACM', image: 'a.png', events: [], posts: [] },
    { id: 3, name: 'Enactus', image: 'e.png', events: [], posts: [] }
  ];
  const acm = collaborationsFor(clubs[1], clubs);
  assert.equal(acm.events.length, 1);
  assert.deepEqual(acm.events[0].owner, { clubId: 1, name: 'IEEE', image: 'i.png', index: 0 });
  assert.equal(acm.events[0].feedKey, '1.events.r10');
  assert.equal(collaborationsFor(clubs[2], clubs).events.length, 0);
  assert.equal(collaborationsFor(clubs[0], clubs).events.length, 0);
  const [decorated] = decorateItems(clubs[0].events, new Map(clubs.map(club => [club.id, club])));
  assert.deepEqual(decorated.collaborators, [{ id: 2, name: 'ACM', image: 'a.png' }]);
});

test('club and my-clubs filters also match items shared with the club, without a second row', () => {
  const sql = pageQuery({ section: 'feed', filter: 'all', clubId: 2, memberClubIds: [2, 3], q: '' });
  assert.match(sql, /c\.id=@clubId OR EXISTS \(SELECT 1 FROM OPENJSON\(a\.\[value\], '\$\.collaboratorIds'\)/);
  assert.match(sql, /OPENJSON\(@memberClubIds\)\) OR EXISTS/);
  // Still one source row per stored item: no UNION of a collaborator copy.
  assert.equal((sql.match(/CROSS APPLY OPENJSON\(c\._payload/g) || []).length, 2);
});
