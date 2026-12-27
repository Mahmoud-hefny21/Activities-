const fail = (status, code, message) => {
  throw Object.assign(new Error(message), { status, code });
};
function localInstant(date, time, zone = 'Africa/Cairo') {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time || ''))
    fail(409, 'SCHEDULE_REQUIRED', 'A valid event date and start time must be configured.');
  const nominal = Date.parse(`${date}T${time}:00Z`);
  if (!Number.isFinite(nominal) || new Date(nominal).toISOString().slice(0, 10) !== date)
    fail(409, 'SCHEDULE_REQUIRED', 'The event date is invalid.');
  let formatter;
  try {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23'
    });
  } catch {
    fail(422, 'TIMEZONE_INVALID', 'Choose a valid event timezone.');
  }
  const parts = value => Object.fromEntries(formatter.formatToParts(value).map(part => [part.type, part.value]));
  let guess = nominal;
  for (let i = 0; i < 4; i++) {
    const p = parts(guess);
    const wall = Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`);
    const next = nominal - (wall - guess);
    if (next === guess) break;
    guess = next;
  }
  const p = parts(guess);
  if (`${p.year}-${p.month}-${p.day}` !== date || `${p.hour}:${p.minute}` !== time)
    fail(409, 'SCHEDULE_REQUIRED', 'This local time does not exist in the event timezone. Choose another time.');
  return guess;
}
function attendanceWindow(event, now = Date.now()) {
  const zone = event.attendanceSettings?.timeZone || 'Africa/Cairo';
  const start = localInstant(event.date, event.time, zone),
    opens = start - 30 * 60000; // check-in opens 30 minutes before the start
  const nextDate = new Date(Date.parse(event.date + 'T12:00:00Z') + 86400000).toISOString().slice(0, 10);
  const ends = event.attendanceSettings?.endTime
    ? localInstant(event.date, event.attendanceSettings.endTime, zone)
    : localInstant(nextDate, '00:00', zone);
  if (ends <= start) fail(409, 'SCHEDULE_REQUIRED', 'Attendance end must be after the event start.');
  return {
    serverNow: now,
    startsAt: start,
    opensAt: opens,
    endsAt: ends,
    timeZone: zone,
    state: now < opens ? 'waiting' : now >= ends ? 'closed' : 'open'
  };
}
const CHECKOUT_GRACE = 2 * 3600000; // then autoCheckOut closes everyone who is still checked in
// Check-out is open for as long as check-in is, and until 2 hours after the event's end time.
// Without an end time both close when the event day ends.
function checkoutWindow(event, now = Date.now()) {
  const { startsAt, opensAt, endsAt } = attendanceWindow(event, now),
    hasEnd = Boolean(event.attendanceSettings?.endTime);
  const closesAt = hasEnd ? endsAt + CHECKOUT_GRACE : endsAt;
  return {
    state: now < opensAt ? 'waiting' : now >= closesAt ? 'closed' : 'open',
    serverNow: now,
    startsAt,
    opensAt,
    endsAt,
    closesAt,
    message:
      now < opensAt
        ? 'Check-out opens with check-in, 30 minutes before the event.'
        : now < closesAt
          ? ''
          : hasEnd
            ? 'Check-out closed 2 hours after the event ended.'
            : 'Check-out closed when the event day ended.'
  };
}
// "1 h 25 min" between check-in and check-out; empty until the person checks out.
function timeStayed(attendedAt, checkedOutAt) {
  const minutes = Math.round((new Date(checkedOutAt) - new Date(attendedAt)) / 60000);
  if (!attendedAt || !checkedOutAt || !Number.isFinite(minutes) || minutes < 0) return '';
  const hours = Math.floor(minutes / 60);
  if (hours >= 24) return `${Math.floor(hours / 24)} d${hours % 24 ? ` ${hours % 24} h` : ''}`;
  return hours ? `${hours} h${minutes % 60 ? ` ${minutes % 60} min` : ''}` : `${minutes} min`;
}
// An event's end is its end time ('HH:MM'), or { endTime, closedAt } when the manager pressed "End attendance".
const endParts = end => (end && typeof end === 'object' ? end : { endTime: end || '' });
// When attendance really ended: the moment of "End attendance" if it came during the event, else the end time.
function endInstant(record, end) {
  const { endTime, closedAt } = endParts(end),
    date = String(record.eventDate || '');
  const scheduled = localInstant(date, endTime),
    closed = new Date(closedAt || NaN).getTime();
  return closed < scheduled && closed > localInstant(date, record.eventTime) ? closed : scheduled;
}
// "Time stayed" as every page and sheet shows it. When the event's end time is known it also says whether the
// attendance is full (left in the last minute or later, or checked out automatically) or not: "2 h (full attendance)", "30 min of 2 h (left early)".
// Both count as attendance.
function stayed(record, end) {
  const text = timeStayed(record.attendedAt, record.checkedOutAt);
  if (!text || !endParts(end).endTime || record.itemType === 'booth') return text;
  if (record.reverseAttendance?.autoCheckedOut) return `${text} (full attendance)`;
  let start, ends;
  try {
    start = localInstant(String(record.eventDate || ''), record.eventTime);
    ends = endInstant(record, end);
  } catch {
    return text;
  }
  const out = new Date(record.checkedOutAt).getTime();
  if (ends <= start) return text;
  if (out > ends - 60000) return `${text} (full attendance)`;
  return `${text} of ${timeStayed(start, ends)} (left early)`;
}
const { cairoDay } = require('../platform/helpers');
// Someone put on the list after the end never checked in: the time on the record is when they were added.
const checkedInAt = record => (record.reverseAttendance?.addedBy ? null : record.attendedAt);
// Check-out state of one attendance record: 'checked_out', 'open' (still possible), 'added' (put on the list
// afterwards, so there is no time to count) or 'not_checked_out'
// (the check-out time is over). Events with an end time close 2 h after it; booths and events
// without one close when their day ends, like check-in.
function checkoutStatus(record, end, now = Date.now()) {
  const { endTime } = endParts(end);
  if (!record?.attendedAt) return '';
  if (record.checkedOutAt) return 'checked_out';
  if (record.reverseAttendance?.addedBy) return 'added';
  const text = String(record.eventDate || '');
  const iso = text.match(/^(\d{4}-\d{2}-\d{2})/)?.[1];
  if (iso && endTime && record.itemType !== 'booth') {
    try {
      return now >= localInstant(iso, endTime) + CHECKOUT_GRACE ? 'not_checked_out' : 'open';
    } catch {
      /* bad stored time: use the day rule */
    }
  }
  const parsed = new Date(text);
  const day = iso || (text && !Number.isNaN(parsed.getTime()) ? cairoDay(parsed) : '');
  return !day || day < cairoDay(new Date(now)) ? 'not_checked_out' : 'open';
}
// The text the website and Excel show for "Time stayed".
function stayLabel(record, end, now = Date.now()) {
  const status = checkoutStatus(record, end, now);
  return status === 'checked_out'
    ? stayed(record, end)
    : status === 'not_checked_out'
      ? 'Not checked out'
      : status === 'open'
        ? 'Check-out open'
        : status === 'added'
          ? 'No check-in'
          : '';
}
// Loads the end of every event these records belong to: returns record => { endTime, closedAt } or ''.
async function checkoutEndTimes(records, { Club, UniversityContent, AttendanceActivityClosure }) {
  const events = records.filter(record => record.itemType !== 'booth');
  const clubIds = [...new Set(events.map(record => Number(record.clubId)).filter(id => id > 0))];
  const miuIds = [...new Set(events.filter(record => Number(record.clubId) === 0).map(record => Number(record.eventRequestId)))];
  const ends = new Map();
  if (clubIds.length && Club)
    (
      await Club.find({ id: { $in: clubIds } })
        .select('id events.requestId events.attendanceSettings')
        .lean()
    ).forEach(club =>
      (club.events || []).forEach(event => {
        if (event.attendanceSettings?.endTime) ends.set(`${club.id}:${Number(event.requestId)}`, event.attendanceSettings.endTime);
      })
    );
  if (miuIds.length && UniversityContent)
    (
      await UniversityContent.find({ type: 'event', id: { $in: miuIds } })
        .select('id attendanceSettings')
        .lean()
    ).forEach(event => {
      if (event.attendanceSettings?.endTime) ends.set(`0:${Number(event.id)}`, event.attendanceSettings.endTime);
    });
  const keyOf = item => `${Number(item.clubId)}:${Number(item.eventRequestId)}`,
    timed = events.filter(record => ends.has(keyOf(record))),
    closed = new Map();
  if (timed.length && AttendanceActivityClosure)
    (
      await AttendanceActivityClosure.find({
        itemType: 'event',
        clubId: { $in: [...new Set(timed.map(record => Number(record.clubId)))] },
        eventRequestId: { $in: [...new Set(timed.map(record => Number(record.eventRequestId)))] }
      })
        .select('clubId eventRequestId endedAt')
        .lean()
    ).forEach(item => closed.set(keyOf(item), item.endedAt));
  return record => {
    const key = keyOf(record),
      endTime = record.itemType === 'booth' ? '' : ends.get(key);
    return endTime ? { endTime, closedAt: closed.get(key) || null } : '';
  };
}
// Adds checkoutStatus and timeStayed to records sent to the website.
async function withCheckout(records, models, now = Date.now()) {
  const endOf = await checkoutEndTimes(records, models);
  return records.map(record => ({
    ...record,
    checkoutStatus: checkoutStatus(record, endOf(record), now),
    timeStayed: stayed(record, endOf(record))
  }));
}
// Two hours after an event's end time, everyone still checked in is checked out with full attendance, at the moment
// attendance ended (see endInstant).
// Runs with the scheduled posts (workflow/background-jobs.js). shortcut: looks back 7 days only, so older lists stay as they were reviewed.
async function autoCheckOut({ AttendanceRecord, Club, UniversityContent, AttendanceActivityClosure }, now = Date.now()) {
  const open = await AttendanceRecord.find({
    itemType: 'event',
    checkedOutAt: null,
    eventDate: { $gte: cairoDay(new Date(now - 7 * 86400000)), $lte: cairoDay(new Date(now)) }
  })
    .select('clubId itemType eventRequestId eventDate eventTime attendedAt reverseAttendance')
    .lean();
  if (!open.length) return 0;
  const endOf = await checkoutEndTimes(open, { Club, UniversityContent, AttendanceActivityClosure });
  const events = new Map(open.map(record => [`${record.clubId}:${record.eventRequestId}:${record.eventDate}`, record]));
  let closed = 0;
  for (const record of events.values()) {
    const { clubId, eventRequestId, eventDate, eventTime } = record;
    const { endTime } = endParts(endOf(record));
    if (!endTime || endTime <= String(eventTime || '')) continue; // no end time to count from, or one before the start
    let end;
    try {
      if (now < localInstant(eventDate, endTime) + CHECKOUT_GRACE) continue;
      end = endInstant(record, endOf(record));
    } catch {
      continue;
    }
    // checkedOutAt: null again, so a check-out scanned at this moment is never overwritten.
    const checkOut = async (who, at) => {
      closed += (
        await AttendanceRecord.updateMany(
          { ...who, checkedOutAt: null },
          { $set: { checkedOutAt: at, 'reverseAttendance.autoCheckedOut': true } }
        )
      ).modifiedCount;
    };
    await checkOut({ clubId, itemType: 'event', eventRequestId, eventDate, attendedAt: { $lte: new Date(end) } }, new Date(end));
    // An organizer may check in after the end: never record a check-out before the check-in.
    // People a reviewer added to the list afterwards were not timed, so they stay as they are.
    for (const late of open.filter(
      item =>
        item.clubId === clubId &&
        item.eventRequestId === eventRequestId &&
        item.eventDate === eventDate &&
        new Date(item.attendedAt) > end &&
        !item.reverseAttendance?.addedBy
    ))
      await checkOut({ _id: late._id }, new Date(late.attendedAt));
  }
  return closed;
}
function createEventContext({ Club, UniversityContent, Application, EventRegistration }) {
  async function resolve(ref, session) {
    const source = ref.source,
      clubId = Number(ref.clubId);
    let eventIndex = Number(ref.eventIndex);
    if (
      !['club', 'miu'].includes(source) ||
      !Number.isSafeInteger(clubId) ||
      !Number.isSafeInteger(eventIndex) ||
      eventIndex < 0 ||
      (source === 'club' ? clubId < 1 : clubId !== 0 || eventIndex < 1)
    )
      fail(400, 'INVALID_EVENT', 'Choose a valid event.');
    if (ref.eventRequestId !== undefined && (!Number.isSafeInteger(Number(ref.eventRequestId)) || Number(ref.eventRequestId) < 1))
      fail(400, 'INVALID_EVENT', 'Choose a valid event identity.');
    let club, event;
    if (source === 'club') {
      club = await Club.findOne({ id: clubId, archivedAt: null }).session(session).lean();
      if (ref.eventRequestId !== undefined)
        eventIndex = club?.events?.findIndex(item => Number(item.requestId) === Number(ref.eventRequestId)) ?? -1;
      event = club?.events?.[eventIndex];
    } else {
      event = await UniversityContent.findOne({ id: eventIndex, type: 'event', publishAt: null }).session(session).lean();
      if (ref.eventRequestId !== undefined && Number(ref.eventRequestId) !== eventIndex)
        fail(409, 'WRONG_EVENT', 'This reference belongs to a different university event.');
    }
    if (!event?.title) fail(404, 'EVENT_NOT_FOUND', 'This event is no longer available.');
    if (source === 'club' && (!Number.isSafeInteger(Number(event.requestId)) || Number(event.requestId) < 1))
      fail(409, 'EVENT_ID_MIGRATION_REQUIRED', 'This legacy event needs the attendance identity migration before QR attendance can open.');
    const eventRequestId = source === 'miu' ? event.id : Number(event.requestId);
    const capacity = event.capacity ?? event.attendanceSettings?.registrationCapacity ?? null;
    const filter =
      source === 'miu'
        ? { clubId: 0, eventIndex: event.id }
        : eventRequestId > 0
          ? { clubId, $or: [{ eventRequestId }, { eventIndex, eventTitle: event.title, eventRequestId: { $exists: false } }] }
          : { clubId, eventIndex, eventTitle: event.title, eventRequestId: { $exists: false } };
    return {
      source,
      clubId,
      eventIndex,
      eventRequestId,
      key: `${source}:${clubId}:${eventRequestId}`,
      club,
      event: { ...event, capacity },
      filter
    };
  }
  async function eligible(context, student, session) {
    if (context.event.attendanceAudience !== 'members') return true;
    const email = student.email.toLowerCase();
    if (context.source === 'club')
      return (
        (context.club.memberRoster || []).some(item => String(item.email).toLowerCase() === email) ||
        !!(await Application.findOne({ clubId: context.clubId, email, status: 'accepted' }).session(session).lean()) ||
        require('../content/collaboration').memberOfCollaborators({ Club, Application }, context.event, email, session)
      );
    return (
      !!(await Club.findOne({ archivedAt: null, 'memberRoster.email': email }).session(session).lean()) ||
      !!(await Application.findOne({ email, status: 'accepted' }).session(session).lean())
    );
  }
  async function registration(context, student, session) {
    return EventRegistration.findOne({ ...context.filter, email: student.email.toLowerCase() })
      .session(session)
      .lean();
  }
  // Registration is needed only when the event uses it. Events published with registration off
  // admit anyone in their audience; older events without the setting keep requiring it.
  const requiresRegistration = context => context.event.registrationEnabled !== false;
  async function admitted(context, student, session) {
    return !requiresRegistration(context) || Boolean(await registration(context, student, session));
  }
  return { resolve, eligible, registration, requiresRegistration, admitted };
}
module.exports = {
  checkedInAt,
  createEventContext,
  attendanceWindow,
  checkoutWindow,
  timeStayed,
  stayed,
  autoCheckOut,
  checkoutStatus,
  stayLabel,
  checkoutEndTimes,
  withCheckout,
  localInstant,
  fail
};
