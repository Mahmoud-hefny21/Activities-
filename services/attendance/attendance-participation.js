const { normalizeMiuId, miuIdFromEmail, MIU_ID_HINT } = require('../../public/assets/js/student-fields');
const { staffRoleAssignments } = require('../staff/staff-google-auth');
const labels = {
  attendee: 'Attendee',
  organizer: 'Organizer',
  usher: 'Usher',
  president: 'President',
  vice_president: 'Vice President',
  head: 'Head'
};
const CLUB_ROLES = ['president', 'vice_president', 'head'];
function eventRoleLabel(record) {
  const role = record?.eventParticipation?.role;
  return Object.hasOwn(labels, role) ? labels[role] : 'Attendee';
}
// Everyone who runs the event: its attendance task (organizer, usher) and the president, vice president and heads of
// its club and of the clubs that collaborate on it.
const isOrganizer = record => eventRoleLabel(record) !== labels.attendee;
// The club of an activity first, then the collaborating clubs. events: the events of that club.
const clubsRunning = ({ clubId, itemType, eventRequestId }, events) => [
  Number(clubId),
  ...(itemType === 'booth'
    ? []
    : (events || []).find(event => Number(event.requestId) === Number(eventRequestId))?.collaboratorIds || []
  ).map(Number)
];
// The part a person takes in an activity on the day they check in. It is saved with the check-in, so a later role never changes it.
async function participationRole(
  email,
  { clubId, itemType = 'event', eventRequestId },
  { Club, ClubAccount, AttendanceAssignment, AttendanceSession },
  session
) {
  const one = async (Model, filter, fields) => {
    const query = Model.findOne(filter).select(fields);
    if (session) query.session(session);
    return query.lean();
  };
  const activity = { clubId, itemType, eventRequestId };
  if (!Number(clubId))
    return (await one(
      AttendanceSession,
      { ...activity, sourceType: 'miu', active: true, assignedMemberEmail: email, assignedMemberAccepted: true },
      '_id'
    ))
      ? 'usher'
      : 'attendee';
  if (await one(AttendanceAssignment, { ...activity, memberEmail: email, status: 'accepted' }, '_id')) return 'organizer';
  const held = staffRoleAssignments(await one(ClubAccount, { email }, 'role clubId committee assignedClubIds roleAssignments')).filter(
    item => CLUB_ROLES.includes(item.role)
  );
  if (!held.length) return 'attendee';
  const running = clubsRunning(activity, (await one(Club, { id: Number(clubId) }, 'id events'))?.events);
  return CLUB_ROLES.find(role => held.some(item => item.role === role && running.includes(item.clubId))) || 'attendee';
}
// Someone who accepts the attendance task after their own check-in is an organizer from then on.
async function acceptedTask(AttendanceRecord, { clubId, itemType, eventRequestId }, email, role) {
  try {
    await AttendanceRecord.updateOne(
      { clubId, itemType, eventRequestId, email, 'eventParticipation.role': { $in: ['attendee', null] } },
      { $set: { eventParticipation: { role } } }
    );
  } catch (error) {
    console.error('Organizer role not saved:', error.code || error.name);
  }
}
async function membershipSnapshot(email, { Club, Application }, session) {
  const normalized = String(email || '')
    .trim()
    .toLowerCase();
  const rosterQuery = Club.find({ archivedAt: null, 'memberRoster.email': normalized }).select('id name memberRoster');
  const applicationQuery = Application.find({ email: normalized, status: 'accepted' }).select('clubId');
  if (session) {
    rosterQuery.session(session);
    applicationQuery.session(session);
  }
  // A transaction uses one SQL connection; do not start concurrent requests on it.
  const roster = await rosterQuery.lean();
  const applications = await applicationQuery.lean();
  const ids = [...new Set(applications.map(record => Number(record.clubId)))];
  const acceptedQuery = ids.length ? Club.find({ archivedAt: null, id: { $in: ids } }).select('id name') : null;
  if (session && acceptedQuery) acceptedQuery.session(session);
  const accepted = acceptedQuery ? await acceptedQuery.lean() : [];
  const names = [...new Set([...roster, ...accepted].map(club => club.name).filter(Boolean))];
  return { membershipStatus: names.length ? 'member' : 'non_member', memberClubNames: names };
}

