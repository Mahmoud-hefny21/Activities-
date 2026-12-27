// Multi-club collaboration for Club Events and Feed Posts.
// One ContentRequest and one published item (in the Primary Organizer's club) are ever stored. Collaborators are
// listed on the request as { clubId, clubName, status: pending|accepted|declined } (JSON payload, no SQL column);
// only accepted ones are copied to the published item as `collaboratorIds`. Public reads add the other clubs' logos and
// names, and show the item on each accepted club's View Club page without creating a second record.
const MAX_COLLABORATORS = 10;
const STATUSES = ['pending', 'accepted', 'declined'];

// Events and feed posts only; 24-hour stories stay single-club.
const allowsCollaborators = (type, format) => (type === 'event' || type === 'feed') && format !== 'story';
const collaboratorsOf = record => (Array.isArray(record?.collaborators) ? record.collaborators : []);
const acceptedIds = record =>
  collaboratorsOf(record)
    .filter(item => item.status === 'accepted')
    .map(item => Number(item.clubId));

// raw: array of club ids from the form. Returns { value: [...] } or { error }. Statuses of clubs that stay selected are kept.
async function resolveCollaborators(Club, raw, ownClubId, previous = []) {
  if (raw === undefined) return {};
  if (!Array.isArray(raw)) return { error: 'Choose collaborators from the list.' };
  const ids = [];
  for (const entry of raw) {
    const id = Number(entry);
    if (!Number.isSafeInteger(id) || id < 1) return { error: 'Choose collaborators from the list.' };
    if (id === Number(ownClubId)) return { error: 'Your own club is already the Primary Organizer.' };
    if (ids.includes(id)) return { error: 'Each club can be added only once.' };
    ids.push(id);
  }
  if (ids.length > MAX_COLLABORATORS) return { error: `Add at most ${MAX_COLLABORATORS} collaborating clubs.` };
  const found = ids.length
    ? await Club.find({ id: { $in: ids }, archivedAt: null })
        .select('id name')
        .lean()
    : [];
  if (found.length !== ids.length) return { error: 'One of the selected clubs is not available.' };
  const now = new Date();
  return {
    value: ids.map(id => {
      const kept = collaboratorsOf({ collaborators: previous }).find(item => Number(item.clubId) === id);
      return kept
        ? { ...kept, clubName: found.find(club => club.id === id).name }
        : { clubId: id, clubName: found.find(club => club.id === id).name, status: 'pending', invitedAt: now };
    })
  };
}

// Adds { id, name, image } of each accepted collaborating club to every item that has collaboratorIds.
function decorateItems(items, clubsById) {
  return (items || []).map(item => {
    const ids = Array.isArray(item?.collaboratorIds) ? item.collaboratorIds : [];
    if (!ids.length) return item;
    const collaborators = ids
      .map(id => clubsById.get(Number(id)))
      .filter(Boolean)
      .map(({ id, name, image }) => ({ id, name, image }));
    return collaborators.length ? { ...item, collaborators } : item;
  });
}

// Items other clubs published together with this club, listed under it: same data, pointing at the owner.
function collaborationsFor(club, allClubs) {
  const result = { events: [], posts: [] };
  for (const owner of allClubs) {
    if (owner.id === club.id) continue;
    for (const collection of ['events', 'posts']) {
      (owner[collection] || []).forEach((item, index) => {
        if ((item?.collaboratorIds || []).some(id => Number(id) === Number(club.id))) {
          result[collection].push({ ...item, owner: { clubId: owner.id, name: owner.name, image: owner.image, index } });
        }
      });
    }
  }
  return result;
}

// Whether the student is a member (roster or accepted application) of one of the event's accepted collaborating clubs.
async function memberOfCollaborators({ Club, Application }, item, email, session) {
  const ids = (Array.isArray(item?.collaboratorIds) ? item.collaboratorIds : []).map(Number).filter(Number.isSafeInteger);
  if (!ids.length || !email) return false;
  const within = query => (session ? query.session(session) : query);
  const clubs = await within(Club.find({ id: { $in: ids }, archivedAt: null }).select('id memberRoster')).lean();
  if (
    clubs.some(club =>
      (club.memberRoster || []).some(
        member =>
          String(member.email || '')
            .trim()
            .toLowerCase() === email
      )
    )
  )
    return true;
  return Boolean(
    Application && (await within(Application.exists({ clubId: { $in: clubs.map(club => club.id) }, email, status: 'accepted' })))
  );
}

// Whether this club accepted to run this event with the club that owns it.
const takesPart = (item, clubId) => (Array.isArray(item?.collaboratorIds) ? item.collaboratorIds : []).map(Number).includes(Number(clubId));

// Events that other clubs run together with one of these clubs: Map of owner club id -> Set of event request ids.
// The event and its attendance stay one record in the owner's club; a club that accepted works on that same record.
async function sharedEvents(Club, clubIds) {
  const mine = clubIds.map(Number),
    shared = new Map();
  const owners = await Club.find({ archivedAt: null, 'events.collaboratorIds': { $exists: true } })
    .select('id events.requestId events.collaboratorIds')
    .lean();
  for (const owner of owners) {
    if (mine.includes(Number(owner.id))) continue;
    const ids = (owner.events || [])
      .filter(event => Number(event.requestId) > 0 && mine.some(id => takesPart(event, id)))
      .map(event => Number(event.requestId));
    if (ids.length) shared.set(Number(owner.id), new Set(ids));
  }
  return shared;
}
// Of an owner in that map only the shared events may be shown, never its other events or its booths.
const mayShow = (shared, clubId, itemType, requestId) =>
  !shared.has(Number(clubId)) || (itemType !== 'booth' && shared.get(Number(clubId)).has(Number(requestId)));

