const crypto = require('crypto');
function eventRules(event, now = new Date()) {
  if (
    event.registrationEnabled === false ||
    event.cancelled === true ||
    (event.status && !['published', 'approved'].includes(event.status))
  )
    return 'Registration is closed for this event.';
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(event.date || '') ||
    !Number.isFinite(Date.parse(event.date)) ||
    new Date(event.date).toISOString().slice(0, 10) !== event.date
  )
    return 'Registration is unavailable until a valid event date is configured.';
  let parts;
  try {
    parts = Object.fromEntries(
      new Intl.DateTimeFormat('en', {
        timeZone: event.attendanceSettings?.timeZone || 'Africa/Cairo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23'
      })
        .formatToParts(now)
        .map(p => [p.type, p.value])
    );
  } catch {
    return 'Registration is unavailable until a valid event timezone is configured.';
  }
  const today = `${parts.year}-${parts.month}-${parts.day}`;
  if (event.date < today) return 'This event has expired.';
  if (event.date === today && /^([01]\d|2[0-3]):[0-5]\d$/.test(event.time || '') && event.time <= `${parts.hour}:${parts.minute}`)
    return 'Registration has ended because this event has started.';
  if (
    event.registrationDeadline != null &&
    (!Number.isFinite(Date.parse(event.registrationDeadline)) || now >= new Date(event.registrationDeadline))
  )
    return 'The registration deadline has passed or is invalid.';
  if (event.capacity != null && (!Number.isSafeInteger(event.capacity) || event.capacity < 0))
    return 'The event capacity configuration is invalid.';
  return '';
}
function registerStudentEvents(app, deps) {
  const {
    Club,
    Application,
    EventRegistration,
    StudentInterest,
    persistence,
    requireStudentAuth,
    sameOrigin,
    databaseReady,
    hydrateStudent
  } = deps;
  const route = '/api/events/:clubId/:eventIndex/registrations';
  const fail = (status, message) => {
    throw Object.assign(new Error(message), { status });
  };
  async function handle(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (
      !/^\d+$/.test(req.params.clubId) ||
      !/^\d+$/.test(req.params.eventIndex) ||
      !Number.isSafeInteger(Number(req.params.clubId)) ||
      !Number.isSafeInteger(Number(req.params.eventIndex)) ||
      Number(req.params.clubId) < 1
    )
      return res.status(400).json({ message: 'Invalid club or event ID.' });
    if (req.method !== 'GET' && !sameOrigin(req)) return res.status(403).json({ message: 'Reload the event page before registering.' });
    if (!databaseReady()) return res.status(503).json({ message: 'Registration database is unavailable.' });
    const clubId = Number(req.params.clubId);
    let eventIndex = Number(req.params.eventIndex);
    if (
      req.query?.eventRequestId !== undefined &&
      (!Number.isSafeInteger(Number(req.query.eventRequestId)) || Number(req.query.eventRequestId) < 1)
    )
      return res.status(400).json({ message: 'Choose a valid event identity.' });
    let session, eventTitle;
    try {
      const student = req.method === 'POST' && hydrateStudent ? await hydrateStudent(req.studentAccount) : req.studentAccount;
      const email = String(student.email || '')
        .trim()
        .toLowerCase();
      if (!student._id || !email || !student.name)
        return res.status(400).json({ message: 'Complete your student account name and email first.' });
      const perform = async () => {
        const query = Club.findOne({ id: clubId, archivedAt: null }).select('id events memberRoster');
        if (session) query.session(session);
        const club = await query.lean();
        if (req.query?.eventRequestId !== undefined)
          eventIndex = club?.events?.findIndex(item => Number(item.requestId) === Number(req.query.eventRequestId)) ?? -1;
        const event = club?.events?.[eventIndex];
        if (!event || !event.title) fail(404, 'This event is no longer available.');
        eventTitle = event.title;
        const audience = event.attendanceAudience === 'members' ? 'members' : 'all_students';
        let isMember =
          audience === 'all_students' ||
          (club?.memberRoster || []).some(
            member =>
              String(member.email || '')
                .trim()
                .toLowerCase() === email
          );
        if (!isMember && audience === 'members' && Application) {
          let membershipQuery = Application.exists({ clubId, email, status: 'accepted' });
          if (session && typeof membershipQuery.session === 'function') membershipQuery = membershipQuery.session(session);
          isMember = Boolean(await membershipQuery);
        }
        // A members-only event published with other clubs is open to members of the clubs that accepted.
        if (!isMember && audience === 'members')
          isMember = await require('./collaboration').memberOfCollaborators({ Club, Application }, event, email);
        const audienceMessage = audience === 'members' && !isMember ? 'Only members of this club can register.' : '';
        const requestId = Number(event.requestId) > 0 ? Number(event.requestId) : null;
        const eventFilter = requestId
          ? { clubId, $or: [{ eventRequestId: requestId }, { eventIndex, eventTitle: event.title, eventRequestId: { $exists: false } }] }
          : { clubId, eventIndex, eventTitle: event.title, eventRequestId: { $exists: false } };
        const existingQuery = EventRegistration.findOne({ ...eventFilter, email });
        if (session) existingQuery.session(session);
        const existing = await existingQuery.lean();
        const reason = eventRules(event);
        const cancellationAllowed = Boolean(
          existing &&
          !reason &&
          (event.attendanceSettings?.cancellationEnabled ?? event.cancellationEnabled) === true &&
          (!event.cancellationDeadline ||
            (Number.isFinite(Date.parse(event.cancellationDeadline)) && new Date() < new Date(event.cancellationDeadline)))
        );
        if (req.method === 'GET') {
          const countQuery = EventRegistration.countDocuments(eventFilter);
          const count = await countQuery;
          return {
            registered: Boolean(existing),
            eventRequestId: requestId,
            eventIndex,
            eligible: !reason && isMember && (event.capacity == null || count < event.capacity),
            audience,
            message: existing
              ? 'You are registered. Check in at the event.'
              : reason ||
                audienceMessage ||
                (event.capacity != null && count >= event.capacity
                  ? 'Full capacity'
                  : audience === 'members'
                    ? 'Open to members of this club.'
                    : 'Open to all MIU students.'),
            full: event.capacity != null && count >= event.capacity,
            cancellationAllowed,
            capacity: event.capacity ?? null,
            registeredCount: count
          };
        }
        if (req.method === 'DELETE') {
          if (!existing) return { registered: false, cancelled: false, message: 'You are not registered for this event.' };
          if (!cancellationAllowed) fail(409, 'Cancellation is not permitted by this event’s rules.');
          const removal = await EventRegistration.deleteOne({ _id: existing._id, email }, { session });
          if (removal.deletedCount !== 1) fail(409, 'Could not confirm the cancellation. Refresh your registration status.');
          return { registered: false, cancelled: true, message: 'Registration cancelled.' };
        }
        if (existing) return { registered: true, alreadyRegistered: true, message: 'You are already registered.' };
        if (reason) fail(409, reason);
        if (!isMember) fail(403, audienceMessage);
        const count = await EventRegistration.countDocuments(eventFilter).session(session);
        if (event.capacity != null && count >= event.capacity) fail(409, 'Full capacity');
        await EventRegistration.create(
          [
            {
              id: Date.now() * 1000 + crypto.randomInt(1000),
              clubId,
              eventIndex,
              eventTitle: event.title,
              ...(requestId ? { eventRequestId: requestId } : {}),
              registrationKey: `${clubId}:${requestId ? 'request:' + requestId : 'legacy:' + eventIndex + ':' + event.title}:${student._id}`,
              studentAccountId: student._id,
              name: student.name,
              email
            }
          ],
          { session }
        );
        return { registered: true, message: 'Registration confirmed. Check in at the event.' };
      };
      let result;
      if (req.method === 'GET') result = await perform();
      else {
        session = await persistence.startSession();
        await session.withTransaction(async () => {
          result = await perform();
        });
      }
      if (req.method !== 'GET' && StudentInterest) {
        try {
          await StudentInterest.updateOne(
            { studentEmail: email, clubId, eventIndex },
            {
              $setOnInsert: { studentEmail: email, clubId, eventIndex, detailViews: 0 },
              $set: { eventTitle, registered: result.registered }
            },
            { upsert: true }
          );
        } catch {
          /* Attendance registration is authoritative; analytics must not undo it. */
        }
      }
      res.status(req.method === 'POST' && !result.alreadyRegistered ? 201 : 200).json(result);
    } catch (error) {
      res
        .status(error.status || (error.code === 11000 ? 409 : 503))
        .json({
          message: error.status
            ? error.message
            : error.code === 11000
              ? 'A registration already exists. Reload to check your status.'
              : 'Registration could not be confirmed. Reload your status before retrying.'
        });
    } finally {
      if (session) await session.endSession();
    }
  }
  app.get(route, require('../accounts/signed-out-status').allowSignedOutStatus(requireStudentAuth), handle);
  app.post(route, requireStudentAuth, handle);
  app.delete(route, requireStudentAuth, handle);
}
module.exports = { registerStudentEvents, eventRules };