// Self check-out for people who check themselves in: closes their own check-in for this activity,
// from the same device. Events also need an open check-out window (start to end + 2 hours); booths have no
// times, so they follow the booth day that the caller has already checked.
async function selfCheckOut(AttendanceRecord, activity, email, deviceHashes, event = null, AttendanceActivityClosure = null) {
  const { checkoutWindow, stayed: stayedText } = require('./event-attendance-context');
  if (event) {
    let window;
    try {
      window = checkoutWindow(event);
    } catch (error) {
      if (!error.status) throw error;
      window = { state: 'unavailable', message: error.message };
    }
    if (window.state !== 'open') return { status: 409, body: { message: window.message } };
  }
  const end = {
    endTime: event?.attendanceSettings?.endTime,
    closedAt: event && AttendanceActivityClosure ? (await AttendanceActivityClosure.findOne(activity).lean())?.endedAt : null
  };
  const record = await AttendanceRecord.findOne({ ...activity, email })
    .select('+deviceHash')
    .lean();
  if (!record) return { status: 409, body: { message: 'Check in first. There is no check-in to close.' } };
  if (record.deviceHash && !deviceHashes.includes(record.deviceHash))
    return { status: 409, body: { message: 'Check out from the same device you used to check in.' } };
  if (record.checkedOutAt)
    return {
      status: 200,
      body: {
        savedToDatabase: true,
        alreadyCheckedOut: true,
        checkedOutAt: record.checkedOutAt,
        stayed: stayedText(record, end),
        message: `You already checked out. Time at the event: ${stayedText(record, end)}.`
      }
    };
  const checkedOutAt = new Date();
  const updated = await AttendanceRecord.updateOne({ _id: record._id, email, checkedOutAt: null }, { $set: { checkedOutAt } });
  if (updated.matchedCount !== 1)
    return { status: 409, body: { message: 'Your check-out changed at the same time. Refresh to see its status.' } };
  const stayed = stayedText({ ...record, checkedOutAt }, end);
  return { status: 200, body: { savedToDatabase: true, checkedOutAt, stayed, message: `You checked out. Time at the event: ${stayed}.` } };
}

