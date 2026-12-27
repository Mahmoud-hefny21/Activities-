const test = require('node:test');
const { serverSource, serverPart } = require('./helpers/server-source');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { validateFeedMedia, validateFeedMediaList, MAX_FEED_VIDEO_BYTES } = require('../services/content/feed-video');
const media = require('../public/assets/js/feed-media');
const image = 'https://res.cloudinary.com/demo/image/upload/photo.jpg';
const source = 'https://res.cloudinary.com/demo/video/upload/v1/miu-feed-media/miu-feed-media-test.mp4';
const publicId = 'miu-feed-media/miu-feed-media-test';
function fixture(overrides = {}) {
  const calls = [];
  return {
    calls,
    cloudName: 'demo',
    cloudinary: {
      api: {
        resource: async (id, options) => {
          calls.push({ id, options });
          return { resource_type: 'video', format: 'mp4', bytes: 1024, secure_url: source, ...overrides };
        }
      }
    }
  };
}
test('feed video uses verified Cloudinary media while images and empty drafts remain supported', async () => {
  const deps = fixture();
  assert.equal(await validateFeedMedia('feed', { image: source, videoPublicId: publicId }, '', deps), source);
  assert.deepEqual(deps.calls, [{ id: publicId, options: { resource_type: 'video', type: 'upload' } }]);
  assert.equal(await validateFeedMedia('feed', { image }, '', deps), image);
  assert.equal(await validateFeedMedia('feed', {}, '', deps), '');
  assert.equal(await validateFeedMedia('feed', { image: source }, source, deps), source, 'Saved drafts resubmit without another upload');
  assert.equal(deps.calls.length, 1);
});
test('videos cannot replace required event or club images or bypass upload validation', async () => {
  for (const type of ['event', 'club', 'sponsor', 'booth'])
    await assert.rejects(validateFeedMedia(type, { image: source }, '', fixture()), /feed posts only/);
  for (const body of [
    { image: 'data:video/mp4;base64,AAAA' },
    { image: source, videoPublicId: 'another-folder/video' },
    { image: source.replace('/demo/', '/other/'), videoPublicId: publicId },
    { image: source.replace('https:', 'http:'), videoPublicId: publicId }
  ])
    await assert.rejects(validateFeedMedia('feed', body, '', fixture()), /valid MP4 or WebM/);
  for (const asset of [
    { bytes: MAX_FEED_VIDEO_BYTES + 1 },
    { resource_type: 'image' },
    { format: 'mov' },
    { secure_url: source + '?different=1' }
  ]) {
    await assert.rejects(validateFeedMedia('feed', { image: source, videoPublicId: publicId }, '', fixture(asset)), /valid MP4 or WebM/);
  }
});
test('video cards contain only a lazy poster until clicked, and escape post titles', () => {
  const html = media.render(source, '<script>bad</script>', 'feed-timeline-image');
  assert.ok(html.includes('data-feed-video='));
  assert.ok(html.includes('loading="lazy"'));
  assert.ok(!html.includes('<video'));
  assert.ok(!html.includes('<script>'));
  assert.equal(media.poster(source), source.replace('/upload/', '/upload/so_0,f_jpg/').replace('.mp4', '.jpg'));
  assert.ok(media.render(image, 'Existing image').startsWith('<img'));
  assert.equal(media.isVideo('https://res.cloudinary.com.evil.test/demo/video/upload/a.mp4'), false);
});
test('the actual create and publish workflow preserves video URLs in the existing media field', async () => {
  const code = serverSource();
  const create = serverPart(
    'async function createContentRequest(',
    'async function lastContentId(',
    'async function createWithNextContentId('
  );
  const publish = code.slice(code.indexOf('function buildPublishedItem('), code.indexOf('// Shared type-aware notice'));
  const deps = fixture();
  let stored,
    notifications = 0;
  const context = {
    collaboration: require('../services/content/collaboration'),
    dbReady: true,
    validateFeedMedia,
    validateFeedMediaList,
    cloudinary: deps.cloudinary,
    cloudinaryCredentials: { cloud_name: 'demo' },
    contentTitle: (type, body) => body.title,
    cleanText: value => String(value || '').trim(),
    clubs: [{ id: 1, name: 'Club' }],
    extractContentFields: () => ({}),
    reviewProblem: require('../services/content/content-requirements').reviewProblem,
    missingRequiredPublicContentImage: (type, body) => !body.image,
    contentPublishAt: require('../services/content/content-schedule').contentPublishAt,
    contentSingularLabel: type => type,
    appendWorkflowEvent: () => {},
    notifyContentRequest: async () => {
      notifications++;
    },
    console,
    AuditLog: { find: () => ({ select: () => ({ session: () => ({ lean: async () => [] }) }) }) },
    ContentRequest: {
      findOne: () => ({ sort: () => ({ select: () => ({ session: () => ({ lean: async () => null }) }) }) }),
      create: async data => {
        stored = data;
        return { ...data, save: async () => {}, toObject: () => data };
      }
    }
  };
  vm.createContext(context);
  vm.runInContext(create + publish, context);
  const req = {
    body: { title: 'Video post', description: 'A club update', image: source, videoPublicId: publicId, images: [image], submit: true },
    clubAccount: { clubId: 1, role: 'president' }
  };
  const response = {
    status(value) {
      this.statusCode = value;
      return this;
    },
    json(value) {
      this.body = value;
    }
  };
  await context.createContentRequest(req, response, 'feed');
  assert.equal(response.statusCode, 201);
  assert.equal(stored.status, 'pending_supervisor');
  assert.equal(notifications, 1);
  const published = context.buildPublishedItem(stored, { name: 'Club', image });
  assert.equal(published.image, source);
  assert.equal(published.text, req.body.description);
  assert.equal(JSON.stringify(published.images), JSON.stringify([image]), 'extra photos reach the published post');
  assert.equal(stored.videoPublicId, undefined, 'No new database columns or schema changes are needed');
});

