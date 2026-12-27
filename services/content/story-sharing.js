// Stories without a new approval:
// - A club shares one of its already-published posts, events, booths or sponsors to its story.
// - MIU Events posts MIU Hub stories (photos/videos it uploads, or a share of an MIU Hub post).
// Club stories live in club.stories; MIU stories in the SiteSetting record 'miu-stories'.
// Both are shown for 24 hours by services/content/club-stories.js. Payload-only fields: no SQL change.
const { feedEntryKey, parseFeedEntryKey } = require('./feed-entry');
const { storyLayout } = require('./story-layout');

const KEEP_DAYS = 7; // older items are dropped on the next write so the lists stay small
const COLLECTIONS = { posts: 'Post', events: 'Event', booths: 'Booth', sponsors: 'Sponsor' };
const safeLink = value => (typeof value === 'string' && /^(?:https:\/\/|\/assets\/)[^\s<>"']{1,2035}$/i.test(value) ? value : '');
const newId = () => Date.now() * 100 + Math.floor(Math.random() * 100);
const recent = list =>
  (Array.isArray(list) ? list : []).filter(item => Date.parse(item?.publishedAt || 0) > Date.now() - KEEP_DAYS * 86400000);
const { fail } = require('../platform/helpers');

function shareOfClubItem(club, collection, item) {
  const image = safeLink(collection === 'sponsors' ? item.sponsorLogo || item.image : item.image) || safeLink(club.image);
  const link =
    collection === 'booths'
      ? '/pages/booths.html'
      : collection === 'sponsors'
        ? '/pages/sponsors.html'
        : `/pages/feed.html?entry=${encodeURIComponent(feedEntryKey(club.id, collection, item))}`;
  return {
    kind: COLLECTIONS[collection],
    title: String(item.title || item.sponsorName || item.boothName || COLLECTIONS[collection]).slice(0, 140),
    image,
    link,
    date: String(item.date || '').slice(0, 40),
    location: String(item.location || item.boothLocation || '').slice(0, 140)
  };
}

function shareOfUniversityPost(post) {
  return {
    kind: post.type === 'event' ? 'MIU event' : 'Announcement',
    title: String(post.title || '').slice(0, 140),
    image: safeLink(post.image),
    link: `/pages/miu-hub.html#post-${post.id}`,
    date: String(post.date || '').slice(0, 40),
    location: String(post.location || '').slice(0, 140)
  };
}

function findClubEntry(club, entry) {
  const reference = typeof entry === 'string' && parseFeedEntryKey(entry);
  if (!club || !reference || reference.clubId !== Number(club.id)) return null;
  const item = (club[reference.collection] || []).find(record => feedEntryKey(club.id, reference.collection, record) === entry);
  return item ? shareOfClubItem(club, reference.collection, item) : null;
}

function registerStorySharing(
  app,
  {
    Club,
    SiteSetting,
    UniversityContent,
    requireClubAuth,
    getShareAccount = async req => req.clubAccount,
    sameOrigin,
    validateMedia,
    clubDatabaseReady = () => true
  }
) {
  const send = (res, error) => {
    if (!error.status) console.error('Story sharing failed:', error?.name || 'Error');
    res
      .status(error.status || 503)
      .json({ message: error.status ? error.message : 'Stories are temporarily unavailable. Please try again.' });
  };
  const guard = (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'GET' && !sameOrigin(req)) {
      res.status(403).json({ message: 'Reload and try again.' });
      return false;
    }
    if (!clubDatabaseReady()) {
      res.status(503).json({ message: 'Stories are temporarily unavailable.' });
      return false;
    }
    return true;
  };
  const clubStoryView = story => ({
    id: story.id || story.requestId,
    title: story.title || '',
    publishedAt: story.publishedAt,
    share: story.share || null,
    mediaCount: [story.image, ...(story.images || [])].filter(Boolean).length,
    removable: Boolean(story.share)
  });

  // ---- Clubs: share already-published content (no approval), list and remove shared stories.
  // Stories share the club's published content: the president, vice president and Head of Media do it.
  const contentManager = account =>
    ['president', 'vice_president'].includes(account?.role) ||
    (account?.role === 'head' && /\bmedia\b/i.test(String(account.committee || ''))) ||
    require('../clubs/head-permissions').headCan(account, 'media');
  const clubOfficer = req => contentManager(req.clubAccount) && Number(req.clubAccount?.clubId) > 0;
  const miuWriter = req => req.clubAccount?.role === 'miu_events';
  app.get('/api/story-share-target', async (req, res) => {
    if (!guard(req, res)) return;
    try {
      req.clubAccount = await getShareAccount(req, res);
      const id = Number(req.query.universityId);
      if (Number.isSafeInteger(id) && id > 0 && miuWriter(req)) {
        const post = await UniversityContent.findOne({ id, publishAt: null }).lean();
        if (post) return res.json({ item: shareOfUniversityPost(post), author: 'MIU' });
      } else if (clubOfficer(req)) {
        const reference = typeof req.query.entry === 'string' && parseFeedEntryKey(req.query.entry);
        if (reference?.clubId === Number(req.clubAccount.clubId)) {
          const club = await Club.findOne({ id: reference.clubId, archivedAt: null }).select('id name image posts events').lean();
          const item = findClubEntry(club, req.query.entry);
          if (item) return res.json({ item, author: club.name });
        }
      }
      res.status(404).json({ message: 'This post is unavailable for story sharing.' });
    } catch (error) {
      send(res, error);
    }
  });
  app.get('/api/club/stories', requireClubAuth, async (req, res) => {
    if (!guard(req, res)) return;
    if (!clubOfficer(req)) return res.status(403).json({ message: 'Only club presidents and committee heads can share stories.' });
    try {
      const club = await Club.findOne({ id: req.clubAccount.clubId }).select('id name image posts events booths sponsors stories').lean();
      if (!club) throw fail(404, 'Club not found.');
      const shareable = Object.keys(COLLECTIONS)
        .flatMap(collection =>
          (club[collection] || []).map((item, index) => ({ collection, index, ...shareOfClubItem(club, collection, item) }))
        )
        .filter(item => item.title)
        .slice(-60)
        .reverse();
      const since = Date.now() - 24 * 3600000;
      res.json({
        author: club.name,
        shareable,
        stories: (club.stories || []).filter(story => Date.parse(story.publishedAt) > since).map(clubStoryView)
      });
    } catch (error) {
      send(res, error);
    }
  });
  app.post('/api/club/stories/share', requireClubAuth, async (req, res) => {
    if (!guard(req, res)) return;
    if (!clubOfficer(req)) return res.status(403).json({ message: 'Only club presidents and committee heads can share stories.' });
    try {
      const { collection, entry } = req.body || {};
      const index = Number(req.body?.index);
      if (entry === undefined && (!Object.hasOwn(COLLECTIONS, collection) || !Number.isSafeInteger(index) || index < 0))
        throw fail(400, 'Choose something to share.');
      const club = await Club.findOne({ id: req.clubAccount.clubId });
      const item = entry === undefined ? club?.[collection]?.[index] : null;
      const share = item ? shareOfClubItem(club, collection, item) : findClubEntry(club, entry);
      if (!share || club.archivedAt) throw fail(404, 'That item is no longer published.');
      const caption = typeof req.body.caption === 'string' ? req.body.caption.trim().slice(0, 140) : '';
      const story = { id: newId(), title: caption, publishedAt: new Date(), share, sharedBy: req.clubAccount.email || '' };
      const layout = storyLayout(req.body?.layout);
      if (layout) story.share.layout = layout;
      club.stories = [...recent(club.stories), story];
      await club.save();
      res.status(201).json({ message: 'Shared to your story.', story: clubStoryView(story) });
    } catch (error) {
      send(res, error);
    }
  });
  app.delete('/api/club/stories/:id', requireClubAuth, async (req, res) => {
    if (!guard(req, res)) return;
    if (!clubOfficer(req)) return res.status(403).json({ message: 'Only club presidents and committee heads can remove stories.' });
    try {
      const id = Number(req.params.id);
      const club = await Club.findOne({ id: req.clubAccount.clubId });
      const before = club?.stories?.length || 0;
      // Approved photo/video stories are removed through the request itself; shared ones here.
      if (club) club.stories = (club.stories || []).filter(story => !(story.share && Number(story.id) === id));
      if (!club || club.stories.length === before) throw fail(404, 'Story not found.');
      await club.save();
      res.json({ deleted: true, message: 'Story removed.' });
    } catch (error) {
      send(res, error);
    }
  });

  // ---- MIU Hub stories (MIU Events): photos/videos or a share of an MIU Hub post. No approval: MIU Events publishes MIU content directly.
  const miuRecord = async () => SiteSetting.findOne({ key: 'miu-stories' });
  const miuView = story => ({
    id: story.id,
    title: story.title || '',
    publishedAt: story.publishedAt,
    share: story.share || null,
    mediaCount: (story.media || []).length
  });
  app.get('/api/miu-events/stories', async (req, res) => {
    if (!guard(req, res)) return;
    try {
      const [record, posts] = await Promise.all([
        miuRecord(),
        UniversityContent.find({ publishAt: null }).sort({ createdAt: -1, id: -1 }).limit(60).lean()
      ]);
      const since = Date.now() - 24 * 3600000;
      res.json({
        author: 'MIU',
        canPost: miuWriter(req),
        stories: recent(record?.stories)
          .filter(story => Date.parse(story.publishedAt) > since)
          .map(miuView),
        shareable: posts.map(post => ({
          id: post.id,
          title: post.title,
          kind: post.type === 'event' ? 'MIU event' : 'Announcement',
          image: safeLink(post.image),
          date: post.date || '',
          location: post.location || ''
        }))
      });
    } catch (error) {
      send(res, error);
    }
  });
  app.post('/api/miu-events/stories', async (req, res) => {
    if (!guard(req, res)) return;
    if (!miuWriter(req)) return res.status(403).json({ message: 'Only University Events accounts can post MIU stories.' });
    try {
      const caption = typeof req.body?.caption === 'string' ? req.body.caption.trim().slice(0, 140) : '';
      const story = { id: newId(), title: caption, publishedAt: new Date(), postedBy: req.clubAccount.email || '' };
      if (req.body?.shareId !== undefined) {
        const post = await UniversityContent.findOne({ id: Number(req.body.shareId), publishAt: null }).lean();
        if (!post) throw fail(404, 'That MIU post is no longer published.');
        story.share = shareOfUniversityPost(post);
        const layout = storyLayout(req.body.layout);
        if (layout) story.share.layout = layout;
      } else {
        const list = Array.isArray(req.body?.media) ? req.body.media : [];
        if (!list.length || list.length > 10) throw fail(400, 'Add 1 to 10 photos or videos.');
        story.media = [];
        for (const entry of list) story.media.push(...(await validateMedia([entry])));
      }
      const record = await miuRecord();
      if (record) {
        record.stories = [...recent(record.stories), story];
        await record.save();
      } else await SiteSetting.create({ key: 'miu-stories', title: 'MIU Hub', subtitle: 'Stories', stories: [story] });
      res.status(201).json({ message: 'Posted to the MIU story.', story: miuView(story) });
    } catch (error) {
      send(res, error);
    }
  });
  app.delete('/api/miu-events/stories/:id', async (req, res) => {
    if (!guard(req, res)) return;
    if (!miuWriter(req)) return res.status(403).json({ message: 'Only University Events accounts can remove MIU stories.' });
    try {
      const record = await miuRecord();
      const before = record?.stories?.length || 0;
      if (record) record.stories = (record.stories || []).filter(story => Number(story.id) !== Number(req.params.id));
      if (!record || record.stories.length === before) throw fail(404, 'Story not found.');
      await record.save();
      res.json({ deleted: true, message: 'Story removed.' });
    } catch (error) {
      send(res, error);
    }
  });
}

module.exports = { registerStorySharing, shareOfClubItem };