function registerCollaboration(app, { requireClubAuth, contentTypesFor, Club, ContentRequest, clubFieldFor }) {
  const safe = handler => async (req, res) => {
    try {
      await handler(req, res);
    } catch (error) {
      console.error('Collaboration failed:', error.name);
      res.status(error.status || 503).json({ message: error.status ? error.message : 'Collaboration is temporarily unavailable.' });
    }
  };
  const deny = (res, message) => res.status(403).json({ message });
  // Invitations are for events and posts: each needs the right to manage that kind of content.
  const typesOf = req => contentTypesFor(req.clubAccount).filter(type => ['event', 'feed'].includes(type));
  const manager = (req, res) =>
    typesOf(req).length > 0 || (deny(res, 'Only the club president, vice president and Head of Media can manage collaborations.'), false);

  // Clubs the publisher can invite (search by name; own club and archived clubs are left out).
  app.get(
    '/api/club/collaboration/clubs',
    requireClubAuth,
    safe(async (req, res) => {
      if (!manager(req, res)) return;
      const q = String(req.query.q || '')
        .trim()
        .toLowerCase()
        .slice(0, 80);
      const rows = await Club.find({ archivedAt: null, id: { $ne: req.clubAccount.clubId } })
        .select('id name image sortOrder')
        .sort({ sortOrder: 1, id: 1 })
        .lean();
      const clubs = rows
        .filter(club => !q || String(club.name).toLowerCase().includes(q))
        .map(club => ({ id: club.id, name: club.name, image: /^data:/.test(club.image || '') ? '' : club.image || '' }));
      res.json(clubs.slice(0, 50));
    })
  );

  // Invitations sent to this club. Drafts are not shown: an invitation exists once the request is submitted.
  app.get(
    '/api/club/collaboration/invitations',
    requireClubAuth,
    safe(async (req, res) => {
      if (!manager(req, res)) return;
      const clubId = Number(req.clubAccount.clubId);
      const rows = await ContentRequest.find({
        type: { $in: typesOf(req) },
        'collaborators.clubId': clubId,
        status: { $nin: ['draft', 'deleted', 'rejected'] }
      })
        .select('id clubId clubName type title date time publishAt status collaborators format')
        .sort({ id: -1 })
        .limit(100)
        .lean();
      const ownerIds = [...new Set(rows.map(row => row.clubId))];
      const owners = ownerIds.length
        ? await Club.find({ id: { $in: ownerIds } })
            .select('id name image')
            .lean()
        : [];
      res.json(
        rows
          .filter(row => allowsCollaborators(row.type, row.format))
          .map(row => {
            const mine = collaboratorsOf(row).find(item => Number(item.clubId) === clubId);
            const owner = owners.find(club => club.id === row.clubId);
            return {
              requestId: row.id,
              type: row.type,
              title: row.title,
              date: row.date,
              time: row.time,
              publishAt: row.publishAt || null,
              status: row.status,
              owner: { id: row.clubId, name: row.clubName, image: /^data:/.test(owner?.image || '') ? '' : owner?.image || '' },
              response: mine?.status || 'pending',
              collaborators: collaboratorsOf(row).map(item => ({ clubId: item.clubId, clubName: item.clubName, status: item.status }))
            };
          })
      );
    })
  );

  app.post(
    '/api/club/collaboration/invitations/:id',
    requireClubAuth,
    safe(async (req, res) => {
      if (!manager(req, res)) return;
      const response = { accept: 'accepted', decline: 'declined' }[req.body?.response];
      if (!response) return res.status(400).json({ message: 'Choose accept or decline.' });
      const clubId = Number(req.clubAccount.clubId);
      const record = await ContentRequest.findOne({
        id: Number(req.params.id),
        type: { $in: typesOf(req) },
        'collaborators.clubId': clubId
      });
      if (!record || ['draft', 'deleted'].includes(record.status))
        return res.status(404).json({ message: 'This invitation could not be found.' });
      if (record.status === 'rejected') return res.status(409).json({ message: 'This request was rejected, so the invitation is closed.' });
      const collaborators = collaboratorsOf(record).map(item =>
        Number(item.clubId) === clubId ? { ...item, status: response, respondedAt: new Date(), respondedBy: req.clubAccount.email } : item
      );
      await ContentRequest.updateOne({ id: record.id }, { $set: { collaborators } });
      const next = { ...record.toObject(), collaborators };
      await syncPublished(next);
      res.json({ requestId: record.id, response });
    })
  );

  // After the item is live, an accepted or declined invitation changes who is listed: rewrite only that field on the one item.
  async function syncPublished(record) {
    if (!['published'].includes(record.status)) return;
    const field = clubFieldFor(record);
    const ids = acceptedIds(record);
    const club = await Club.findOne({ id: record.clubId });
    const item = (club?.[field] || []).find(entry => Number(entry.requestId) === Number(record.id));
    if (!item) return;
    const items = club[field].map(entry => {
      if (Number(entry.requestId) !== Number(record.id)) return entry;
      const { collaboratorIds, ...rest } = entry;
      return ids.length ? { ...rest, collaboratorIds: ids } : rest;
    });
    await Club.updateOne({ id: record.clubId }, { $set: { [field]: items } });
  }
  return { syncPublished };
}

module.exports = {
  memberOfCollaborators,
  takesPart,
  sharedEvents,
  mayShow,
  MAX_COLLABORATORS,
  STATUSES,
  allowsCollaborators,
  collaboratorsOf,
  acceptedIds,
  resolveCollaborators,
  decorateItems,
  collaborationsFor,
  registerCollaboration
};