test('feed posts accept up to 9 extra verified photos/videos and keep already-saved ones', async () => {
  const { validateFeedMediaList } = require('../services/content/feed-video');
  const deps = fixture();
  assert.deepEqual(await validateFeedMediaList('feed', undefined, ['kept'], deps), ['kept']);
  assert.deepEqual(await validateFeedMediaList('feed', [image, { url: source, publicId }], [], deps), [image, source]);
  assert.equal(deps.calls.length, 1, 'the extra video is verified with Cloudinary');
  const old = 'https://example.test/old.jpg';
  assert.deepEqual(await validateFeedMediaList('feed', [old], [old], deps), [old], 'saved items are not re-checked');
  await assert.rejects(validateFeedMediaList('feed', ['https://example.test/x.jpg'], [], deps), /photos/);
  await assert.rejects(validateFeedMediaList('feed', ['data:image/png;base64,AAAA'], [], deps), /photos/);
  await assert.rejects(validateFeedMediaList('feed', Array(10).fill(image), [], deps), /up to 10/);
  await assert.rejects(validateFeedMediaList('event', [image], [], deps), /up to 10/);
});
test('scheduled content is published with the time it went live; unscheduled items keep their old fields', () => {
  const code = serverSource();
  const context = { collaboration: require('../services/content/collaboration') };
  vm.createContext(context);
  vm.runInContext(code.slice(code.indexOf('function buildPublishedItem('), code.indexOf('// Shared type-aware notice')), context);
  const club = { name: 'Club', image };
  const live = new Date('2030-01-05T08:00:00Z'),
    createdAt = new Date('2030-01-01T08:00:00Z');
  const scheduled = context.buildPublishedItem(
    { id: 7, type: 'feed', format: 'story', title: 'S', createdAt, publishAt: live, publishedAt: live },
    club
  );
  assert.equal(scheduled.publishedAt.toISOString(), live.toISOString());
  const plain = context.buildPublishedItem({ id: 8, type: 'feed', title: 'P', createdAt, publishedAt: live }, club);
  assert.equal(plain.publishedAt, undefined);
});
