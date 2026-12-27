// The administrator edits or deletes a club's published event, post, booth or sponsor from the admin dashboard.
// An item is named by its club, its list and its place in that list; the client also sends the title it showed, so a
// list that changed in between never edits or deletes the wrong item.
const ROLE_NAMES = require('../staff/role-names.json');
const KINDS = { events: 'event', posts: 'feed', booths: 'booth', sponsors: 'sponsor' };
const TEXT = {
  title: 140,
  location: 140,
  sponsorName: 140,
  sponsorCompany: 140,
  boothName: 140,
  boothLocation: 140,
  description: 2000,
  sponsorDescription: 2000,
  boothDescription: 2000
};
const DATE = /^\d{4}-\d{2}-\d{2}$/,
  TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const plain = item => (item?.toObject ? item.toObject() : { ...item });
const shownTitle = item => item.title || item.sponsorCompany || item.boothName || '';

// Only fields the item already has can change, with the same limits the request forms use.
function editPatch(item, body) {
  const patch = {};
  for (const key of [...Object.keys(TEXT), 'date', 'time']) {
    if (body[key] === undefined || item[key] === undefined) continue;
    if (typeof body[key] !== 'string') throw Object.assign(new Error('One or more fields are invalid.'), { status: 400 });
    const value = body[key].trim();
    if (key === 'date' && value && (!DATE.test(value) || Number.isNaN(Date.parse(value))))
      throw Object.assign(new Error('Choose a valid date.'), { status: 400 });
    if (key === 'time' && value && !TIME.test(value)) throw Object.assign(new Error('Choose a valid time.'), { status: 400 });
    if (TEXT[key] && value.length > TEXT[key]) throw Object.assign(new Error('One or more fields are too long.'), { status: 400 });
    patch[key] = value;
  }
  if ('title' in patch && !patch.title && !item.sponsorCompany && !item.boothName)
    throw Object.assign(new Error('Enter a title.'), { status: 400 });
  return patch;
}

function registerAdminPublishedContent(
  app,
  { Club, ContentRequest, sameOrigin, ready, adminEmail, removePublishedItem, appendWorkflowEvent, contentNotice }
) {
  const base = '/api/admin/published-content/:clubId/:kind/:index';
  async function locate(req) {
    const clubId = Number(req.params.clubId),
      index = Number(req.params.index),
      kind = req.params.kind;
    if (!Number.isSafeInteger(clubId) || clubId < 1 || !KINDS[kind] || !Number.isSafeInteger(index) || index < 0)
      throw Object.assign(new Error('Item not found.'), { status: 404 });
    const club = await Club.findOne({ id: clubId });
    const item = club && (club[kind] || [])[index];
    const expected = req.body?.expectedTitle ?? req.query?.expectedTitle ?? '';
    if (!item || shownTitle(item) !== String(expected))
      throw Object.assign(new Error('This item changed or was removed. Reload the list and try again.'), { status: 409 });
    const record = item.requestId ? await ContentRequest.findOne({ id: Number(item.requestId) }) : null;
    return { club, kind, index, item: plain(item), record: record?.status === 'deleted' ? null : record };
  }
  const route = fn => async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!sameOrigin(req)) return res.status(403).json({ message: 'Reload the page and try again.' });
    try {
      if (!ready()) return res.status(503).json({ message: 'Content storage is temporarily unavailable.' });
      await fn(await locate(req), req, res);
    } catch (error) {
      if (!error.status) console.error('Admin published content change failed:', error.name);
      res
        .status(error.status || 503)
        .json({ message: error.status ? error.message : 'Could not confirm this change. Reload and check before retrying.' });
    }
  };
  const actor = () => ({ role: 'admin', email: adminEmail() });

  app.put(
    base,
    route(async ({ club, kind, index, item, record }, req, res) => {
      const patch = editPatch(item, req.body || {});
      if (!Object.keys(patch).length) return res.json({ item });
      club[kind] = (club[kind] || []).map((entry, at) => (at === index ? { ...plain(entry), ...patch } : entry));
      await club.save();
      if (record) {
        for (const [key, value] of Object.entries(patch)) record[key] = value;
        appendWorkflowEvent(record, 'admin', 'edited', record.status, record.status, '', actor());
        await record.save();
      }
      res.json({ item: { ...item, ...patch } });
    })
  );

  // Like the Dean's delete: a linked request is kept as 'deleted' with its history, so it never comes back.
  app.delete(
    base,
    route(async ({ club, kind, index, record }, req, res) => {
      club[kind] = (club[kind] || []).filter((entry, at) => at !== index);
      if (record) {
        removePublishedItem(club, record); // also removes other copies of the same request
        const previous = record.status;
        record.status = 'deleted';
        record.deletedAt = new Date();
        record.publishedAt = undefined;
        record.clubNotice = contentNotice(ROLE_NAMES.admin, 'delete', record.type);
        appendWorkflowEvent(record, 'admin', 'deleted', previous, 'deleted', '', actor());
      }
      await club.save();
      if (record) await record.save();
      res.status(204).end();
    })
  );
}

module.exports = { registerAdminPublishedContent, editPatch, KINDS };
