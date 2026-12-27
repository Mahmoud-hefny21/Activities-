const crypto = require('node:crypto');
const { cairoDay } = require('../platform/helpers');
const { fail, attendanceWindow } = require('./event-attendance-context');
const { createCirclePassStore, parseCircleCode, renderCirclePassPng, resolveCirclePass } = require('./circle-pass');
// The student dashboard opens check-in by itself: it needs each event's window (opens 30 minutes before the start).
const checkInWindow = event => {
  try {
    const w = attendanceWindow(event);
    return { state: w.state, opensAt: w.opensAt, startsAt: w.startsAt, endsAt: w.endsAt, serverNow: w.serverNow };
  } catch {
    return null;
  }
};
function registerReverseAttendance(app, deps) {
  const {
    service,
    requireStudentAuth,
    actorFor,
    ready,
    sameOrigin,
    Club,
    UniversityContent,
    EventRegistration,
    AttendanceRecord,
    AttendanceActivityClosure,
    CirclePass,
    renderCirclePass = renderCirclePassPng
  } = deps;
  const circleStore = CirclePass ? createCirclePassStore({ CirclePass, clock: service?.clock || Date.now }) : null;
  const buckets = new Map();
  const safe = (kind, fn) => async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (!ready()) fail(503, 'DATABASE_UNAVAILABLE', 'Attendance is temporarily unavailable.');
      if (!['GET', 'HEAD'].includes(req.method) && !sameOrigin(req))
        fail(403, 'ORIGIN_REJECTED', 'Reload the attendance page and try again.');
      const actor = kind === 'student' ? req.studentAccount : await actorFor(req, res);
      if (!actor) fail(401, 'SIGN_IN_REQUIRED', 'Sign in to an authorized account.');
      const now = Date.now(),
        key = `${actor.email}:${kind}`,
        recent = (buckets.get(key) || []).filter(time => now - time < 60000);
      if (recent.length >= (kind === 'student' ? 120 : 300))
        fail(429, 'RATE_LIMITED', 'Too many attendance requests. Please wait a moment.');
      recent.push(now);
      buckets.set(key, recent);
      if (buckets.size > 2000) for (const [id, times] of buckets) if (now - times.at(-1) > 60000) buckets.delete(id);
      await fn(req, res, actor);
    } catch (error) {
      res
        .status(error.status || 503)
        .json({
          result: 'rejected',
          color: 'red',
          savedToDatabase: false,
          code: error.status ? error.code : 'ATTENDANCE_UNAVAILABLE',
          message: error.status
            ? error.message
            : 'The attendance operation could not be confirmed. Check the current status before retrying.'
        });
    }
  };
  const ref = req => ({
    source: req.params.source,
    clubId: Number(req.params.clubId),
    eventIndex: Number(req.params.eventIndex),
    ...(req.query.eventRequestId !== undefined ? { eventRequestId: req.query.eventRequestId } : {})
  });
  const route = '/api/reverse-attendance/:source/:clubId/:eventIndex';
  app.get(
    route + '/qr',
    requireStudentAuth,
    safe('student', async (req, res, student) => {
      const issued = await service.issue(ref(req), student, req, res);
      if (issued.available && issued.token && circleStore) {
        const passKey = 'ra:' + crypto.createHash('sha256').update(issued.token).digest('hex').slice(0, 40);
        const circleCode = await circleStore.getOrCreateCirclePass(passKey, issued.token, {
          ownerId: String(student._id),
          eventKey: issued.eventKey || '',
          eventDate: issued.eventDate || '',
          expiresAt: issued.expiresAt
        });
        const qs = new URLSearchParams({ code: circleCode });
        if (req.query.eventRequestId !== undefined) qs.set('eventRequestId', String(req.query.eventRequestId));
        issued.circleCode = circleCode;
        issued.qrImageUrl = `/api/reverse-attendance/${encodeURIComponent(req.params.source)}/${encodeURIComponent(req.params.clubId)}/${encodeURIComponent(req.params.eventIndex)}/qr/image?${qs}`;
      }
      res.json(issued);
    })
  );
  app.get(
    route + '/qr/status',
    requireStudentAuth,
    safe('student', async (req, res, student) => res.json(await service.passStatus(ref(req), student, req, res)))
  );
  app.get(
    route + '/qr/image',
    requireStudentAuth,
    safe('student', async (req, res, student) => {
      if (!circleStore) fail(503, 'ATTENDANCE_UNAVAILABLE', 'Circular pass image is temporarily unavailable.');
      const code = parseCircleCode(req.query.code);
      if (!code) return res.status(400).json({ error: 'Invalid circle code', message: 'Invalid circle code.' });
      const ctx = await service.context.resolve(ref(req));
      const pass = await circleStore.findByCode(code);
      if (!pass || String(pass.ownerId) !== String(student._id) || pass.eventKey !== ctx.key) {
        return res.status(404).json({ error: 'Pass not found', message: 'Pass not found or expired.' });
      }
      const day = /^\d{4}-\d{2}-\d{2}$/.test(pass.eventDate || '') ? pass.eventDate : undefined;
      const clubLogo = ctx.source === 'club' ? ctx.club?.image || '' : '';
      const png = await renderCirclePass(pass.circleCode, day, clubLogo);
      res.set('Cache-Control', 'no-store');
      res.type('png').send(png);
    })
  );
  app.post(
    '/api/qr/resolve-circle',
    safe('scanner', async (req, res, actor) => {
      if (!circleStore) fail(503, 'ATTENDANCE_UNAVAILABLE', 'Circular pass resolver is temporarily unavailable.');
      const handler = resolveCirclePass(circleStore, async (_req, _passKey, pass) => {
        const [source, clubIdRaw, eventRequestIdRaw] = String(pass.eventKey || '').split(':');
        const clubId = Number(clubIdRaw),
          eventRequestId = Number(eventRequestIdRaw);
        if (!['club', 'miu'].includes(source) || !Number.isSafeInteger(clubId) || !Number.isSafeInteger(eventRequestId)) return false;
        try {
          const ctx = await service.context.resolve({
            source,
            clubId,
            eventIndex: source === 'miu' ? eventRequestId : 0,
            eventRequestId
          });
          await service.permission(ctx, actor, req, res);
          return true;
        } catch (error) {
          if (error?.status && error.status < 500) return false;
          throw error;
        }
      });
      await handler(req, res, error => {
        throw error;
      });
    })
  );
  app.get(
    route,
    safe('scanner', async (req, res, actor) => res.json(await service.overview(ref(req), actor, req, res)))
  );
  app.post(
    route + '/scan',
    safe('scanner', async (req, res, actor) => res.json(await service.scan(ref(req), actor, req.body || {}, req, res)))
  );
  app.post(
    route + '/late',
    safe('scanner', async (req, res, actor) => res.status(201).json(await service.addLate(ref(req), actor, req.body || {}, req, res)))
  );
  app.get(
    route + '/late',
    safe('scanner', async (req, res, actor) => res.json(await service.addLate(ref(req), actor, req.query, req, res, true)))
  );
  app.post(
    route + '/checkout',
    safe('scanner', async (req, res, actor) => res.json(await service.checkout(ref(req), actor, req.body || {}, req, res)))
  );
  app.put(
    route + '/settings',
    safe('scanner', async (req, res, actor) => res.json(await service.configure(ref(req), actor, req.body || {})))
  );
  // The signed-in student's registered events, plus open-entry events they may attend (from their own session, never a client-supplied ID).
  async function registeredEvents(student) {
    // Active clubs and university events are read once and shared by both passes (no per-registration club query).
    const [registrations, clubs, university] = await Promise.all([
      EventRegistration.find({ email: student.email }).sort({ createdAt: -1 }).limit(500).lean(),
      Club.find({ archivedAt: null }).select('id events').lean(),
      UniversityContent.find({ type: 'event', publishAt: null }).select('id date registrationEnabled attendanceEnabled cancelled').lean()
    ]);
    const clubsById = new Map(clubs.map(club => [Number(club.id), club])),
      items = [];
    for (const registration of registrations) {
      const reference = {
        source: registration.clubId === 0 ? 'miu' : 'club',
        clubId: registration.clubId,
        eventIndex: registration.eventIndex
      };
      if (reference.source === 'club' && registration.eventRequestId > 0)
        reference.eventIndex = clubsById
          .get(Number(registration.clubId))
          ?.events?.findIndex(event => Number(event.requestId) === Number(registration.eventRequestId));
      try {
        const ctx = await service.context.resolve(reference);
        items.push(listItem(reference, ctx));
      } catch (error) {
        if (![400, 404].includes(error.status) && error.code !== 'EVENT_ID_MIGRATION_REQUIRED') throw error;
      }
    }
    // Events published with registration off need no registration: list today's and upcoming ones
    // the student may attend (members-only events only for members), so their QR can open.
    const seen = new Set(items.map(item => `${item.source}:${item.clubId}:${item.eventRequestId}`));
    const today = cairoDay();
    const openEntry = event =>
      event?.registrationEnabled === false && event.attendanceEnabled !== false && !event.cancelled && String(event.date || '') >= today;
    const candidates = [
      ...clubs.flatMap(club =>
        (club.events || []).flatMap((event, eventIndex) => (openEntry(event) ? [{ source: 'club', clubId: club.id, eventIndex }] : []))
      ),
      ...university.filter(openEntry).map(event => ({ source: 'miu', clubId: 0, eventIndex: event.id }))
    ];
    for (const reference of candidates) {
      try {
        const ctx = await service.context.resolve(reference);
        if (seen.has(`${ctx.source}:${ctx.clubId}:${ctx.eventRequestId}`) || !(await service.context.eligible(ctx, student))) continue;
        items.push(listItem(reference, ctx));
      } catch (error) {
        if (![400, 404].includes(error.status) && error.code !== 'EVENT_ID_MIGRATION_REQUIRED') throw error;
      }
    }
    return items;
  }
  const listItem = (reference, ctx) => ({
    ...reference,
    eventRequestId: ctx.eventRequestId,
    title: ctx.event.title,
    date: ctx.event.date,
    time: ctx.event.time,
    source: ctx.source,
    logo:
      ctx.source === 'miu'
        ? 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119905/miu-activities/static/pics/logo-svg.png'
        : ctx.club.image,
    logoLabel: ctx.source === 'miu' ? 'MIU' : ctx.club.name,
    checkIn: checkInWindow(ctx.event)
  });
  app.get(
    '/api/reverse-attendance/my-events',
    requireStudentAuth,
    safe('student', async (req, res, student) => {
      res.json({ items: await registeredEvents(student) });
    })
  );
  // The student's own events with their check-in status, and how many check-ins they have.
  app.get(
    '/api/reverse-attendance/my-attendance',
    requireStudentAuth,
    safe('student', async (req, res, student) => {
      const email = String(student.email || '')
        .trim()
        .toLowerCase();
      const [items, records] = await Promise.all([
        registeredEvents(student),
        AttendanceRecord
          ? AttendanceRecord.find({ email })
              .select(
                'clubId itemType eventRequestId eventTitle eventDate eventTime attendedAt checkedOutAt approvalStatus reverseAttendance'
              )
              .sort({ attendedAt: -1 })
              .limit(500)
              .lean()
          : []
      ]);
      const key = (clubId, eventRequestId) => `${Number(clubId)}:${Number(eventRequestId)}`;
      const verified = new Map(
        records
          .filter(record => (record.itemType || 'event') === 'event')
          .map(record => [key(record.clubId, record.eventRequestId), record])
      );
      const { checkoutEndTimes, checkoutStatus, stayed } = require('./event-attendance-context');
      const endOf = await checkoutEndTimes(records, { Club, UniversityContent, AttendanceActivityClosure });
      const status = record =>
        record
          ? {
              verified: true,
              attendedAt: record.attendedAt || null,
              checkedOutAt: record.checkedOutAt || null,
              approvalStatus: record.approvalStatus || '',
              checkoutStatus: checkoutStatus(record, endOf(record)),
              timeStayed: stayed(record, endOf(record))
            }
          : { verified: false };
      const registered = items.map(item => ({ ...item, attendance: status(verified.get(key(item.clubId, item.eventRequestId))) }));
      res.json({ registered, verifiedCount: records.length });
    })
  );
  app.get(
    '/api/reverse-attendance/managed-events',
    safe('scanner', async (req, res, actor) => {
      const [clubs, university] = await Promise.all([
        Club.find({ archivedAt: null }).select('id name image events').lean(),
        UniversityContent.find({ type: 'event', publishAt: null }).select('id title date time').lean()
      ]);
      const candidates = [
        ...clubs.flatMap(club =>
          (club.events || []).map((event, eventIndex) => ({
            source: 'club',
            clubId: Number(club.id),
            eventIndex,
            eventRequestId: Number(event.requestId),
            title: event.title,
            date: event.date,
            time: event.time,
            logo: club.image,
            logoLabel: club.name,
            collaboratorIds: event.collaboratorIds
          }))
        ),
        ...university.map(event => ({
          source: 'miu',
          clubId: 0,
          eventIndex: Number(event.id),
          eventRequestId: Number(event.id),
          title: event.title,
          date: event.date,
          time: event.time,
          logo: require('../content/faculties').MIU_LOGO,
          logoLabel: 'MIU'
        }))
      ].filter(event => event.title && Number.isSafeInteger(event.eventRequestId) && event.eventRequestId > 0);
      res.json({ items: await service.listManagedEvents(candidates, actor, req, res), all: actor.admin === true });
    })
  );
}
module.exports = { registerReverseAttendance };
