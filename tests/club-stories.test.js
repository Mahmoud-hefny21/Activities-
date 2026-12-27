const test = require('node:test');
const assert = require('node:assert/strict');
const { activeStories } = require('../services/content/club-stories');

test('club stories show for 24 hours, newest club first, with only safe media', () => {
  const now = Date.parse('2026-12-02T12:00:00Z');
  const hoursAgo = h => new Date(now - h * 3600 * 1000).toISOString();
  const clubs = [
    {
      id: 1,
      name: 'Old',
      image: 'https://x.test/a.png',
      stories: [{ requestId: 1, title: 'Gone', publishedAt: hoursAgo(25), image: 'https://x.test/1.jpg' }]
    },
    {
      id: 2,
      name: 'Media',
      image: 'https://x.test/b.png',
      stories: [
        {
          requestId: 3,
          title: 'Second',
          publishedAt: hoursAgo(1),
          image: 'https://x.test/3.jpg',
          images: ['https://x.test/3b.mp4', 'javascript:alert(1)']
        },
        { requestId: 2, title: 'First', publishedAt: hoursAgo(5), image: 'https://x.test/2.jpg' }
      ]
    },
    {
      id: 3,
      name: 'Earlier',
      image: 'data:image/png;base64,AA',
      stories: [{ requestId: 4, publishedAt: hoursAgo(3), image: 'https://x.test/4.jpg' }]
    }
  ];
  const result = activeStories(clubs, now);
  assert.deepEqual(
    result.map(club => club.id),
    [2, 3]
  );
  assert.deepEqual(
    result[0].stories.map(story => story.id),
    [2, 3],
    'oldest story plays first'
  );
  assert.deepEqual(result[0].stories[1].media, ['https://x.test/3.jpg', 'https://x.test/3b.mp4']);
  assert.equal(result[1].image, '', 'unsafe club images are dropped');
});
