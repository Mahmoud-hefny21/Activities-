const fail = (status, code, message) => { throw Object.assign(new Error(message), { status, code }); };
function localInstant(date, time, zone = 'Africa/Cairo') {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time || '')) fail(409, 'SCHEDULE_REQUIRED', 'A valid event date and start time must be configured.');
  const nominal = Date.parse(`${date}T${time}:00Z`);
  if (!Number.isFinite(nominal) || new Date(nominal).toISOString().slice(0, 10) !== date) fail(409, 'SCHEDULE_REQUIRED', 'The event date is invalid.');
  let formatter;
  try { formatter = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }); } catch { fail(422, 'TIMEZONE_INVALID', 'Choose a valid event timezone.'); }
  const parts = value => Object.fromEntries(formatter.formatToParts(value).map(part => [part.type, part.value]));
  let guess = nominal;
  for (let i = 0; i < 4; i++) { const p = parts(guess); const wall = Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`); const next = nominal - (wall - guess); if (next === guess) break; guess = next; }
  const p = parts(guess);
  if (`${p.year}-${p.month}-${p.day}` !== date || `${p.hour}:${p.minute}` !== time) fail(409, 'SCHEDULE_REQUIRED', 'This local time does not exist in the event timezone. Choose another time.');
  return guess;
}
function attendanceWindow(event, now = Date.now()) {
  const zone = event.attendanceSettings?.timeZone || 'Africa/Cairo';
  const start = localInstant(event.date, event.time, zone), opens = start - 30 * 60000; // check-in opens 30 minutes before the start
  const nextDate = new Date(Date.parse(event.date + 'T12:00:00Z') + 86400000).toISOString().slice(0, 10);
  const ends = event.attendanceSettings?.endTime ? localInstant(event.date, event.attendanceSettings.endTime, zone) : localInstant(nextDate, '00:00', zone);
  if (ends <= start) fail(409, 'SCHEDULE_REQUIRED', 'Attendance end must be after the event start.');
  return { serverNow: now, startsAt: start, opensAt: opens, endsAt: ends, timeZone: zone, state: now < opens ? 'waiting' : now >= ends ? 'closed' : 'open' };
}
const CHECKOUT_GRACE = 90 * 60000;
// Check-out runs from the event start until 1.5 hours after its end. It needs the end time the
// event manager sets ("Event end time"); without one, check-out is unavailable.
function checkoutWindow(event, now = Date.now()) {
  const endTime = event?.attendanceSettings?.endTime;
  if (!endTime) return { state: 'unavailable', serverNow: now, message: 'Check-out needs the event end time. Ask the event manager to set it in Capacity & attendance schedule.' };
  const zone = event.attendanceSettings.timeZone || 'Africa/Cairo';
  const start = localInstant(event.date, event.time, zone), ends = localInstant(event.date, endTime, zone), closes = ends + CHECKOUT_GRACE;
  if (ends <= start) fail(409, 'SCHEDULE_REQUIRED', 'Attendance end must be after the event start.');
  return { state: now < start ? 'waiting' : now >= closes ? 'closed' : 'open', serverNow: now, startsAt: start, endsAt: ends, closesAt: closes,
    message: now < start ? 'Check-out opens when the event starts.' : now >= closes ? 'Check-out closed 1.5 hours after the event ended.' : '' };
}
// "1 h 25 min" between check-in and check-out; empty until the person checks out.
function timeStayed(attendedAt, checkedOutAt) {
  const minutes = Math.round((new Date(checkedOutAt) - new Date(attendedAt)) / 60000);
  if (!attendedAt || !checkedOutAt || !Number.isFinite(minutes) || minutes < 0) return '';
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
}
const cairoDay = (value = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(value);
// Check-out state of one attendance record: 'checked_out', 'open' (still possible) or 'not_checked_out'
// (the check-out time is over). Events with an end time close 1.5 h after it; booths and events
// without one close when their day ends, like check-in.
function checkoutStatus(record, endTime, now = Date.now()) {
  if (!record?.attendedAt) return '';
  if (record.checkedOutAt) return 'checked_out';
  const text = String(record.eventDate || '');
  const iso = text.match(/^(\d{4}-\d{2}-\d{2})/)?.[1];
  if (iso && endTime && record.itemType !== 'booth') {
    try { return now >= localInstant(iso, endTime) + CHECKOUT_GRACE ? 'not_checked_out' : 'open'; } catch { /* bad stored time: use the day rule */ }
  }
  const parsed = new Date(text);
  const day = iso || (text && !Number.isNaN(parsed.getTime()) ? cairoDay(parsed) : '');
  return !day || day < cairoDay(new Date(now)) ? 'not_checked_out' : 'open';
}
// The text the website and Excel show for "Time stayed".
function stayLabel(record, endTime, now = Date.now()) {
  const status = checkoutStatus(record, endTime, now);
  return status === 'checked_out' ? timeStayed(record.attendedAt, record.checkedOutAt) : status === 'not_checked_out' ? 'Not checked out' : status === 'open' ? 'Check-out open' : '';
}
// Loads the end time of every event these records belong to: returns record => 'HH:MM' or ''.
async function checkoutEndTimes(records, { Club, UniversityContent }) {
  const events = records.filter(record => record.itemType !== 'booth');
  const clubIds = [...new Set(events.map(record => Number(record.clubId)).filter(id => id > 0))];
  const miuIds = [...new Set(events.filter(record => Number(record.clubId) === 0).map(record => Number(record.eventRequestId)))];
  const ends = new Map();
  if (clubIds.length && Club) (await Club.find({ id: { $in: clubIds } }).select('id events').lean()).forEach(club =>
    (club.events || []).forEach(event => { if (event.attendanceSettings?.endTime) ends.set(`${club.id}:${Number(event.requestId)}`, event.attendanceSettings.endTime); }));
  if (miuIds.length && UniversityContent) (await UniversityContent.find({ type: 'event', id: { $in: miuIds } }).select('id attendanceSettings').lean()).forEach(event => {
    if (event.attendanceSettings?.endTime) ends.set(`0:${Number(event.id)}`, event.attendanceSettings.endTime);
  });
  return record => record.itemType === 'booth' ? '' : ends.get(`${Number(record.clubId)}:${Number(record.eventRequestId)}`) || '';
}
// Adds checkoutStatus and timeStayed to records sent to the website.
async function withCheckout(records, models, now = Date.now()) {
  const endOf = await checkoutEndTimes(records, models);
  return records.map(record => ({ ...record, checkoutStatus: checkoutStatus(record, endOf(record), now), timeStayed: timeStayed(record.attendedAt, record.checkedOutAt) }));
}
function createEventContext({ Club, UniversityContent, Application, EventRegistration, database }) {
  async function resolve(ref, session, lock = false) {
    const source = ref.source, clubId = Number(ref.clubId);
    let eventIndex = Number(ref.eventIndex);
    if (!['club', 'miu'].includes(source) || !Number.isSafeInteger(clubId) || !Number.isSafeInteger(eventIndex) || eventIndex < 0 || (source === 'club' ? clubId < 1 : clubId !== 0 || eventIndex < 1)) fail(400, 'INVALID_EVENT', 'Choose a valid event.');
    if (ref.eventRequestId !== undefined && (!Number.isSafeInteger(Number(ref.eventRequestId)) || Number(ref.eventRequestId) < 1)) fail(400, 'INVALID_EVENT', 'Choose a valid event identity.');
    let club, event;
    if (source === 'club') {
      club = await Club.findOne({ id: clubId, archivedAt: null }).session(session).lean();
      if (ref.eventRequestId !== undefined) eventIndex = club?.events?.findIndex(item => Number(item.requestId) === Number(ref.eventRequestId)) ?? -1;
      event = club?.events?.[eventIndex];
    } else {
      event = await UniversityContent.findOne({ id: eventIndex, type: 'event', publishAt: null }).session(session).lean();
      if (ref.eventRequestId !== undefined && Number(ref.eventRequestId) !== eventIndex) fail(409, 'WRONG_EVENT', 'This reference belongs to a different university event.');
    }
    if (!event?.title) fail(404, 'EVENT_NOT_FOUND', 'This event is no longer available.');
    if (source === 'club' && (!Number.isSafeInteger(Number(event.requestId)) || Number(event.requestId) < 1)) fail(409, 'EVENT_ID_MIGRATION_REQUIRED', 'This legacy event needs the attendance identity migration before QR attendance can open.');
    const eventRequestId = source === 'miu' ? event.id : Number(event.requestId);
    const capacity = event.capacity ?? event.attendanceSettings?.registrationCapacity ?? null;
    const filter = source === 'miu' ? { clubId: 0, eventIndex: event.id } : eventRequestId > 0 ? { clubId, $or: [{ eventRequestId }, { eventIndex, eventTitle: event.title, eventRequestId: { $exists: false } }] } : { clubId, eventIndex, eventTitle: event.title, eventRequestId: { $exists: false } };
    return { source, clubId, eventIndex, eventRequestId, key: `${source}:${clubId}:${eventRequestId}`, club, event: { ...event, capacity }, filter };
  }
  async function eligible(context, student, session) {
    if (context.event.attendanceAudience !== 'members') return true;
    const email = student.email.toLowerCase();
    if (context.source === 'club') return (context.club.memberRoster || []).some(item => String(item.email).toLowerCase() === email) || !!await Application.findOne({ clubId: context.clubId, email, status: 'accepted' }).session(session).lean();
    return !!await Club.findOne({ archivedAt: null, 'memberRoster.email': email }).session(session).lean() || !!await Application.findOne({ email, status: 'accepted' }).session(session).lean();
  }
  async function registration(context, student, session) { return EventRegistration.findOne({ ...context.filter, email: student.email.toLowerCase() }).session(session).lean(); }
  // Registration is needed only when the event uses it. Events published with registration off
  // admit anyone in their audience; older events without the setting keep requiring it.
  const requiresRegistration = context => context.event.registrationEnabled !== false;
  async function admitted(context, student, session) { return !requiresRegistration(context) || Boolean(await registration(context, student, session)); }
  return { resolve, eligible, registration, requiresRegistration, admitted };
}
module.exports = { createEventContext, attendanceWindow, checkoutWindow, timeStayed, checkoutStatus, stayLabel, checkoutEndTimes, withCheckout, localInstant, fail };
