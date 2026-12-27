// Club stories: photos/videos a club publishes through the normal approval steps (a feed request
// marked format 'story'). They live in club.stories and are shown on the Feed for 24 hours.
const STORY_HOURS = 24;
const { storyLayout } = require('./story-layout');
const { refusedMessage } = require('../security/message-filter');
const CACHE_MS = 30 * 1000;
const safeMedia = value => typeof value === 'string' && /^(?:https:\/\/|\/assets\/)[^\s<>"']{1,2035}$/i.test(value);

function activeStories(clubs, now = Date.now()) {
  const since = now - STORY_HOURS * 3600 * 1000;
  return clubs
    .map(club => {
      const stories = (Array.isArray(club.stories) ? club.stories : [])
        .map(item => {
          const publishedAt = new Date(item?.publishedAt || item?.createdAt || 0).getTime();
          const media = (Array.isArray(item?.media) ? item.media : [item?.image, ...(Array.isArray(item?.images) ? item.images : [])])
            .filter(safeMedia)
            .slice(0, 10);
          // A shared post/event/booth/sponsor shows as a framed card (see services/content/story-sharing.js).
          const share =
            item?.share && typeof item.share === 'object'
              ? {
                  kind: String(item.share.kind || '').slice(0, 30),
                  title: String(item.share.title || '').slice(0, 140),
                  image: safeMedia(item.share.image) ? item.share.image : '',
                  date: String(item.share.date || '').slice(0, 40),
                  location: String(item.share.location || '').slice(0, 140),
                  link: /^\/pages\/[\w-]+\.html(?:[?#][^\s<>"']{0,300})?$/.test(item.share.link || '') ? item.share.link : ''
                }
              : null;
          if (share) {
            const layout = storyLayout(item.share.layout);
            if (layout) share.layout = layout;
          }
          return {
            id: Number(item?.id || item?.requestId) || 0,
            title: String(item?.title || '').slice(0, 140),
            publishedAt,
            media: share ? [] : media,
            ...(share ? { share } : {})
          };
        })
        .filter(story => (story.media.length || story.share) && story.publishedAt >= since && story.publishedAt <= now + 60000)
        .sort((a, b) => a.publishedAt - b.publishedAt)
        .map(story => ({ ...story, publishedAt: new Date(story.publishedAt).toISOString() }));
      return {
        id: Number(club.id),
        name: String(club.name || ''),
        image: safeMedia(club.image) ? club.image : '',
        stories,
        pinned: club.pinned === true
      };
    })
    .filter(club => club.stories.length)
    .sort(
      (a, b) => Number(b.pinned) - Number(a.pinned) || Date.parse(b.stories.at(-1).publishedAt) - Date.parse(a.stories.at(-1).publishedAt)
    )
    .map(({ pinned, ...club }) => club);
}

const MIU_LOGO = 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119897/miu-activities/static/brand/miu-logo.webp';
function registerClubStories(
  app,
  { Club, SiteSetting, ensureReady, requireLiveDatabase, getStudentAccount = async () => null, sameOrigin = () => true, model }
) {
  let cached = null;
  const loadActive = async () => {
    if (!cached || Date.now() - cached.at > CACHE_MS) {
      const [clubs, miu] = await Promise.all([
        Club.find({ archivedAt: null }).select('id name image stories').lean(),
        SiteSetting ? SiteSetting.findOne({ key: 'miu-stories' }).lean() : null
      ]);
      // MIU Hub stories (MIU Events) appear first, as "MIU".
      const miuGroup = miu?.stories?.length ? [{ id: 0, name: 'MIU', image: MIU_LOGO, stories: miu.stories, pinned: true }] : [];
      cached = { at: Date.now(), clubs: [...miuGroup, ...clubs.filter(club => Array.isArray(club.stories) && club.stories.length)] };
    }
    return activeStories(cached.clubs);
  };
  app.get('/api/club-stories', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      await ensureReady();
      if (!requireLiveDatabase(res)) return;
      res.json({ clubs: await loadActive() });
    } catch (error) {
      console.error('Club stories failed:', error?.name || 'Error');
      res.status(503).json({ message: 'Stories are temporarily unavailable.' });
    }
  });

  // Likes and comments on a story, stored with the Feed's likes/comments under the key s:<club>:<story>
  // (no new table). Signed-in students only; the story must still be live.
  if (!model) return;
  const { createHash } = require('node:crypto');
  const idFor = (...parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 24);
  const accountKey = account => (/^[0-9a-f]{24}$/.test(String(account?._id)) ? String(account._id) : '');
  const route = '/api/club-stories/:club/:story';
  async function liveStory(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    await ensureReady();
    if (!requireLiveDatabase(res)) return null;
    const clubId = Number(req.params.club),
      storyId = Number(req.params.story);
    const club = (await loadActive()).find(item => item.id === clubId);
    if (!Number.isSafeInteger(clubId) || !Number.isSafeInteger(storyId) || !club?.stories.some(story => story.id === storyId)) {
      res.status(404).json({ message: 'This story has ended.' });
      return null;
    }
    return `s:${clubId}:${storyId}`;
  }
  const failed = (res, error) => {
    console.error('Story interaction failed:', error?.name || 'Error', String(error?.message || '').slice(0, 200));
    if (!res.headersSent) res.status(503).json({ message: 'Please try again.' });
  };
  async function summary(key, account) {
    const [groups, mine] = await Promise.all([
      model.aggregate([
        { $match: { entryKey: { $in: [key] } } },
        { $group: { _id: { entryKey: '$entryKey', kind: '$kind' }, count: { $sum: 1 } } }
      ]),
      account ? model.find({ entryKey: key, accountKey: account, kind: 'like' }).select('entryKey').lean() : []
    ]);
    const count = kind => groups.find(row => row?._id?.kind === kind)?.count || 0;
    return { likes: count('like'), comments: count('comment'), liked: mine.length > 0 };
  }
  app.get(`${route}/summary`, async (req, res) => {
    try {
      const key = await liveStory(req, res);
      if (key) res.json(await summary(key, accountKey(await getStudentAccount(req, res))));
    } catch (error) {
      failed(res, error);
    }
  });
  app.put(`${route}/like`, async (req, res) => {
    try {
      if (!sameOrigin(req)) return res.status(403).json({ message: 'Reload and try again.' });
      const key = await liveStory(req, res);
      if (!key) return;
      const account = accountKey(await getStudentAccount(req, res));
      if (!account) return res.status(401).json({ message: 'Sign in with your MIU account to like stories.' });
      if (typeof req.body?.liked !== 'boolean') return res.status(400).json({ message: 'Choose whether to like this story.' });
      const record = { _id: idFor(key, account, 'like'), entryKey: key, accountKey: account, kind: 'like' };
      if (req.body.liked) await model.updateOne({ _id: record._id }, { $setOnInsert: record }, { upsert: true });
      else await model.deleteOne(record);
      res.json(await summary(key, account));
    } catch (error) {
      failed(res, error);
    }
  });
  app.get(`${route}/comments`, async (req, res) => {
    try {
      const key = await liveStory(req, res);
      if (!key) return;
      const account = accountKey(await getStudentAccount(req, res));
      if (!account) return res.status(401).json({ message: 'Sign in with your MIU account to read comments.' });
      const rows = await model.find({ entryKey: key, kind: 'comment' }).sort({ createdAt: -1, _id: -1 }).limit(50).lean();
      res.json({
        comments: rows.map(row => ({
          id: String(row._id),
          name: row.displayName || 'MIU student',
          body: row.body,
          createdAt: row.createdAt,
          own: row.accountKey === account
        }))
      });
    } catch (error) {
      failed(res, error);
    }
  });
  app.post(`${route}/comments`, async (req, res) => {
    try {
      if (!sameOrigin(req)) return res.status(403).json({ message: 'Reload and try again.' });
      const key = await liveStory(req, res);
      if (!key) return;
      const student = await getStudentAccount(req, res),
        account = accountKey(student);
      if (!account) return res.status(401).json({ message: 'Sign in with your MIU account to comment.' });
      const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
      const requestId = req.body?.requestId;
      if (!body || body.length > 500 || typeof requestId !== 'string' || !/^[0-9a-f-]{36}$/.test(requestId))
        return res.status(400).json({ message: 'Write a comment of 1–500 characters.' });
      const recent = await model
        .find({ accountKey: account, kind: 'comment', createdAt: { $gte: new Date(Date.now() - 600000) } })
        .select('body')
        .lean();
      const refused = refusedMessage(
        body,
        recent.map(row => row.body)
      );
      if (refused) return res.status(400).json({ message: refused });
      const displayName =
        String(student.name || '')
          .trim()
          .split(/\s+/)[0]
          .replace(/@.*/, '')
          .slice(0, 80) || 'MIU student';
      const record = {
        _id: idFor(key, account, 'comment', requestId),
        entryKey: key,
        accountKey: account,
        kind: 'comment',
        body,
        displayName
      };
      await model.updateOne({ _id: record._id }, { $setOnInsert: record }, { upsert: true });
      res.json({ ...(await summary(key, account)), comment: { id: record._id } });
    } catch (error) {
      failed(res, error);
    }
  });
}

module.exports = { registerClubStories, activeStories, STORY_HOURS };