function registerUsherSelfCheckin(app, deps) {
  const {
    requireAttendanceTaskAuth,
    requireLiveDatabase,
    sameOrigin,
    AttendanceSession,
    AttendanceRecord,
    StudentAccount,
    UniversityContent,
    isActivityScheduledToday,
    isAttendanceActivityManuallyEnded,
    bindUsherDevice,
    attendanceDeviceHashes,
    cleanText
  } = deps;
  app.post('/api/miu-attendance-task/check-in', requireAttendanceTaskAuth, async (req, res) => {
    if (!sameOrigin(req)) return res.status(403).json({ message: 'Reload this page and try again.' });
    try {
      if (!requireLiveDatabase(res)) return;
      const account = req.attendanceTaskAccount,
        email = account.email.trim().toLowerCase();
      const session = await AttendanceSession.findOne({
        sourceType: 'miu',
        active: true,
        assignedMemberEmail: email,
        assignedMemberAccepted: true
      })
        .sort({ createdAt: -1 })
        .lean();
      if (!session) return res.status(403).json({ message: 'Accept your assigned usher task before recording your attendance.' });
      const checkout = req.body?.action === 'checkout';
      // "End attendance" stops check-in only; check-out keeps its window. shortcut: the day check also ends self check-out at midnight.
      if (
        !isActivityScheduledToday(session.eventDate) ||
        (!checkout && (await isAttendanceActivityManuallyEnded(0, 'event', session.eventRequestId)))
      )
        return res.status(410).json({ message: 'Attendance has ended for this MIU event.' });
      if (
        !(await UniversityContent.exists({ id: session.eventRequestId, type: 'event', date: session.eventDate, attendanceEnabled: true }))
      )
        return res.status(410).json({ message: 'This MIU event is no longer available for attendance.' });
      if (!(await bindUsherDevice(session, email, req, res)))
        return res.status(403).json({ message: 'Use the device where you first opened this usher task.' });
      if (checkout) {
        const event = await UniversityContent.findOne({ id: session.eventRequestId, type: 'event' })
          .select('date time attendanceSettings')
          .lean();
        const out = await selfCheckOut(
          AttendanceRecord,
          { clubId: 0, itemType: 'event', eventRequestId: session.eventRequestId },
          email,
          attendanceDeviceHashes(req, res),
          event || {},
          deps.AttendanceActivityClosure
        );
        return res.status(out.status).json(out.body);
      }
      const profile = await StudentAccount.findOne({ email }).select('name universityId major').lean();
      const name = cleanText(profile?.name || account.name || req.body.name, 160);
      // A saved profile ID is used only when it is valid, so a corrected ID typed on the form can still be recorded.
      const universityId =
        miuIdFromEmail(email) || normalizeMiuId(profile?.universityId) || normalizeMiuId(cleanText(req.body.universityId, 40));
      const major = cleanText(profile?.major || req.body.major, 120);
      if (!name || !universityId || !major)
        return res.status(400).json({ message: universityId ? 'Enter your full name, MIU ID and major.' : MIU_ID_HINT });
      const hashes = attendanceDeviceHashes(req, res),
        deviceHash = hashes[0];
      const activity = { clubId: 0, itemType: 'event', eventRequestId: session.eventRequestId };
      const existing = await AttendanceRecord.findOne({ ...activity, $or: [{ email }, { deviceHash: { $in: hashes } }] })
        .select('+deviceHash')
        .lean();
      if (existing && existing.email !== email)
        return res.status(409).json({ message: 'Attendance has already been recorded from this device for this event.' });
      if (existing?.deviceHash && !hashes.includes(existing.deviceHash))
        return res.status(409).json({ message: 'Your attendance for this event is tied to another device.' });
      const eventParticipation = { role: 'usher' };
      if (existing) {
        const saved = await AttendanceRecord.findOneAndUpdate(
          { _id: existing._id, email },
          { $set: { eventParticipation } },
          { new: true, runValidators: true }
        ).lean();
        if (saved?.eventParticipation?.role !== 'usher') throw new Error('Usher role not confirmed');
        return res.json({ savedToDatabase: true, alreadyRecorded: true, message: 'Your attendance is recorded as an usher.' });
      }
      const membership = await membershipSnapshot(email, deps);
      // Recheck closure immediately before writing, as with ordinary attendance.
      if (await isAttendanceActivityManuallyEnded(0, 'event', session.eventRequestId))
        return res.status(410).json({ message: 'Attendance has ended for this MIU event.' });
      const record = await AttendanceRecord.create({
        ...activity,
        sessionId: session._id,
        eventTitle: session.eventTitle,
        eventDate: session.eventDate,
        eventTime: session.eventTime,
        attendanceAudience: session.attendanceAudience || 'members',
        ...membership,
        eventParticipation,
        supervisorEmail: session.assignedSupervisorEmail || '',
        name,
        email,
        studentAccountId: profile?._id || null,
        universityId,
        major,
        deviceHash,
        attendedAt: new Date()
      });
      const saved = await AttendanceRecord.findById(record._id).select('email eventParticipation').lean();
      if (saved?.email !== email || saved?.eventParticipation?.role !== 'usher') throw new Error('Usher attendance not confirmed');
      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({ savedToDatabase: true, message: 'Your attendance was recorded as an usher.' });
    } catch (error) {
      if (error.code === 11000)
        return res.status(409).json({ message: 'This email or device already has attendance for this event. Refresh to view its status.' });
      console.error('Usher attendance failed:', error.code || error.name);
      res.status(503).json({ message: 'Your attendance could not be saved. Please try again.' });
    }
  });
}
// How the check-in was confirmed, for the attendance sheet: own device, account switch checked by ID card, or self check-in.
function checkInVerification(record) {
  const scan = record?.reverseAttendance;
  if (scan?.addedBy)
    return (scan.late ? 'No check-in. ' : '') + `Added by ${scan.addedBy}` + (scan.late ? ` ${scan.late} after the event ended` : '');
  if (scan?.verifiedSwitch)
    return 'Account switch on this device - ID card checked by staff' + (scan.verificationNote ? ` (${scan.verificationNote})` : '');
  if (scan?.scannedBy) return 'Own device - personal QR scanned by staff' + (scan.loginNote ? ` (${scan.loginNote})` : '');
  return 'Self check-in with the event QR';
}
const checkInScannedBy = record => record?.reverseAttendance?.scannedBy || '';
module.exports = {
  eventRoleLabel,
  isOrganizer,
  CLUB_ROLES,
  clubsRunning,
  participationRole,
  acceptedTask,
  checkInVerification,
  checkInScannedBy,
  membershipSnapshot,
  registerUsherSelfCheckin,
  selfCheckOut
};
