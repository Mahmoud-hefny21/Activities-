const { createHash } = require('node:crypto');
const documents = require('../../database/document');
const { feedEntryKey, parseFeedEntryKey } = require('./feed-entry');

const schema = new documents.Schema(
  {
    accountKey: { type: String, required: true, maxlength: 24 },
    entryKey: { type: String, required: true, maxlength: 80 }
  },
  { timestamps: true }
);
schema.index({ accountKey: 1, createdAt: -1, _id: -1 });
const SavedContent = require('../../database').bindModel(documents.models.SavedContent || documents.model('SavedContent', schema));

function parseSavedEntry(value) {
  if (typeof value !== 'string') return null;
  const [kind, key, extra] = value.split(':');
  if (extra !== undefined || !['feed', 'event'].includes(kind) || !key) return null;
  const feed = parseFeedEntryKey(key);
  if (feed) return { kind: feed.collection === 'events' ? 'event' : 'feed', key, ...feed };
  const university = /^u([1-9]\d{0,15})$/.exec(key);
  if (university && Number.isSafeInteger(Number(university[1]))) return { kind, key, universityId: Number(university[1]) };
  if (kind !== 'event') return null;
  const legacy = /^([1-9]\d{0,15})-(0|[1-9]\d{0,5})$/.exec(key);
  return legacy && Number.isSafeInteger(Number(legacy[1]))
    ? { kind, key, clubId: Number(legacy[1]), collection: 'events', index: Number(legacy[2]) }
    : null;
}

function registerSavedContent(
  app,
  { Club, UniversityContent, ensureReady, requireLiveDatabase, getEmail, sameOrigin, model = SavedContent }
) {
  const safe = handler => async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      await ensureReady();
      if (requireLiveDatabase(res)) await handler(req, res);
    } catch (error) {
      console.error('Saved content failed:', error.code || error.name);
      res.status(503).json({ message: 'Saved items are temporarily unavailable. Try again.' });
    }
  };
  const accountKey = async (req, res) => {
    const email = String((await getEmail(req, res)) || '')
      .trim()
      .toLowerCase();
    return email
      ? createHash('sha256')
          .update('miu-saved:' + email)
          .digest('hex')
          .slice(0, 24)
      : '';
  };
  async function resolve(keys) {
    const entries = keys.map(value => [value, parseSavedEntry(value)]);
    const clubIds = [...new Set(entries.flatMap(([, item]) => (item?.clubId ? [item.clubId] : [])))];
    const universityIds = [...new Set(entries.flatMap(([, item]) => (item?.universityId ? [item.universityId] : [])))];
    const [clubs, university] = await Promise.all([
      clubIds.length
        ? Club.find({ id: { $in: clubIds }, archivedAt: null })
            .select('id name posts events')
            .lean()
        : [],
      universityIds.length
        ? UniversityContent.find({ id: { $in: universityIds }, publishAt: null })
            .select('id type title date publishedAt createdAt publisherType publisherKey')
            .lean()
        : []
    ]);
    const clubMap = new Map(clubs.map(club => [Number(club.id), club]));
    const universityMap = new Map(university.map(event => [Number(event.id), event]));
    return entries.map(([id, item]) => {
      if (!item) return { id, unavailable: true };
      if (item.universityId) {
        const content = universityMap.get(item.universityId);
        const isEvent = content?.type === 'event';
        if (!content || isEvent !== (item.kind === 'event')) return { id, kind: item.kind, unavailable: true };
        const organizer = require('./university-content').publisherFor(content).name;
        return isEvent
          ? { id, kind: 'event', title: content.title, date: content.date, organizer, href: '/pages/event.html?university=' + content.id }
          : {
              id,
              kind: 'feed',
              title: content.title || 'MIU announcement',
              date: content.publishedAt || content.createdAt,
              organizer,
              href: '/pages/miu-hub.html#post-' + content.id
            };
      }
      const club = clubMap.get(item.clubId);
      const items = club?.[item.collection] || [];
      const index = item.index ?? items.findIndex(entry => feedEntryKey(item.clubId, item.collection, entry) === item.key);
      const entry = items[index];
      if (!entry) return { id, kind: item.kind, unavailable: true };
      const key = feedEntryKey(item.clubId, item.collection, entry);
      const href =
        item.kind === 'event'
          ? '/pages/event.html?' + new URLSearchParams({ club: item.clubId, event: index })
          : '/pages/feed.html?' + new URLSearchParams({ entry: key });
      return {
        id,
        canonical: item.kind + ':' + key,
        kind: item.kind,
        title: entry.title || entry.text || 'Club post',
        organizer: club.name,
        date: item.kind === 'event' ? entry.date : entry.publishedAt || entry.createdAt,
        href
      };
    });
  }

  app.get(
    '/api/saved',
    safe(async (req, res) => {
      const owner = await accountKey(req, res);
      if (!owner) return res.json({ authenticated: false, keys: [] });
      const rows = await model.find({ accountKey: owner }).sort({ createdAt: -1, _id: -1 }).select('entryKey').lean();
      res.json({ authenticated: true, keys: rows.map(row => row.entryKey) });
    })
  );
  app.get(
    '/api/saved/items',
    safe(async (req, res) => {
      const keys = [
        ...new Set(
          String(req.query.entries || '')
            .split(',')
            .filter(Boolean)
        )
      ];
      if (keys.length > 30 || keys.some(key => !parseSavedEntry(key)))
        return res.status(400).json({ message: 'Choose valid saved items.' });
      res.json({ items: await resolve(keys) });
    })
  );
  app.put(
    '/api/saved',
    safe(async (req, res) => {
      if (!sameOrigin(req)) return res.status(403).json({ message: 'Reload the page and try again.' });
      const owner = await accountKey(req, res);
      if (!owner) return res.status(401).json({ message: 'Sign in again to update your saved items.' });
      const { id, saved } = req.body || {};
      if (!parseSavedEntry(id) || typeof saved !== 'boolean')
        return res.status(400).json({ message: 'Choose a valid item to save or remove.' });
      const item = saved ? (await resolve([id]))[0] : null;
      if (saved && item.unavailable) return res.status(404).json({ message: 'This item is no longer available.' });
      const entryKey = item?.canonical || id;
      const record = {
        _id: createHash('sha256')
          .update(JSON.stringify([owner, entryKey]))
          .digest('hex')
          .slice(0, 24),
        accountKey: owner,
        entryKey
      };
      if (saved) {
        try {
          await model.updateOne(record, { $setOnInsert: record }, { upsert: true, runValidators: true });
        } catch (error) {
          if (error.code !== 11000 || !(await model.exists(record))) throw error;
        }
      } else await model.deleteOne(record);
      res.json({ id: entryKey, saved });
    })
  );
}

module.exports = { SavedContent, registerSavedContent };
