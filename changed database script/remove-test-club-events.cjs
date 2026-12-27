// The owner asked on 2026-12-24 to delete these six test events, with their registrations and attendance, from every
// database. fix-club-data.cjs runs this with everything else, in a transaction of its own; its trial run only lists them.
// A club's event is matched by club id AND requestId AND exact title, MIU's own by id AND exact title AND date;
// anything else is left alone.
const TARGETS = Object.freeze([
  { clubId: 1, requestId: 2, title: 'E2E Tech Talk' }, // Utopia
  { clubId: 2, requestId: 22, title: 'testing' }, // MIU-MUNAL
  { clubId: 2, requestId: 23, title: 'test' } // MIU-MUNAL
]);
const MIU_TARGETS = Object.freeze([
  { id: 1796601143773335, title: 'test', date: '2026-11-30' },
  { id: 1796292151993514, title: 'Test', date: '2026-12-03' },
  { id: 1796601552385117, title: 'test', date: '2026-12-07' }
]);
const isTarget = (clubId, event) =>
  TARGETS.some(item => item.clubId === Number(clubId) && item.requestId === Number(event.requestId) && item.title === event.title);

function plan(clubs, registrations) {
  const found = [],
    missing = [],
    blockers = [];
  for (const target of TARGETS) {
    const club = clubs.find(item => Number(item.id) === target.clubId);
    const index = (club?.events || []).findIndex(event => Number(event.requestId) === target.requestId && event.title === target.title);
    if (index < 0) {
      missing.push(target);
      continue;
    }
    found.push({ ...target, index, clubName: club.name, date: club.events[index].date || '' });
  }
  // Removing an event shifts the position of later events. Registrations saved before events had a
  // requestId are matched by position, so they would point at a different event: refuse instead.
  for (const item of found) {
    const legacy = registrations.filter(
      row => Number(row.clubId) === item.clubId && !(Number(row.eventRequestId) > 0) && Number(row.eventIndex) > item.index
    );
    if (legacy.length) blockers.push({ clubId: item.clubId, title: item.title, legacyRegistrationsAfterIt: legacy.length });
  }
  return { found, missing, blockers };
}

async function removeTestEvents({ Club, UniversityContent, EventRegistration, AttendanceRecord, AttendanceSession, session }) {
  const removeRecords = async (clubId, eventRequestId) => {
    for (const Model of [EventRegistration, AttendanceRecord, AttendanceSession])
      await Model.deleteMany({ clubId, eventRequestId }, { session });
  };
  const saved = await UniversityContent.find({ id: { $in: MIU_TARGETS.map(item => item.id) } })
    .select('id title date')
    .session(session)
    .lean();
  const miu = MIU_TARGETS.filter(item =>
    saved.some(event => Number(event.id) === item.id && event.title === item.title && event.date === item.date)
  );
  for (const { id } of miu) {
    await UniversityContent.deleteOne({ id }, { session });
    await removeRecords(0, id);
  }
  const fixed = miu.map(item => `"${item.title}" of MIU (${item.date}) is deleted, with its registrations and attendance`);
  const ids = [...new Set(TARGETS.map(item => item.clubId))];
  const clubs = await Club.find({ id: { $in: ids } })
    .select('id name events')
    .session(session)
    .lean();
  const registrations = await EventRegistration.find({ clubId: { $in: ids } })
    .select('clubId eventIndex eventRequestId')
    .session(session)
    .lean();
  const { found, blockers } = plan(clubs, registrations);
  if (blockers.length)
    return { fixed, ask: blockers.map(item => `"${item.title}" was not deleted: old registrations after it would move to another event`) };
  for (const club of clubs) {
    if (!found.some(item => item.clubId === Number(club.id))) continue;
    await Club.updateOne({ id: club.id }, { $set: { events: club.events.filter(event => !isTarget(club.id, event)) } }, { session });
  }
  for (const item of found) await removeRecords(item.clubId, item.requestId);
  return {
    fixed: [...fixed, ...found.map(item => `"${item.title}" of ${item.clubName} is deleted, with its registrations and attendance`)],
    ask: []
  };
}

module.exports = { TARGETS, MIU_TARGETS, plan, removeTestEvents };
