const { sanitizePublicClub } = require('../clubs/public-club-media');
const { toPublicUniversityContent } = require('./university-content');
const { feedEntryKey } = require('./feed-entry');
const { cairoDay } = require('../platform/helpers');

const pageSizes = Object.freeze({ feed: 10, events: 8, sponsors: 8, booths: 10, updates: 10 });
function positive(value, fallback, maximum = 1000000000) {
  return /^\d+$/.test(String(value)) && Number.isSafeInteger(Number(value)) && Number(value) > 0
    ? Math.min(Number(value), maximum)
    : fallback;
}
function options(section, query = {}) {
  if (!Object.hasOwn(pageSizes, section)) return null;
  return {
    section,
    page: positive(query.page, 1),
    pageSize: positive(query.pageSize, pageSizes[section], 50),
    filter:
      (section === 'feed' && query.filter === 'my-clubs') ||
      (section === 'events' && query.filter === 'upcoming') ||
      ['all', 'events', 'announcements', 'activities'].includes(query.filter)
        ? query.filter
        : 'all',
    q: String(query.q || '')
      .trim()
      .slice(0, 200),
    clubId: positive(query.clubId, 0, Number.MAX_SAFE_INTEGER),
    post: positive(query.post, 0, Number.MAX_SAFE_INTEGER),
    today: cairoDay()
  };
}
function metadata(total, requested, pageSize) {
  const totalPages = Math.ceil(total / pageSize);
  return { page: Math.min(Math.max(1, requested), totalPages || 1), pageSize, totalItems: total, totalPages };
}
function serialize(row, section) {
  // SQL persists BSON Extended JSON, including {$date: ...} timestamps.
  // Decode with the same codec as the normal database model reads.
  let item = typeof row.item === 'string' ? require('bson').EJSON.parse(row.item) : row.item;
  if (row.university) {
    item = toPublicUniversityContent(item);
  } else {
    item = sanitizePublicClub({ [row.collection]: [item] })[row.collection][0];
    for (const field of ['image', 'sponsorLogo'])
      if (/^data:[\w.+/-]+;base64,/.test(item[field] || '')) {
        item[field] =
          `/api/public-club-media/${row.clubId}/${row.collection}/${row.index}/${field}?v=${new Date(row.updatedAt || 0).getTime()}`;
      }
  }
  const club = {
    id: Number(row.clubId),
    name: row.university ? item.organization.name : row.clubName,
    image: row.university ? item.organization.image : row.clubImage
  };
  return {
    club,
    item,
    index: Number(row.index),
    collection: row.collection,
    university: Boolean(row.university),
    ...(['feed', 'events'].includes(section) && !row.university ? { feedKey: feedEntryKey(row.clubId, row.collection, item) } : {})
  };
}

function registerPublicContentPagination(
  app,
  {
    readPage = require('../../database/public-content-query').readPublicContentPage,
    ensureReady,
    requireLiveDatabase,
    getMemberClubIds,
    errorReason = error => error?.name || 'Database operation failed'
  }
) {
  app.get('/api/public-content/:section', async (req, res) => {
    const o = options(req.params.section, req.query);
    if (!o) return res.status(404).json({ message: 'Unknown content section.' });
    try {
      await ensureReady();
      if (!requireLiveDatabase(res)) return;
      if (o.filter === 'my-clubs') {
        res.setHeader('Cache-Control', 'no-store');
        o.memberClubIds = await getMemberClubIds?.(req, res);
        if (!o.memberClubIds) return res.status(401).json({ message: 'Sign in to see updates from your clubs.' });
        if (o.clubId) o.memberClubIds = o.memberClubIds.filter(id => id === o.clubId);
      }
      const result = await readPage(o);
      // Same for every visitor: cache briefly at the edge, refresh in the background.
      if (o.filter !== 'my-clubs') res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=20, stale-while-revalidate=300');
      res.json(result);
    } catch (error) {
      console.error('Public content page failed:', errorReason(error));
      res.status(503).json({ message: 'Content is temporarily unavailable. Please try again.' });
    }
  });
}
module.exports = { pageSizes, options, metadata, serialize, registerPublicContentPagination };
