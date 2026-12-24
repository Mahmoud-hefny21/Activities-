// The owner asked on 2026-12-24 to delete these three test events, with their registrations and attendance, from every
// database. fix-club-data.cjs runs this with everything else, in a transaction of its own; its trial run only lists them.
// An event is matched by club id AND requestId AND exact title; anything else is left alone.
const TARGETS = Object.freeze([
  { clubId: 1, requestId: 2, title: 'E2E Tech Talk' }, // Utopia
  { clubId: 2, requestId: 22, title: 'testing' }, // MIU-MUNAL
  { clubId: 2, requestId: 23, title: 'test' } // MIU-MUNAL
]);
const isTarget = (clubId, event) => TARGETS.some(item => item.clubId === Number(clubId) && item.requestId === Number(event.requestId) && item.title === event.title);

function plan(clubs, registrations) {
  const found = [], missing = [], blockers = [];
  for (const target of TARGETS) {
    const club = clubs.find(item => Number(item.id) === target.clubId);
    const index = (club?.events || []).findIndex(event => Number(event.requestId) === target.requestId && event.title === target.title);
    if (index < 0) { missing.push(target); continue; }
    found.push({ ...target, index, clubName: club.name, date: club.events[index].date || '' });
  }
  // Removing an event shifts the position of later events. Registrations saved before events had a
  // requestId are matched by position, so they would point at a different event: refuse instead.
  for (const item of found) {
    const legacy = registrations.filter(row => Number(row.clubId) === item.clubId && !(Number(row.eventRequestId) > 0) && Number(row.eventIndex) > item.index);
    if (legacy.length) blockers.push({ clubId: item.clubId, title: item.title, legacyRegistrationsAfterIt: legacy.length });
  }
  return { found, missing, blockers };
}

async function removeTestEvents({ Club, EventRegistration, AttendanceRecord, AttendanceSession, session }) {
  const ids = [...new Set(TARGETS.map(item => item.clubId))];
  const clubs = await Club.find({ id: { $in: ids } }).select('id name events').session(session).lean();
  const registrations = await EventRegistration.find({ clubId: { $in: ids } }).select('clubId eventIndex eventRequestId').session(session).lean();
  const { found, blockers } = plan(clubs, registrations);
  if (blockers.length) return { fixed: [], ask: blockers.map(item => `"${item.title}" was not deleted: old registrations after it would move to another event`) };
  for (const club of clubs) {
    if (!found.some(item => item.clubId === Number(club.id))) continue;
    await Club.updateOne({ id: club.id }, { $set: { events: club.events.filter(event => !isTarget(club.id, event)) } }, { session });
  }
  for (const item of found) {
    for (const Model of [EventRegistration, AttendanceRecord, AttendanceSession]) await Model.deleteMany({ clubId: item.clubId, eventRequestId: item.requestId }, { session });
  }
  return { fixed: found.map(item => `"${item.title}" of ${item.clubName} is deleted, with its registrations and attendance`), ask: [] };
}

module.exports = { TARGETS, plan, removeTestEvents };
