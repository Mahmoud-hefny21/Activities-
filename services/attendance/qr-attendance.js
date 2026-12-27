const crypto = require('node:crypto');
let lastAuditId = 0;
const { createEventContext, attendanceWindow, checkoutWindow, stayed, timeStayed, fail } = require('./event-attendance-context');
const { staffRoleAssignments } = require('../staff/staff-google-auth');
const { takesPart } = require('../content/collaboration');
const ROLE_NAMES = require('../staff/role-names.json');
const PERIOD = 15000,
  DEVICE_TTL = 30 * 86400000,
  NEW_LOGIN = 86400000,
  NOTE_TTL = 30000;
function createAttendanceCipher(secret, clock = Date.now) {
  if (!secret || secret.length < 24) throw new Error('A strong existing session secret is required for attendance tokens.');
  const key = crypto
    .createHash('sha256')
    .update('reverse-attendance-v1:' + secret)
    .digest();
  const seal = payload => {
    const iv = crypto.randomBytes(12),
      cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const text = Buffer.concat([cipher.update(JSON.stringify(payload)), cipher.final()]);
    return ['ra1', iv.toString('base64url'), text.toString('base64url'), cipher.getAuthTag().toString('base64url')].join('.');
  };
  const open = (token, purpose, eventKey) => {
    if (typeof token !== 'string' || token.length > 2500 || !/^ra1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))
      fail(422, 'INVALID_QR', 'Invalid attendance QR code.');
    let data;
    try {
      const [, iv, text, tag] = token.split('.');
      const cipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
      cipher.setAuthTag(Buffer.from(tag, 'base64url'));
      data = JSON.parse(Buffer.concat([cipher.update(Buffer.from(text, 'base64url')), cipher.final()]).toString());
    } catch {
      fail(422, 'INVALID_QR', 'Invalid or altered attendance QR code.');
    }
    if (![].concat(purpose).includes(data.purpose)) fail(422, 'INVALID_QR', 'This code is not an attendance code.');
    if (data.event !== eventKey) fail(409, 'WRONG_EVENT', 'This QR belongs to a different event.');
    if (
      !Number.isSafeInteger(data.exp) ||
      data.exp <= clock() ||
      !Number.isSafeInteger(data.iat) ||
      data.iat < 0 ||
      data.exp <= data.iat ||
      data.iat > clock() + 1000 ||
      data.exp - data.iat > (purpose === 'verify' ? 60000 : PERIOD)
    )
      fail(410, 'EXPIRED_QR', 'This QR code expired. Ask the student to display a refreshed code.');
    if (!/^[a-f0-9]{24}$/i.test(data.account || '')) fail(422, 'INVALID_QR', 'Invalid attendance identity.');
    return data;
  };
  return { seal, open };
}
function createReverseAttendance(deps) {
  const {
    database,
    Club,
    UniversityContent,
    StudentAccount,
    EventRegistration,
    AttendanceRecord,
    AttendanceSession,
    AttendanceAssignment,
    AttendanceActivityClosure,
    AuditLog,
    DeviceBinding,
    secret,
    deviceHash,
    isItHead = () => false,
    bindAssignedDevice = async () => true,
    notifyAdded = async () => {},
    clock = Date.now
  } = deps;
  const context = createEventContext(deps),
    cipher = createAttendanceCipher(secret, clock);
  async function transaction(fn) {
    const session = await database.startSession();
    try {
      let value;
      await session.withTransaction(async () => {
        value = await fn(session);
      });
      return value;
    } finally {
      await session.endSession();
    }
  }
  async function audit(actor, action, ctx, details, session) {
    // IDs are exact IEEE-754 integers within this range and work with both
    // the numeric audit key. Random entropy avoids clock and
    // multi-process collisions; the process counter guarantees local ordering.
    const candidate = crypto.randomInt(1, 2 ** 48);
    lastAuditId = Math.max(candidate, lastAuditId + 1);
    await AuditLog.create(
      [
        {
          id: lastAuditId,
          actorEmail: actor.email,
          actorRole: actor.role || (actor.admin ? 'admin' : 'student'),
          action,
          targetType: 'attendance',
          targetId: ctx.key,
          targetName: ctx.event.title,
          details: JSON.stringify(details)
        }
      ],
      { session }
    );
  }
  function manager(ctx, actor) {
    if (actor.admin) return true;
    const assignments = staffRoleAssignments(actor);
    if (assignments.some(item => item.role === 'software_development')) return true;
    if (ctx.source === 'miu') return assignments.some(item => ['pr', 'sso', 'dean', 'miu_events'].includes(item.role));
    return assignments.some(item => leads(actor, item, ctx.clubId));
  }
  const leads = (actor, item, clubId) =>
    Number(item.clubId) === clubId &&
    (['president', 'vice_president'].includes(item.role) || (item.role === 'head' && isItHead({ ...actor, ...item })));
  // A club that accepted to run the event scans like its owner, into the same list: its president, vice president, IT
  // head and Faculty Advisor. Capacity, times and "End attendance" stay with the owner. Returns that club's id, or 0.
  function partnerClub(ctx, actor) {
    if (ctx.source !== 'club') return 0;
    const assignments = staffRoleAssignments(actor);
    return (
      ((ctx.event || ctx).collaboratorIds || [])
        .map(Number)
        .find(id =>
          assignments.some(
            item => leads(actor, item, id) || (item.role === 'supervisor' && (item.assignedClubIds || []).map(Number).includes(id))
          )
        ) || 0
    );
  }
  function supervisor(ctx, actor) {
    return (
      ctx.source === 'club' &&
      staffRoleAssignments(actor).some(item => item.role === 'supervisor' && (item.assignedClubIds || []).map(Number).includes(ctx.clubId))
    );
  }
  async function permission(ctx, actor, req, res, session) {
    if (manager(ctx, actor)) return { canVerify: true, canManageCapacity: true };
    if (supervisor(ctx, actor)) return { canVerify: true, canManageCapacity: false };
    const partner = partnerClub(ctx, actor);
    if (partner) return { canVerify: true, canManageCapacity: false, scanClubId: partner };
    const filter = { clubId: ctx.clubId, itemType: 'event', eventRequestId: ctx.eventRequestId };
    if (ctx.source === 'miu') {
      const supervised = await AttendanceSession.findOne({
        ...filter,
        sourceType: 'miu',
        active: true,
        assignedSupervisorEmail: actor.email
      })
        .session(session)
        .lean();
      if (supervised) return { canVerify: true, canManageCapacity: false, scanSessionId: String(supervised._id) };
    }
    const assigned =
      ctx.source === 'club'
        ? await AttendanceAssignment.findOne({ ...filter, memberEmail: actor.email, status: 'accepted' })
            .session(session)
            .lean()
        : await AttendanceSession.findOne({
            ...filter,
            sourceType: 'miu',
            active: true,
            assignedMemberEmail: actor.email,
            assignedMemberAccepted: true
          })
            .session(session)
            .lean();
    // A member another club sent stops scanning when that club leaves the collaboration.
    const sentBy = (ctx.source === 'club' && Number(assigned?.memberClub?.clubId)) || 0;
    if (
      !assigned ||
      (sentBy && !takesPart(ctx.event || ctx, sentBy)) ||
      !(await bindAssignedDevice(assigned, ctx.source, actor.email, req, res))
    )
      fail(403, 'UNAUTHORIZED_SUPERVISOR', 'You are not assigned to scan attendance for this event on this device.');
    return {
      canVerify: false,
      canManageCapacity: false,
      ...(ctx.source === 'miu' ? { scanSessionId: String(assigned._id) } : {}),
      ...(sentBy ? { scanClubId: sentBy } : {})
    };
  }
  async function listManagedEvents(events, actor, req, res) {
    const allowed = event => manager(event, actor) || supervisor(event, actor) || partnerClub(event, actor);
    const needsAssignment = events.filter(event => !allowed(event));
    const [clubAssignments, miuAssignments] = await Promise.all([
      needsAssignment.some(event => event.source === 'club')
        ? AttendanceAssignment.find({ itemType: 'event', memberEmail: actor.email, status: 'accepted' })
            .select('clubId eventRequestId')
            .lean()
        : [],
      needsAssignment.some(event => event.source === 'miu')
        ? AttendanceSession.find({
            clubId: 0,
            itemType: 'event',
            sourceType: 'miu',
            active: true,
            $or: [{ assignedSupervisorEmail: actor.email }, { assignedMemberEmail: actor.email, assignedMemberAccepted: true }]
          })
            .select('eventRequestId')
            .lean()
        : []
    ]);
    const clubKeys = new Set(clubAssignments.map(item => `${item.clubId}:${item.eventRequestId}`));
    const miuKeys = new Set(miuAssignments.map(item => Number(item.eventRequestId)));
    const items = [];
    for (const event of events) {
      const assigned = event.source === 'miu' ? miuKeys.has(event.eventRequestId) : clubKeys.has(`${event.clubId}:${event.eventRequestId}`);
      if (!allowed(event) && !assigned) continue;
      try {
        items.push({ ...event, ...(await permission(event, actor, req, res)) });
      } catch (error) {
        if (error.status !== 403) throw error;
      }
    }
    return items;
  }
  // "End attendance" by the manager stops check-in only: check-out keeps its own window (end + 2 hours).
  async function openWindow(ctx, session, forCheckout = false) {
    if (ctx.event.cancelled || (ctx.event.status && !['published', 'approved'].includes(ctx.event.status)))
      fail(409, 'EVENT_CANCELLED', 'This event is cancelled or no longer published.');
    if (ctx.event.attendanceEnabled === false) fail(409, 'ATTENDANCE_DISABLED', 'Attendance is disabled for this event.');
    if (!forCheckout) await closedByManager(ctx, session);
    return attendanceWindow(ctx.event, clock());
  }
  const closureOf = (ctx, session) =>
    AttendanceActivityClosure.findOne({ clubId: ctx.clubId, itemType: 'event', eventRequestId: ctx.eventRequestId })
      .session(session)
      .lean();
  const endOf = async (ctx, session) => ({
    endTime: ctx.event.attendanceSettings?.endTime,
    closedAt: (await closureOf(ctx, session))?.endedAt
  });
  async function closedByManager(ctx, session) {
    if (await closureOf(ctx, session)) fail(410, 'ATTENDANCE_CLOSED', 'Attendance was closed by the event manager.');
  }
  // When check-in ended: the end time or "End attendance", whichever came first. 0 while it is still to come.
  async function endedAt(ctx, session) {
    const window = await openWindow(ctx, session, true),
      closure = await closureOf(ctx, session);
    const ends = [
      ...(window.state === 'closed' ? [window.endsAt] : []),
      ...(closure ? [new Date(closure.endedAt || clock()).getTime()] : [])
    ];
    return ends.length ? Math.min(...ends) : 0;
  }
  // The list belongs to the door team until the Faculty Advisor decides on it.
  // The advisor may decline one added person before the list itself is reviewed.
  const reviewed = async (ctx, session) =>
    (
      await AttendanceRecord.find({
        clubId: ctx.clubId,
        itemType: 'event',
        eventRequestId: ctx.eventRequestId,
        approvalStatus: { $ne: 'pending_supervisor' }
      })
        .select('reverseAttendance')
        .session(session)
        .lean()
    ).some(record => record.reverseAttendance?.decision !== 'declined');
  const isPhone = req => /Mobi|Android|iPhone/i.test(req?.headers?.['user-agent'] || '');
  // A login from the last day never stops anyone; it is written next to the check-in. Clearing the cookies or opening
  // another browser also looks like a new login, so the note says when the account was on another phone before it.
  async function loginNote(binding, student, session) {
    if (binding.state.switched || !(clock() - binding.state.since < NEW_LOGIN)) return '';
    const elsewhere = { $nin: [binding.deviceHash, null, ''] };
    const known = Boolean(
      (await AttendanceRecord.findOne({ email: student.email, deviceHash: elsewhere, attendedAt: { $lt: new Date(binding.state.since) } })
        .select('+deviceHash')
        .session(session)
        .lean()) ||
      (
        await DeviceBinding.find({ 'state.current': String(student._id), deviceHash: elsewhere })
          .session(session)
          .lean()
      ).some(item => item.state.phone && !(item.state.since >= binding.state.since))
    );
    return known ? 'New login, this account was on another phone before' : 'New login';
  }
  async function bindDevice(student, req, res, retry = true) {
    const hash = deviceHash(req, res),
      id = String(student._id),
      now = clock();
    const current = await DeviceBinding.findOne({ deviceHash: hash }).lean();
    if (current?.state.current === id && new Date(current.expiresAt).getTime() > now) {
      if (current.state.phone !== undefined) return current;
      // Saved before loginNote existed: note what kind of device it is; the QR generation stays valid.
      const seen = { since: new Date(current.createdAt).getTime() || 0, phone: isPhone(req) };
      await DeviceBinding.updateOne(
        { _id: current._id, 'state.generation': current.state.generation },
        { $set: { 'state.since': seen.since, 'state.phone': seen.phone } }
      );
      return { ...current, state: { ...current.state, ...seen } };
    }
    try {
      return await transaction(async session => {
        let binding = await DeviceBinding.findOne({ deviceHash: hash }).session(session).lean();
        if (!binding) {
          const [created] = await DeviceBinding.create(
            [
              {
                deviceHash: hash,
                state: { first: id, current: id, generation: 1, switched: false, since: now, phone: isPhone(req) },
                expiresAt: new Date(now + DEVICE_TTL)
              }
            ],
            { session }
          );
          return created.toObject ? created.toObject() : created;
        }
        if (new Date(binding.expiresAt).getTime() <= now || binding.state.current !== id) {
          const expired = new Date(binding.expiresAt).getTime() <= now;
          const state = {
            first: expired ? id : binding.state.first,
            current: id,
            generation: binding.state.generation + 1,
            switched: expired ? false : true,
            since: binding.state.current === id ? binding.state.since : now,
            phone: isPhone(req)
          };
          binding = await DeviceBinding.findOneAndUpdate(
            { _id: binding._id, 'state.generation': binding.state.generation },
            { $set: { state, expiresAt: new Date(now + DEVICE_TTL) } },
            { new: true, session }
          ).lean();
          if (!binding) fail(409, 'DEVICE_CHANGED', 'Your account changed on this browser. Reload your attendance QR.');
        }
        return binding;
      });
    } catch (error) {
      if (error.code === 11000 && retry) return bindDevice(student, req, res, false);
      throw error;
    }
  }
  async function issue(ref, student, req, res) {
    const ctx = await context.resolve(ref),
      window = await openWindow(ctx, undefined, true);
    if (!(await context.admitted(ctx, student)))
      fail(403, 'NOT_REGISTERED', 'You are not registered for this event, or your registration was cancelled.');
    if (!(await context.eligible(ctx, student))) fail(403, 'NOT_ELIGIBLE', 'This event is for club members only.');
    const existing = await AttendanceRecord.findOne({
      clubId: ctx.clubId,
      itemType: 'event',
      eventRequestId: ctx.eventRequestId,
      email: student.email
    }).lean();
    if (existing) {
      // Checked in: from now on the student only gets a check-out QR, which the scanner refuses as a check-in.
      const out = checkoutWindow(ctx.event, clock()),
        done = {
          ...window,
          attended: true,
          attendedAt: existing.attendedAt,
          checkedOutAt: existing.checkedOutAt || null,
          checkout: out.state
        };
      if (existing.checkedOutAt)
        return {
          ...done,
          message: `${existing.reverseAttendance?.autoCheckedOut ? 'You were checked out automatically after the event' : 'You checked out'}. Time at the event: ${stayed(existing, await endOf(ctx))}.`
        };
      if (existing.reverseAttendance?.addedBy)
        return { ...done, attendedAt: null, message: 'You were added to the attendance list after the event.' };
      if (out.state !== 'open') return { ...done, message: out.state === 'closed' ? 'Check-in saved. ' + out.message : 'Check-in saved.' };
      return pass(
        'checkout',
        ctx,
        student,
        req,
        res,
        out.closesAt,
        done,
        'You are checked in. When you leave, show this check-out QR to staff.'
      );
    }
    await closedByManager(ctx);
    if (window.state !== 'open')
      return {
        ...window,
        available: false,
        message: window.state === 'waiting' ? 'Your QR opens 30 minutes before the event.' : 'Attendance is closed for this event.'
      };
    return pass('attendance', ctx, student, req, res, window.endsAt, window, 'Show this check-in QR to staff.');
  }
  async function pass(purpose, ctx, student, req, res, endsAt, extra, message) {
    if (!student.name || !student.universityId)
      fail(422, 'PROFILE_REQUIRED', 'Complete your name and official university ID in your existing student profile first.');
    let binding;
    try {
      binding = await bindDevice(student, req, res);
    } catch (error) {
      if (error.code !== 11000) throw error;
      binding = await bindDevice(student, req, res);
    }
    const now = clock(),
      exp = Math.min(now + PERIOD, endsAt);
    const token = cipher.seal({
      purpose,
      account: String(student._id),
      version: student.sessionVersion || 0,
      event: ctx.key,
      device: binding.deviceHash,
      generation: binding.state.generation,
      iat: now,
      exp
    });
    return {
      ...extra,
      available: true,
      token,
      eventKey: ctx.key,
      eventDate: /^\d{4}-\d{2}-\d{2}$/.test(ctx.event.date || '') ? ctx.event.date : '',
      expiresAt: exp,
      refreshAfterMs: exp - now,
      deviceWarning: binding.state.switched,
      qrLogo:
        ctx.source === 'miu'
          ? 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119905/miu-activities/static/pics/logo-svg.png'
          : ctx.club.image,
      qrLabel: ctx.source === 'miu' ? 'MIU' : ctx.club.name,
      message: binding.state.switched ? 'This browser has switched accounts. Staff will check your university card.' : message
    };
  }
  // What the scanning person sees about a check-in: the role at the event and the clubs the student belongs to.
  function facts(record) {
    const { eventRoleLabel } = require('./attendance-participation');
    const clubs = Array.isArray(record.memberClubNames) ? record.memberClubNames.filter(Boolean) : [];
    return {
      participation: eventRoleLabel(record),
      membership:
        record.membershipStatus === 'member'
          ? clubs.length
            ? 'Member · ' + clubs.join(', ')
            : 'Member'
          : record.membershipStatus === 'non_member'
            ? 'Not a club member'
            : ''
    };
  }
  // What the scanner answered is kept with the phone, so the student's own screen can say it too.
  async function answered(seen, work) {
    const tell = value =>
      seen.payload &&
      DeviceBinding.updateOne(
        { deviceHash: seen.payload.device },
        {
          $set: {
            'state.lastScan': {
              account: seen.payload.account,
              event: seen.payload.event,
              result: value.result || 'rejected',
              message: value.message,
              at: clock()
            }
          }
        }
      ).catch(() => {});
    try {
      const value = await work();
      await tell(value);
      return value;
    } catch (error) {
      if (error.status) await tell(error);
      throw error;
    }
  }
  // Asked every few seconds while a student shows the QR: was it read, and what did the scanner say?
  async function passStatus(ref, student, req, res) {
    const clubId = Number(ref.clubId),
      eventRequestId = Number(ref.eventRequestId);
    if (!Number.isSafeInteger(clubId) || !Number.isSafeInteger(eventRequestId)) fail(400, 'INVALID_EVENT', 'Choose a valid event.');
    const record = await AttendanceRecord.findOne({ clubId, itemType: 'event', eventRequestId, email: student.email })
      .select('attendedAt checkedOutAt')
      .lean();
    const last = (await DeviceBinding.findOne({ deviceHash: deviceHash(req, res) }).lean())?.state.lastScan;
    const mine =
      last?.account === String(student._id) && last.event === `${ref.source}:${clubId}:${eventRequestId}` && clock() - last.at < NOTE_TTL;
    return {
      attendedAt: record?.attendedAt || null,
      checkedOutAt: record?.checkedOutAt || null,
      lastScan: mine ? { result: last.result, message: last.message, at: last.at } : null
    };
  }
  // What every row of the list has, however the person got on it. byClub: with several clubs at the door, the one that took it.
  async function listEntry(ctx, access, actor, student, session, open = { active: true }) {
    const filter = { clubId: ctx.clubId, itemType: 'event', eventRequestId: ctx.eventRequestId },
      sessionFilter = { ...filter, sourceType: ctx.source };
    const attendanceAudience = ctx.event.attendanceAudience === 'members' ? 'members' : 'all_students';
    let attendanceSession = await AttendanceSession.findOne({
      ...sessionFilter,
      ...open,
      ...(access.scanSessionId ? { _id: access.scanSessionId } : ctx.source === 'miu' ? { assignedSupervisorEmail: { $ne: '' } } : {})
    })
      .session(session)
      .lean();
    if (ctx.source === 'miu' && !attendanceSession?.assignedSupervisorEmail)
      fail(
        409,
        'REVIEW_TEAM_REQUIRED',
        'Set up this university event’s attendance team before scanning, so records reach its assigned Faculty Advisor.'
      );
    if (!attendanceSession)
      [attendanceSession] = await AttendanceSession.create(
        [
          {
            ...sessionFilter,
            active: Boolean(open.active),
            eventTitle: ctx.event.title,
            eventDate: ctx.event.date,
            eventTime: ctx.event.time,
            attendanceAudience,
            tokenHash: crypto.randomBytes(32).toString('hex'),
            createdBy: actor.email
          }
        ],
        { session }
      );
    const { membershipSnapshot, participationRole } = require('./attendance-participation');
    const membership = await membershipSnapshot(student.email, { Club, Application: deps.Application }, session);
    const eventParticipation = { role: await participationRole(student.email, filter, deps, session) };
    const club =
      !(ctx.event.collaboratorIds || []).length || actor.admin || actor.role === 'software_development'
        ? ''
        : access.scanClubId
          ? (await Club.findOne({ id: access.scanClubId }).select('name').session(session).lean())?.name
          : ctx.club.name;
    return {
      ...filter,
      sessionId: attendanceSession._id,
      eventTitle: ctx.event.title,
      eventDate: ctx.event.date,
      eventTime: ctx.event.time,
      name: student.name,
      email: student.email,
      studentAccountId: student._id,
      universityId: student.universityId,
      major: student.major || '',
      accountEventKey: `${ctx.key}:${student._id}`,
      ...membership,
      supervisorEmail: ctx.source === 'miu' ? attendanceSession.assignedSupervisorEmail : '',
      approvalStatus: 'pending_supervisor',
      attendanceAudience,
      eventParticipation,
      byClub: club ? { scannedByClub: club } : {}
    };
  }
  async function scan(ref, actor, body, req, res) {
    const seen = {};
    return answered(seen, () =>
      transaction(async session => {
        const ctx = await context.resolve(ref, session),
          access = await permission(ctx, actor, req, res, session);
        const window = await openWindow(ctx, session);
        if (window.state !== 'open')
          fail(
            window.state === 'waiting' ? 409 : 410,
            window.state === 'waiting' ? 'ATTENDANCE_NOT_OPEN' : 'ATTENDANCE_CLOSED',
            window.state === 'waiting' ? 'Attendance opens 30 minutes before the event.' : 'The attendance window has closed.'
          );
        const verifying = Boolean(body.verificationToken),
          payload = cipher.open(
            verifying ? body.verificationToken : body.token,
            verifying ? 'verify' : ['attendance', 'checkout'],
            ctx.key
          );
        seen.payload = payload;
        if (
          verifying &&
          (payload.reviewer !== actor.email ||
            !access.canVerify ||
            body.verifiedIdentity !== true ||
            typeof body.verificationNote !== 'string' ||
            body.verificationNote.trim().length < 5 ||
            body.verificationNote.length > 500)
        )
          fail(
            403,
            'VERIFICATION_REQUIRED',
            'An authorized Faculty Advisor must check the university card and provide a verification note.'
          );
        const student = await StudentAccount.findById(payload.account).session(session).lean();
        if (!student || Number(student.sessionVersion || 0) !== Number(payload.version))
          fail(403, 'REVOKED_QR', 'The student session changed. Ask for a refreshed QR.');
        if (!student.name || !student.universityId)
          fail(
            422,
            'PROFILE_REQUIRED',
            'The student must complete their name and official university ID before attendance can be recorded.'
          );
        if (String(actor.email || '').toLowerCase() === student.email.toLowerCase())
          fail(403, 'SELF_SCAN_FORBIDDEN', 'Another authorized Faculty Advisor must scan your personal attendance QR.');
        if (!(await context.admitted(ctx, student, session)))
          fail(403, 'NOT_REGISTERED', 'The student is not registered, or the registration was cancelled.');
        if (!(await context.eligible(ctx, student, session))) fail(403, 'NOT_ELIGIBLE', 'This event is for club members only.');
        const identity = {
          name: student.name,
          universityId: require('../../public/assets/js/student-fields').displayMiuId(student.universityId, student.email),
          major: student.major || '',
          registrationStatus: context.requiresRegistration(ctx) ? 'registered' : 'open entry',
          eventTitle: ctx.event.title,
          eventType: ctx.source === 'miu' ? 'University event' : 'Club event'
        };
        const key = `${ctx.key}:${student._id}`,
          filter = { clubId: ctx.clubId, itemType: 'event', eventRequestId: ctx.eventRequestId };
        const binding = await DeviceBinding.findOne({ deviceHash: payload.device }).session(session).lean();
        if (
          !binding ||
          new Date(binding.expiresAt).getTime() <= clock() ||
          binding.state.generation !== payload.generation ||
          binding.state.current !== String(student._id)
        )
          fail(403, 'REVOKED_QR', 'The browser account association changed. Ask for a refreshed QR.');
        const existing = await AttendanceRecord.findOne({ ...filter, $or: [{ accountEventKey: key }, { email: student.email }] })
          .session(session)
          .lean();
        if (payload.purpose === 'checkout')
          return {
            ...identity,
            result: 'checkout_qr',
            color: 'red',
            savedToDatabase: false,
            message: 'This is a check-out QR. Switch to Check out.'
          };
        if (existing)
          return {
            ...identity,
            ...facts(existing),
            result: 'duplicate',
            color: 'red',
            savedToDatabase: false,
            attendedAt: existing.attendedAt,
            message: 'Already checked in. Attendance has already been recorded for this event.'
          };
        // One device checks in one student per event: signing in with another account on the same phone cannot mark a second student.
        const deviceUsed = await AttendanceRecord.findOne({ ...filter, deviceHash: payload.device, email: { $ne: student.email } })
          .select('+deviceHash')
          .session(session)
          .lean();
        if (deviceUsed)
          return {
            ...identity,
            result: 'device_used',
            color: 'red',
            savedToDatabase: false,
            message: 'This phone already checked in another student. Use your own phone.'
          };
        if (binding.state.switched && !verifying) {
          const now = clock();
          await audit(actor, 'attendance_verification_required', ctx, { accountId: String(student._id) }, session);
          return {
            ...identity,
            result: 'verification_required',
            color: 'yellow',
            savedToDatabase: false,
            canVerify: access.canVerify,
            verificationToken: access.canVerify
              ? cipher.seal({ ...payload, purpose: 'verify', reviewer: actor.email, iat: now, exp: Math.min(now + 60000, window.endsAt) })
              : undefined,
            message: 'Account switch detected. Additional verification is required.'
          };
        }
        const { byClub, ...saved } = await listEntry(ctx, access, actor, student, session);
        const attendedAt = new Date(clock()),
          note = await loginNote(binding, student, session);
        await AttendanceRecord.create(
          [
            {
              ...saved,
              deviceHash: payload.device,
              attendedAt,
              reverseAttendance: {
                accountId: String(student._id),
                scannedBy: actor.email,
                scannedByRole: actor.role || (actor.admin ? 'admin' : 'student'),
                ...byClub,
                verifiedSwitch: verifying,
                ...(note ? { loginNote: note } : {}),
                verificationNote: verifying ? body.verificationNote.trim() : ''
              }
            }
          ],
          { session }
        );
        await audit(actor, 'attendance_scanned', ctx, { accountId: String(student._id), verifiedSwitch: verifying }, session);
        return {
          ...identity,
          ...facts(saved),
          result: 'recorded',
          color: 'green',
          savedToDatabase: true,
          attendedAt,
          loginNote: note,
          cardChecked: verifying,
          message: 'Attendance recorded successfully.'
        };
      })
    );
  }
  // After check-in ended, whoever may scan adds someone who attended without a check-in. It goes to the Faculty Advisor
  // with the same list, and says who added the person and how long after the end.
  // look: only answers who the student is; the same checks, and nothing is saved.
  async function addLate(ref, actor, body, req, res, look = false) {
    let added;
    const answer = await transaction(async session => {
      const ctx = await context.resolve(ref, session),
        access = await permission(ctx, actor, req, res, session),
        ended = await endedAt(ctx, session);
      if (!ended) fail(409, 'ATTENDANCE_NOT_ENDED', 'Attendance has not ended. Scan the student’s QR.');
      if (await reviewed(ctx, session)) fail(409, 'LIST_REVIEWED', 'The Faculty Advisor already reviewed this list.');
      const email = String(body.email || '')
        .trim()
        .toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) fail(400, 'INVALID_EMAIL', 'Enter the student’s MIU email.');
      if (String(actor.email || '').toLowerCase() === email) fail(403, 'SELF_SCAN_FORBIDDEN', 'Another authorized person must add you.');
      const student = await StudentAccount.findOne({ email }).session(session).lean();
      if (!student) fail(404, 'STUDENT_NOT_FOUND', 'No student account uses this email. The student must sign in to the site once first.');
      if (!student.name || !student.universityId)
        fail(422, 'PROFILE_REQUIRED', 'The student must complete their name and university ID first.');
      const filter = { clubId: ctx.clubId, itemType: 'event', eventRequestId: ctx.eventRequestId };
      const known = await AttendanceRecord.findOne({ ...filter, email })
        .session(session)
        .lean();
      if (known)
        fail(
          409,
          'ALREADY_RECORDED',
          known.reverseAttendance?.decision === 'declined'
            ? 'The Faculty Advisor declined this student.'
            : 'This student is already on the attendance list.'
        );
      if (!(await context.admitted(ctx, student, session))) fail(403, 'NOT_REGISTERED', 'This student is not registered for the event.');
      if (!(await context.eligible(ctx, student, session))) fail(403, 'NOT_ELIGIBLE', 'This event is for club members only.');
      const identity = {
        name: student.name,
        universityId: require('../../public/assets/js/student-fields').displayMiuId(student.universityId, email),
        major: student.major || ''
      };
      if (look) return { email, ...identity };
      const now = new Date(clock()),
        { byClub, ...saved } = await listEntry(ctx, access, actor, student, session, {}); // "End attendance" also ends the sessions
      const reverseAttendance = {
        accountId: String(student._id),
        addedBy: ROLE_NAMES[actor.role] || 'Event team',
        addedByEmail: actor.email,
        late: timeStayed(ended, now),
        ...byClub
      };
      const note = require('./attendance-participation').checkInVerification({ reverseAttendance });
      const [record] = await AttendanceRecord.create([{ ...saved, attendedAt: now, note, reverseAttendance }], { session });
      added = {
        id: String(record?._id),
        clubId: ctx.clubId,
        supervisorEmail: saved.supervisorEmail,
        name: student.name,
        eventTitle: ctx.event.title
      };
      await audit(actor, 'attendance_person_added', ctx, { accountId: String(student._id), late: reverseAttendance.late }, session);
      return {
        result: 'added',
        color: 'green',
        savedToDatabase: true,
        ...identity,
        eventTitle: ctx.event.title,
        note,
        message: 'Added to the attendance list.'
      };
    });
    // The person is saved: a notification that fails must not say otherwise.
    if (added) await notifyAdded(added).catch(error => console.error('Added person notification failed:', error.name));
    return answer;
  }
  // Staff scan the student's check-out QR when they leave; the check-in record gets its check-out time.
  async function checkout(ref, actor, body, req, res) {
    const seen = {};
    return answered(seen, () =>
      transaction(async session => {
        const ctx = await context.resolve(ref, session);
        await permission(ctx, actor, req, res, session);
        await openWindow(ctx, session, true);
        const out = checkoutWindow(ctx.event, clock());
        if (out.state !== 'open') fail(out.state === 'waiting' ? 409 : 410, 'CHECKOUT_CLOSED', out.message);
        const payload = cipher.open(body.token, ['attendance', 'checkout'], ctx.key);
        seen.payload = payload;
        const student = await StudentAccount.findById(payload.account).session(session).lean();
        if (!student || Number(student.sessionVersion || 0) !== Number(payload.version))
          fail(403, 'REVOKED_QR', 'The student session changed. Ask for a refreshed QR.');
        if (String(actor.email || '').toLowerCase() === student.email.toLowerCase())
          fail(403, 'SELF_SCAN_FORBIDDEN', 'Another authorized person must scan your personal attendance QR.');
        const binding = await DeviceBinding.findOne({ deviceHash: payload.device }).session(session).lean();
        if (
          !binding ||
          new Date(binding.expiresAt).getTime() <= clock() ||
          binding.state.generation !== payload.generation ||
          binding.state.current !== String(student._id)
        )
          fail(403, 'REVOKED_QR', 'The browser account association changed. Ask for a refreshed QR.');
        const identity = {
          name: student.name,
          universityId: require('../../public/assets/js/student-fields').displayMiuId(student.universityId, student.email),
          major: student.major || '',
          eventTitle: ctx.event.title,
          eventType: ctx.source === 'miu' ? 'University event' : 'Club event'
        };
        const filter = { clubId: ctx.clubId, itemType: 'event', eventRequestId: ctx.eventRequestId };
        const existing = await AttendanceRecord.findOne({
          ...filter,
          $or: [{ accountEventKey: `${ctx.key}:${student._id}` }, { email: student.email }]
        })
          .session(session)
          .lean();
        if (!existing)
          return {
            ...identity,
            result: 'not_checked_in',
            color: 'red',
            savedToDatabase: false,
            message: 'This student has not checked in.'
          };
        if (payload.purpose !== 'checkout')
          return {
            ...identity,
            result: 'checkin_qr',
            color: 'red',
            savedToDatabase: false,
            message: 'This is a check-in QR. Ask for the Check out QR.'
          };
        const end = await endOf(ctx, session),
          times = { attendedAt: existing.attendedAt, stayed: stayed(existing, end) };
        if (existing.checkedOutAt)
          return {
            ...identity,
            ...facts(existing),
            ...times,
            checkedOutAt: existing.checkedOutAt,
            result: 'already_checked_out',
            color: 'orange',
            savedToDatabase: false,
            message: 'Already checked out earlier. Nothing was changed.'
          };
        const checkedOutAt = new Date(clock());
        const updated = await AttendanceRecord.updateOne(
          { _id: existing._id, checkedOutAt: null },
          { $set: { checkedOutAt } },
          { session }
        );
        if (updated.matchedCount !== 1) fail(409, 'CHECKOUT_CONFLICT', 'This check-out changed at the same time. Scan the QR again.');
        await audit(actor, 'attendance_checked_out', ctx, { accountId: String(student._id) }, session);
        return {
          ...identity,
          ...facts(existing),
          attendedAt: existing.attendedAt,
          checkedOutAt,
          stayed: stayed({ ...existing, checkedOutAt }, end),
          result: 'checked_out',
          color: 'green',
          savedToDatabase: true,
          message: 'Check-out recorded successfully.'
        };
      })
    );
  }
  async function overview(ref, actor, req, res) {
    const ctx = await context.resolve(ref),
      access = await permission(ctx, actor, req, res);
    let window, checkout;
    try {
      window = await openWindow(ctx);
    } catch (error) {
      if (!error.status) throw error;
      window = { state: 'closed', message: error.message, serverNow: clock() };
    }
    try {
      await openWindow(ctx, undefined, true);
      checkout = checkoutWindow(ctx.event, clock());
    } catch (error) {
      if (!error.status) throw error;
      checkout = { state: 'unavailable', message: error.message };
    }
    const records = { clubId: ctx.clubId, itemType: 'event', eventRequestId: ctx.eventRequestId };
    const ended = await endedAt(ctx).catch(error => {
      if (!error.status) throw error;
      return 0;
    });
    return {
      ...access,
      ...window,
      ended: ended ? { at: ended, reviewed: await reviewed(ctx) } : null,
      checkoutState: checkout.state,
      checkoutMessage: checkout.message || '',
      checkoutClosesAt: checkout.closesAt || null,
      checkedOutCount: await AttendanceRecord.countDocuments({ ...records, checkedOutAt: { $ne: null } }),
      title: ctx.event.title,
      date: ctx.event.date,
      time: ctx.event.time,
      eventType: ctx.source,
      clubName: ctx.source === 'miu' ? 'Misr International University' : ctx.club?.name || '',
      registrationCapacity: ctx.event.capacity,
      settings: ctx.event.attendanceSettings || {},
      registrationCount: await EventRegistration.countDocuments(ctx.filter),
      attendanceCount: await AttendanceRecord.countDocuments({ clubId: ctx.clubId, itemType: 'event', eventRequestId: ctx.eventRequestId })
    };
  }
  async function configure(ref, actor, body) {
    return transaction(async session => {
      const ctx = await context.resolve(ref, session);
      if (!manager(ctx, actor)) fail(403, 'CAPACITY_FORBIDDEN', 'You cannot change capacity for this event.');
      const capacity = body.capacity;
      if (capacity !== null && (!Number.isSafeInteger(capacity) || capacity < 0 || capacity > 100000))
        fail(422, 'INVALID_CAPACITY', 'Capacity must be a whole number from 0 to 100,000, or unlimited.');
      if (body.cancellationEnabled !== undefined && typeof body.cancellationEnabled !== 'boolean')
        fail(422, 'INVALID_SETTINGS', 'Choose whether registration cancellation is allowed.');
      // Every event needs its end time: check-out stays open until 2 hours after it, then everyone left is checked out.
      if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(body.endTime || ''))
        fail(422, 'END_TIME_REQUIRED', 'Set the event end time. Check-out stays open until 2 hours after it.');
      const settings = {
        ...ctx.event.attendanceSettings,
        registrationCapacity: capacity,
        timeZone: body.timeZone || ctx.event.attendanceSettings?.timeZone || 'Africa/Cairo',
        endTime: body.endTime || ''
      };
      settings.cancellationEnabled =
        body.cancellationEnabled ?? ctx.event.attendanceSettings?.cancellationEnabled ?? ctx.event.cancellationEnabled ?? false;
      attendanceWindow({ ...ctx.event, attendanceSettings: settings }, clock());
      const count = await EventRegistration.countDocuments(ctx.filter).session(session);
      if (ctx.source === 'club') {
        await Club.updateOne(
          { id: ctx.clubId },
          { $set: { [`events.${ctx.eventIndex}.capacity`]: capacity, [`events.${ctx.eventIndex}.attendanceSettings`]: settings } },
          { session }
        );
        if (deps.ContentRequest)
          await deps.ContentRequest.updateOne(
            { id: ctx.eventRequestId, clubId: ctx.clubId, type: 'event' },
            { $set: { attendanceSettings: settings } },
            { session }
          );
      } else
        await UniversityContent.updateOne({ id: ctx.event.id, type: 'event' }, { $set: { attendanceSettings: settings } }, { session });
      await audit(
        actor,
        'event_capacity_updated',
        ctx,
        { capacity, registeredCount: count, timeZone: settings.timeZone, endTime: settings.endTime },
        session
      );
      return {
        savedToDatabase: true,
        capacity,
        registeredCount: count,
        full: capacity !== null && count >= capacity,
        message:
          capacity !== null && count > capacity
            ? 'Capacity saved below existing registrations. All existing registrations are preserved; new registration is closed.'
            : 'Event capacity and attendance schedule saved.'
      };
    });
  }
  return {
    context,
    issue,
    passStatus,
    scan,
    addLate,
    checkout,
    overview,
    configure,
    bindDevice,
    manager,
    permission,
    listManagedEvents,
    transaction,
    clock
  };
}
module.exports = { createReverseAttendance, createAttendanceCipher, PERIOD };
