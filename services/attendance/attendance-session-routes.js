// Opening attendance, its QR, ending it, and staff checking themselves in.
const studentFields = require('../../public/assets/js/student-fields');
const persistence = require('../../database');
const crypto = require('crypto');
const { cleanText } = require('../platform/helpers');
const { activityId, findActivity } = require('../clubs/club-activity');
const {
  Club,
  Application,
  UniversityContent,
  ClubAccount,
  AttendanceSession,
  AttendanceActivityClosure,
  AttendanceRecord,
  StudentAccount
} = require('../../database/app-models');
const collaboration = require('../content/collaboration');
const { requireClubAuth } = require('../accounts/club-session');
const { requireStudentAuth } = require('../accounts/student-session');
const {
  isActivityScheduledToday,
  attendanceActivityKey,
  canManageAttendance,
  requireAttendanceSessionManager,
  isAttendanceActivityManuallyEnded,
  assignedMiuAttendanceToken,
  currentMemberAttendanceAssignment
} = require('./attendance-access');
const {
  attendanceDeviceHashes,
  attendanceTokenHash,
  bindMemberAttendanceDevice,
  attendanceQrChallenge,
  attendanceDeviceHash,
  ensureMemberAttendanceDeviceCookie
} = require('./attendance-device');
const { recordedRole } = require('../clubs/club-access');
const { requireLiveDatabase } = require('../platform/live-database');
const { notifyAttendanceWorkflow } = require('../platform/notifications');

// The signed-in president's or head's own name, MIU ID and major, from their student record (MIU ID also from the email).
async function selfCheckinProfile(account) {
  const email = cleanText(account?.email, 254).toLowerCase();
  const profile = email ? await StudentAccount.findOne({ email }).select('name universityId major').lean() : null;
  return {
    studentAccountId: profile?._id || null,
    name: cleanText(profile?.name || '', 160),
    universityId: studentFields.resolveMiuId(profile?.universityId, email) || '',
    major: cleanText(profile?.major || '', 120)
  };
}

function registerAttendanceSessions(app) {
  // Attendance sessions are backed by the database. Only a club president or an IT
  // committee head can create sessions and review the resulting attendance.
  app.get('/api/club/attendance-events', requireClubAuth, async (req, res) => {
    if (!['president', 'vice_president', 'head'].includes(req.clubAccount.role))
      return res.status(403).json({ message: 'Attendance is available to club presidents and committee heads.' });
    try {
      if (!requireLiveDatabase(res)) return;
      // Every leader, the IT committee head included, sees their own club's activities and the events it runs with other clubs.
      const shared = await collaboration.sharedEvents(Club, [req.clubAccount.clubId]);
      const filter = { id: { $in: [Number(req.clubAccount.clubId), ...shared.keys()] }, archivedAt: null };
      const records = await Club.find(filter).select('id name image events booths').sort({ name: 1 }).lean();
      const activities = records.flatMap(club =>
        ['event', 'booth'].flatMap(itemType => {
          const items = itemType === 'event' ? club.events : club.booths;
          return (Array.isArray(items) ? items : []).flatMap((item, itemIndex) => {
            const title = cleanText(item.title || item.boothName, 140);
            if (!title) return [];
            const date = cleanText(item.date || item.boothOpenDate, 80);
            if (!isActivityScheduledToday(date) || !collaboration.mayShow(shared, club.id, itemType, item.requestId)) return [];
            const eventRequestId = activityId(item, itemType, itemIndex);
            return [
              {
                clubId: club.id,
                clubName: club.name,
                logo: club.image,
                itemType,
                eventRequestId,
                title,
                attendanceAudience:
                  itemType === 'event' && ['members', 'all_students'].includes(item.attendanceAudience) ? item.attendanceAudience : '',
                date,
                time: cleanText(item.time || item.boothOpenTime, 80),
                location: cleanText(item.location || item.boothLocation, 160),
                // Another club's event: this club scans and sees the list, the owner ends attendance.
                ...(shared.has(club.id) ? { shared: true } : {})
              }
            ];
          });
        })
      );
      const closures = activities.length
        ? await AttendanceActivityClosure.find({
            $or: activities.map(({ clubId, itemType, eventRequestId }) => ({ clubId, itemType, eventRequestId }))
          })
            .select('clubId itemType eventRequestId endedAt endedByRole')
            .lean()
        : [];
      const closureMap = new Map(closures.map(entry => [attendanceActivityKey(entry), entry]));
      res.setHeader('Cache-Control', 'no-store');
      res.json(
        activities.map(activity => {
          const closure = closureMap.get(attendanceActivityKey(activity));
          return {
            ...activity,
            attendanceEnded: Boolean(closure),
            attendanceEndedAt: closure?.endedAt || null,
            attendanceEndedByRole: closure?.endedByRole || ''
          };
        })
      );
    } catch (error) {
      console.error('Attendance events could not be loaded:', error.name);
      res.status(503).json({ message: 'Could not load events right now. Please try again.' });
    }
  });

  app.post('/api/club/attendance-events/:clubId/:itemType/:eventRequestId/end', requireClubAuth, async (req, res) => {
    const account = req.clubAccount;
    const clubId = Number(req.params.clubId);
    const eventRequestId = Number(req.params.eventRequestId);
    const itemType = req.params.itemType;
    // Of the club that owns the event: its president, vice president, IT head (whatever that committee is called) or a head given Attendance.
    if (!canManageAttendance(account))
      return res.status(403).json({ message: 'Only the club president, vice president or IT head can end attendance.' });
    if (clubId !== Number(account.clubId) || !Number.isSafeInteger(eventRequestId) || !['event', 'booth'].includes(itemType)) {
      return res.status(400).json({ message: 'Choose a valid event or booth in your club.' });
    }
    try {
      if (!requireLiveDatabase(res)) return;
      const club = await Club.findOne({ id: clubId, archivedAt: null }).select('id events booths').lean();
      const selected = findActivity(club, itemType, eventRequestId);
      const eventTitle = cleanText(selected?.title || selected?.boothName, 140);
      const eventDate = cleanText(selected?.date || selected?.boothOpenDate, 80);
      if (!club || !selected || !eventTitle)
        return res.status(404).json({ message: 'This event or booth could not be found in your club.' });
      if (itemType === 'event' && selected.attendanceEnabled === false)
        return res.status(409).json({ message: 'This event was published without attendance tracking.' });
      if (!isActivityScheduledToday(eventDate))
        return res.status(409).json({ message: 'Attendance can only be ended on the event or booth day.' });
      const key = { clubId, itemType, eventRequestId };
      const endedAt = new Date();
      let alreadyEnded = false;
      try {
        const result = await AttendanceActivityClosure.updateOne(
          key,
          {
            $setOnInsert: {
              ...key,
              eventTitle,
              eventDate,
              endedByEmail: account.email,
              endedByRole: recordedRole(account.role),
              endedAt
            }
          },
          { upsert: true }
        );
        alreadyEnded = !result.upsertedCount;
      } catch (error) {
        if (error.code !== 11000) throw error;
        alreadyEnded = true;
      }
      await AttendanceSession.updateMany({ ...key, active: true }, { $set: { active: false } });
      const closure = await AttendanceActivityClosure.findOne(key).lean();
      if (!closure) throw new Error('Could not confirm attendance closure. Please try again.');
      await notifyAttendanceWorkflow(key, 'pending_supervisor', 'submitted', closure.endedAt);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ended: true, alreadyEnded, endedAt: closure.endedAt });
    } catch (error) {
      console.error('Attendance could not be ended:', error.name);
      res.status(503).json({ message: 'Attendance was not ended. Please try again.' });
    }
  });

  app.post('/api/miu/attendance-events/:eventRequestId/end', requireAttendanceSessionManager, async (req, res) => {
    const account = req.clubAccount;
    const eventRequestId = Number(req.params.eventRequestId);
    if (!['pr', 'sso', 'dean', 'miu_events', 'admin', 'software_development'].includes(account.role))
      return res
        .status(403)
        .json({
          message:
            'MIU attendance can be managed by Public Relations, Student Support Office, Dean of Student Life, the University Events team, or the global administrator.'
        });
    if (!Number.isSafeInteger(eventRequestId) || eventRequestId <= 0) return res.status(400).json({ message: 'Choose a valid MIU event.' });
    try {
      if (!requireLiveDatabase(res)) return;
      const event = await UniversityContent.findOne({ id: eventRequestId, type: 'event', attendanceEnabled: true, publishAt: null })
        .select('id title date')
        .lean();
      if (!event || !isActivityScheduledToday(event.date))
        return res.status(409).json({ message: 'Attendance can only be ended for a published MIU event on its event day.' });
      const key = { clubId: 0, itemType: 'event', eventRequestId };
      const endedAt = new Date();
      await AttendanceActivityClosure.updateOne(
        key,
        {
          $setOnInsert: {
            ...key,
            eventTitle: event.title,
            eventDate: event.date,
            endedByEmail: account.email,
            endedByRole: recordedRole(account.role),
            endedAt
          }
        },
        { upsert: true }
      );
      await AttendanceSession.updateMany({ ...key, sourceType: 'miu', active: true }, { $set: { active: false } });
      const closure = await AttendanceActivityClosure.findOne(key).lean();
      if (!closure) throw new Error('MIU attendance closure could not be confirmed.');
      await notifyAttendanceWorkflow(key, 'pending_supervisor', 'submitted', closure.endedAt);
      res.json({ ended: true, endedAt: closure.endedAt });
    } catch (error) {
      console.error('MIU attendance could not be ended:', error.name);
      res.status(503).json({ message: 'MIU attendance was not ended. Please retry.' });
    }
  });

  app.get('/api/attendance/self-profile', requireClubAuth, async (req, res) => {
    try {
      if (!requireLiveDatabase(res)) return;
      const { studentAccountId, ...own } = await selfCheckinProfile(req.clubAccount);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ...own, universityId: own.universityId ? studentFields.displayMiuId(own.universityId, req.clubAccount.email) : '' });
    } catch (error) {
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'Your profile could not be loaded.' });
    }
  });

  app.post('/api/attendance/admin-self-checkin', requireClubAuth, async (req, res) => {
    const account = req.clubAccount;
    if (!['president', 'vice_president', 'head'].includes(account.role)) {
      return res.status(403).json({ message: 'Only club presidents and committee heads can check in for themselves.' });
    }
    const clubId = Number(req.body.clubId);
    const eventRequestId = Number(req.body.eventRequestId);
    const itemType = ['event', 'booth'].includes(req.body.itemType) ? req.body.itemType : '';
    // A head who runs attendance scans everyone else but cannot scan their own QR, so they record themselves here.
    if (itemType === 'event' && !(account.role === 'head' && canManageAttendance(account)))
      return res
        .status(403)
        .json({ code: 'SUPERVISOR_SCAN_REQUIRED', message: 'Event attendance requires an authorized Faculty Advisor scan.' });
    const email = cleanText(account.email, 254).toLowerCase();
    try {
      if (!requireLiveDatabase(res)) return;
      // Name, MIU ID and major come from the person's own record, like a student's check-in; typing is only a fallback.
      const own = await selfCheckinProfile(account);
      const name = own.name || cleanText(req.body.name, 160);
      const typedId = typeof req.body.universityId === 'string' && req.body.universityId.length <= 40 ? req.body.universityId : '';
      const typedMajor = typeof req.body.major === 'string' && req.body.major.length <= 120 ? req.body.major.trim() : '';
      const universityId = own.universityId || studentFields.normalizeMiuId(typedId),
        major = own.major || typedMajor;
      const checkout = req.body.action === 'checkout'; // check-out needs no profile details, only the activity
      if (!checkout && (!universityId || !major))
        return res.status(400).json({ message: universityId ? 'Enter your major (maximum 120 characters).' : studentFields.MIU_ID_HINT });
      const ownClub = clubId === Number(account.clubId);
      if (
        !Number.isSafeInteger(clubId) ||
        (!ownClub && itemType !== 'event') ||
        !Number.isSafeInteger(eventRequestId) ||
        !itemType ||
        (!name && !checkout)
      ) {
        return res.status(400).json({ message: 'Enter your name and choose an event or booth from your club.' });
      }
      const club = await Club.findOne({ id: clubId, archivedAt: null }).select('id name events booths').lean();
      const selected = findActivity(club, itemType, eventRequestId);
      const eventTitle = cleanText(selected?.title || selected?.boothName, 140);
      const eventDate = cleanText(selected?.date || selected?.boothOpenDate, 80);
      const eventTime = cleanText(selected?.time || selected?.boothOpenTime, 80);
      if (!ownClub && !collaboration.takesPart(selected, account.clubId))
        return res.status(400).json({ message: 'Enter your name and choose an event or booth from your club.' });
      if (!club || !selected || !eventTitle)
        return res.status(404).json({ message: 'This event or booth could not be found in your club.' });
      if (itemType === 'event' && selected.attendanceEnabled === false)
        return res.status(409).json({ message: 'This event was published without attendance tracking.' });
      if (!isActivityScheduledToday(eventDate))
        return res.status(409).json({ message: 'You can check in only on the event or booth date.' });
      if (!checkout && (await isAttendanceActivityManuallyEnded(clubId, itemType, eventRequestId)))
        return res.status(409).json({ message: 'Attendance has ended for this event or booth.' });

      const deviceHashes = attendanceDeviceHashes(req, res);
      const deviceHash = deviceHashes[0];
      if (checkout) {
        const out = await require('./attendance-participation').selfCheckOut(
          AttendanceRecord,
          { clubId, itemType, eventRequestId },
          email,
          deviceHashes,
          itemType === 'event' ? selected : null,
          AttendanceActivityClosure
        );
        return res.status(out.status).json(out.body);
      }
      const existing = await AttendanceRecord.findOne({
        clubId,
        itemType,
        eventRequestId,
        $or: [{ email }, { deviceHash: { $in: deviceHashes } }]
      })
        .select('+deviceHash email')
        .lean();
      if (
        String(existing?.email || '')
          .trim()
          .toLowerCase() === email
      ) {
        if (existing.deviceHash && !deviceHashes.includes(existing.deviceHash))
          return res.status(409).json({ message: 'Your attendance for this activity is tied to another device.' });
        await AttendanceRecord.updateOne({ _id: existing._id, email }, { $set: { eventParticipation: { role: account.role } } });
        return res.json({
          savedToDatabase: true,
          alreadyRecorded: true,
          message: 'Your attendance is already recorded for this event or booth.'
        });
      }
      if (existing) return res.status(409).json({ message: 'This device already checked in here.' });
      if (await isAttendanceActivityManuallyEnded(clubId, itemType, eventRequestId))
        return res.status(409).json({ message: 'Attendance has ended for this event or booth.' });

      // Keep a database session reference for the record without opening or
      // replacing the rotating QR session used by student check-ins.
      const session = await AttendanceSession.create({
        clubId,
        itemType,
        eventRequestId,
        eventTitle,
        eventDate,
        eventTime,
        tokenHash: attendanceTokenHash(crypto.randomBytes(32).toString('base64url')),
        active: false,
        createdBy: email
      });
      try {
        const record = await AttendanceRecord.create({
          sessionId: session._id,
          clubId,
          itemType,
          eventRequestId,
          eventTitle,
          eventDate,
          eventTime,
          name,
          email,
          studentAccountId: own.studentAccountId,
          universityId,
          major,
          deviceHash,
          attendedAt: new Date(),
          eventParticipation: { role: account.role },
          attendanceAudience: selected.attendanceAudience === 'all_students' ? 'all_students' : 'members',
          ...(await require('./attendance-participation').membershipSnapshot(email, { Club, Application }))
        });
        const confirmed = await AttendanceRecord.findById(record._id).select('email clubId eventRequestId').lean();
        if (!confirmed || confirmed.email !== email || confirmed.clubId !== clubId || confirmed.eventRequestId !== eventRequestId) {
          throw new Error('Could not confirm your check-in. Please try again.');
        }
      } catch (error) {
        if (error.code === 11000) {
          await AttendanceSession.deleteOne({ _id: session._id }).catch(() => {});
          const accountRecord = await AttendanceRecord.findOne({ clubId, itemType, eventRequestId, email }).select('email').lean();
          if (error.keyPattern?.email || accountRecord) {
            return res.json({
              savedToDatabase: true,
              alreadyRecorded: true,
              message: 'Your attendance is already recorded for this event or booth.'
            });
          }
          return res.status(409).json({ message: 'This device already checked in here.' });
        }
        throw error;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({ savedToDatabase: true, message: 'Your attendance was recorded.' });
    } catch (error) {
      console.error('Club admin self check-in failed:', error.name);
      res.status(503).json({ message: 'Attendance was not saved. Please try again.' });
    }
  });

  app.post('/api/club/attendance-sessions', requireAttendanceSessionManager, async (req, res) => {
    const role = req.clubAccount.role;
    const isMiuReviewer = ['pr', 'sso', 'dean', 'miu_events', 'admin', 'software_development'].includes(role);
    const isMiuSession = Number(req.body.clubId) === 0;
    if (!(isMiuSession ? isMiuReviewer : canManageAttendance(req.clubAccount))) {
      return res.status(403).json({ message: 'Attendance tools are available to club presidents and the IT head.' });
    }
    const clubId = Number(req.body.clubId);
    const itemType = ['event', 'booth'].includes(req.body.itemType) ? req.body.itemType : 'event';
    const eventRequestId = Number(req.body.eventRequestId);
    if (!Number.isInteger(clubId) || !Number.isInteger(eventRequestId)) {
      return res.status(400).json({ message: 'Choose a valid event.' });
    }
    if (!isMiuSession && ['president', 'vice_president', 'head'].includes(role) && clubId !== Number(req.clubAccount.clubId)) {
      return res.status(403).json({ message: 'You can only create attendance QR codes for your own club.' });
    }
    if (isMiuSession && itemType !== 'event')
      return res.status(400).json({ message: 'MIU attendance is available for university events.' });
    try {
      if (!requireLiveDatabase(res)) return;
      const [club, miuEvent] = await Promise.all([
        isMiuSession ? Promise.resolve(null) : Club.findOne({ id: clubId, archivedAt: null }).select('id name events booths').lean(),
        isMiuSession
          ? UniversityContent.findOne({ id: eventRequestId, type: 'event', attendanceEnabled: true, publishAt: null })
              .select('id title date time attendanceEnabled attendanceAudience')
              .lean()
          : Promise.resolve(null)
      ]);
      const selectedEvent = !isMiuSession
        ? findActivity(club, itemType, eventRequestId)
        : miuEvent
          ? { ...miuEvent, requestId: miuEvent.id }
          : null;
      const title = cleanText(selectedEvent?.title || selectedEvent?.boothName, 140);
      if ((!club && !isMiuSession) || !selectedEvent || !title) {
        return res.status(404).json({ message: 'This published event or booth could not be found.' });
      }
      if (itemType === 'event' && selectedEvent.attendanceEnabled === false)
        return res.status(409).json({ message: 'This event was published without attendance tracking.' });
      const eventDate = cleanText(selectedEvent.date || selectedEvent.boothOpenDate, 80);
      if (!isActivityScheduledToday(eventDate)) {
        return res.status(409).json({ message: 'Attendance QR codes can only be created on the event or booth date.' });
      }
      if (await isAttendanceActivityManuallyEnded(clubId, itemType, eventRequestId)) {
        return res.status(409).json({ message: 'Attendance has ended for this event or booth.' });
      }
      const miuAssignments = isMiuSession
        ? (Array.isArray(req.body.assignments)
            ? req.body.assignments
            : [{ supervisorEmail: req.body.supervisorEmail, attendanceTakerEmail: req.body.attendanceTakerEmail }]
          ).map(assignment => ({
            supervisorEmail: cleanText(assignment?.supervisorEmail, 254).toLowerCase(),
            attendanceTakerEmail: cleanText(assignment?.attendanceTakerEmail, 254).toLowerCase()
          }))
        : [];
      let assignedSupervisorEmail = '';
      let assignedMemberEmail = '';
      const createdMiuSessionIds = [];
      if (isMiuSession) {
        if (
          !miuAssignments.length ||
          miuAssignments.length > 20 ||
          miuAssignments.some(
            assignment =>
              !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(assignment.supervisorEmail) ||
              !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(assignment.attendanceTakerEmail)
          )
        ) {
          return res.status(400).json({ message: 'Add between 1 and 20 valid Faculty Advisor and usher account pairs.' });
        }
        const usherEmails = miuAssignments.map(assignment => assignment.attendanceTakerEmail);
        if (new Set(usherEmails).size !== usherEmails.length)
          return res.status(400).json({ message: 'Each attendance usher account can be assigned only once to this event.' });
        if (miuAssignments.some(assignment => assignment.supervisorEmail === assignment.attendanceTakerEmail)) {
          return res.status(400).json({ message: 'Assign each event review and usher task to different accounts.' });
        }
        const supervisorEmails = [...new Set(miuAssignments.map(assignment => assignment.supervisorEmail))];
        const [supervisors, students, staff, existingTasks] = await Promise.all([
          ClubAccount.find({ email: { $in: supervisorEmails }, $or: [{ role: 'supervisor' }, { 'roleAssignments.role': 'supervisor' }] })
            .select('email')
            .lean(),
          StudentAccount.find({ email: { $in: usherEmails } })
            .select('email')
            .lean(),
          ClubAccount.find({ email: { $in: usherEmails } })
            .select('email')
            .lean(),
          AttendanceSession.find({ sourceType: 'miu', active: true, assignedMemberEmail: { $in: usherEmails }, eventDate })
            .select('assignedMemberEmail')
            .lean()
        ]);
        const validSupervisors = new Set(supervisors.map(account => account.email));
        if (supervisorEmails.some(email => !validSupervisors.has(email)))
          return res.status(400).json({ message: 'Every assigned reviewer must be an active Faculty Advisor account.' });
        const validUshers = new Set([...students, ...staff].map(account => account.email));
        if (usherEmails.some(email => !validUshers.has(email)))
          return res.status(400).json({ message: 'Every usher must have an existing student or staff account.' });
        if (existingTasks.length)
          return res
            .status(409)
            .json({
              message: `An assigned usher already has an active MIU attendance task today: ${existingTasks[0].assignedMemberEmail}`
            });
        assignedSupervisorEmail = miuAssignments[0].supervisorEmail;
        assignedMemberEmail = miuAssignments[0].attendanceTakerEmail;
      }
      const sessionId = new persistence.Types.ObjectId();
      const token = isMiuSession
        ? assignedMiuAttendanceToken(sessionId, assignedMemberEmail)
        : crypto.randomBytes(32).toString('base64url');
      const attendanceAudience = isMiuSession
        ? selectedEvent.attendanceAudience === 'members'
          ? 'members'
          : 'all_students'
        : itemType === 'event' && ['members', 'all_students'].includes(selectedEvent.attendanceAudience)
          ? selectedEvent.attendanceAudience
          : req.body.audience === 'all_students'
            ? 'all_students'
            : 'members';
      const sessionFields = {
        _id: sessionId,
        clubId,
        sourceType: isMiuSession ? 'miu' : 'club',
        attendanceAudience,
        assignedSupervisorEmail,
        itemType,
        eventRequestId,
        eventTitle: title,
        eventDate,
        eventTime: cleanText(selectedEvent.time || selectedEvent.boothOpenTime, 80),
        tokenHash: attendanceTokenHash(token),
        createdBy: req.clubAccount.email,
        assignedMemberEmail
      };
      let session;
      if (isMiuSession) {
        const createdSessions = [];
        try {
          for (const assignment of miuAssignments) {
            const assignedId = new persistence.Types.ObjectId();
            const assignedToken = assignedMiuAttendanceToken(assignedId, assignment.attendanceTakerEmail);
            const created = await AttendanceSession.create({
              ...sessionFields,
              _id: assignedId,
              assignedSupervisorEmail: assignment.supervisorEmail,
              assignedMemberEmail: assignment.attendanceTakerEmail,
              tokenHash: attendanceTokenHash(assignedToken)
            });
            createdMiuSessionIds.push(created._id);
            createdSessions.push(created);
          }
          const safeSessions = createdSessions.map(created => {
            const { _id, __v, tokenHash, ...safeSession } = created.toObject();
            return safeSession;
          });
          return res.status(201).json({ sessions: safeSessions, assignmentsCreated: safeSessions.length });
        } catch (error) {
          await AttendanceSession.deleteMany({ _id: { $in: createdMiuSessionIds } }).catch(() => {});
          throw error;
        }
      }
      session = await AttendanceSession.create(sessionFields);
      try {
        await AttendanceSession.updateMany(
          { clubId, itemType, eventRequestId, active: true, assignedMemberEmail: { $in: ['', null] }, _id: { $ne: session._id } },
          { $set: { active: false } }
        );
      } catch (error) {
        await AttendanceSession.deleteOne({ _id: session._id }).catch(() => {});
        throw error;
      }
      const { _id, __v, tokenHash, ...safeSession } = session.toObject();
      res.status(201).json({ session: safeSession, ...(isMiuSession ? {} : { token }) });
    } catch (error) {
      console.error('Attendance session could not be created:', error.name);
      res.status(503).json({ message: 'The QR code was not created. No attendance data was saved.' });
    }
  });

  app.post('/api/member/attendance-assignments/:id/session', requireStudentAuth, async (req, res) => {
    if (!persistence.isValidObjectId(req.params.id))
      return res.status(404).json({ message: 'This attendance assignment could not be found.' });
    try {
      if (!requireLiveDatabase(res)) return;
      const assignment = await currentMemberAttendanceAssignment(req.studentAccount.email);
      if (!assignment || String(assignment._id) !== req.params.id || assignment.status !== 'accepted') {
        return res.status(403).json({ message: 'Accept your current attendance task before opening its check-in QR.' });
      }
      const assignedDeviceHash = await bindMemberAttendanceDevice(assignment, req.studentAccount.email, req, res);
      if (!assignedDeviceHash)
        return res.status(403).json({ message: 'This attendance task is tied to the device where you accepted it.' });
      if (!isActivityScheduledToday(assignment.eventDate))
        return res.status(409).json({ message: 'The attendance QR is available only on the event or booth date.' });
      const club = await Club.findOne({ id: assignment.clubId, archivedAt: null }).select('id name events booths').lean();
      const selected = findActivity(club, assignment.itemType, assignment.eventRequestId);
      const title = cleanText(selected?.title || selected?.boothName, 140);
      const selectedDate = cleanText(selected?.date || selected?.boothOpenDate, 80);
      if (!club || !selected || !title || title !== assignment.eventTitle || !isActivityScheduledToday(selectedDate)) {
        return res.status(404).json({ message: 'The assigned event or booth is no longer available.' });
      }
      if (await isAttendanceActivityManuallyEnded(assignment.clubId, assignment.itemType, assignment.eventRequestId)) {
        return res.status(410).json({ message: 'Attendance has ended for this event or booth.' });
      }
      const token = crypto.randomBytes(32).toString('base64url');
      const session = await AttendanceSession.create({
        clubId: assignment.clubId,
        itemType: assignment.itemType,
        eventRequestId: assignment.eventRequestId,
        eventTitle: title,
        eventDate: assignment.eventDate,
        eventTime: assignment.eventTime,
        tokenHash: attendanceTokenHash(token),
        createdBy: req.studentAccount.email,
        assignedMemberEmail: String(assignment.memberEmail || '')
          .trim()
          .toLowerCase(),
        assignedDeviceHash
      });
      try {
        await AttendanceSession.updateMany(
          {
            clubId: assignment.clubId,
            itemType: assignment.itemType,
            eventRequestId: assignment.eventRequestId,
            assignedMemberEmail: String(assignment.memberEmail || '')
              .trim()
              .toLowerCase(),
            active: true,
            _id: { $ne: session._id }
          },
          { $set: { active: false } }
        );
      } catch (error) {
        await AttendanceSession.deleteOne({ _id: session._id }).catch(() => {});
        throw error;
      }
      const confirmed = await AttendanceSession.findById(session._id).lean();
      if (
        !confirmed ||
        confirmed.tokenHash !== attendanceTokenHash(token) ||
        confirmed.createdBy !== req.studentAccount.email ||
        confirmed.assignedMemberEmail !==
          String(assignment.memberEmail || '')
            .trim()
            .toLowerCase() ||
        confirmed.assignedDeviceHash !== assignedDeviceHash
      ) {
        await AttendanceSession.deleteOne({ _id: session._id }).catch(() => {});
        return res.status(503).json({ message: 'Could not start the check-in QR session. Please try again.' });
      }
      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({ token, eventTitle: title, eventDate: assignment.eventDate, itemType: assignment.itemType });
    } catch (error) {
      console.error('Delegated attendance session could not be created:', error.name);
      res.status(503).json({ message: 'The attendance QR was not saved. Please try again.' });
    }
  });

  app.post('/api/club/attendance-qr-challenge', requireAttendanceSessionManager, async (req, res) => {
    const isMiuReviewer = ['pr', 'sso', 'dean', 'miu_events', 'admin', 'software_development'].includes(req.clubAccount.role);
    if (!canManageAttendance(req.clubAccount) && !isMiuReviewer)
      return res.status(403).json({ message: 'You cannot create attendance QR codes.' });
    const token = String(req.body.token || '');
    if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return res.status(400).json({ message: 'Attendance session is invalid.' });
    try {
      if (!requireLiveDatabase(res)) return;
      const session = await AttendanceSession.findOne({ tokenHash: attendanceTokenHash(token), active: true })
        .select('clubId sourceType itemType eventRequestId eventDate')
        .lean();
      if (!session) return res.status(404).json({ message: 'This attendance session has expired.' });
      if (req.clubAccount.role === 'miu_events' && session.sourceType !== 'miu')
        return res.status(403).json({ message: 'University Events accounts can only create QR codes for university events.' });
      if (!isActivityScheduledToday(session.eventDate))
        return res.status(410).json({ message: 'This attendance QR has expired because the event day is over.' });
      if (await isAttendanceActivityManuallyEnded(session.clubId, session.itemType || 'event', session.eventRequestId)) {
        return res.status(410).json({ message: 'Attendance has ended for this event or booth.' });
      }
      if (session.sourceType === 'miu' && !isMiuReviewer)
        return res
          .status(403)
          .json({
            message:
              'Only Public Relations, Student Support Office, Dean of Student Life, or the global administrator may manage an MIU attendance session.'
          });
      if (session.sourceType !== 'miu' && isMiuReviewer)
        return res.status(403).json({ message: 'This account can only manage MIU attendance sessions.' });
      if (
        ['president', 'vice_president', 'head'].includes(req.clubAccount.role) &&
        Number(session.clubId) !== Number(req.clubAccount.clubId)
      ) {
        return res.status(403).json({ message: 'You can only create QR codes for your own club.' });
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json(attendanceQrChallenge(token));
    } catch (error) {
      console.error('Attendance QR challenge could not be created:', error.name);
      res.status(503).json({ message: 'A fresh attendance QR code could not be created.' });
    }
  });

  app.post('/api/member/attendance-qr-challenge', requireStudentAuth, async (req, res) => {
    const token = String(req.body.token || '');
    if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return res.status(400).json({ message: 'Attendance session is invalid.' });
    try {
      if (!requireLiveDatabase(res)) return;
      const session = await AttendanceSession.findOne({ tokenHash: attendanceTokenHash(token), active: true })
        .select(
          'clubId sourceType itemType eventRequestId eventDate createdBy assignedMemberEmail assignedDeviceHash assignedMemberAccepted'
        )
        .lean();
      const assignedMiuUsher =
        session?.sourceType === 'miu' &&
        session.assignedMemberEmail === req.studentAccount.email &&
        session.assignedMemberAccepted === true;
      if (
        !session ||
        (session.createdBy !== req.studentAccount.email && !assignedMiuUsher) ||
        !isActivityScheduledToday(session.eventDate)
      ) {
        return res.status(403).json({ message: 'This QR session is no longer available to your account.' });
      }
      if (await isAttendanceActivityManuallyEnded(session.clubId, session.itemType || 'event', session.eventRequestId)) {
        return res.status(410).json({ message: 'Attendance has ended for this event or booth.' });
      }
      const assignment = assignedMiuUsher ? null : await currentMemberAttendanceAssignment(req.studentAccount.email);
      const memberDeviceHash = attendanceDeviceHash(ensureMemberAttendanceDeviceCookie(req, res));
      const memberHashMatches = session.assignedDeviceHash && session.assignedDeviceHash === memberDeviceHash;
      if (assignedMiuUsher) {
        if (session.assignedDeviceHash && !memberHashMatches)
          return res.status(403).json({ message: 'This attendance task is tied to the device where you accepted it.' });
        if (!session.assignedDeviceHash) {
          const updated = await AttendanceSession.updateOne(
            { _id: session._id, assignedMemberEmail: req.studentAccount.email, assignedMemberAccepted: true, assignedDeviceHash: '' },
            { $set: { assignedDeviceHash: memberDeviceHash } }
          );
          if (!updated.modifiedCount && !memberHashMatches)
            return res.status(403).json({ message: 'This attendance task has already been opened on another device.' });
        }
      } else if (
        !assignment ||
        assignment.status !== 'accepted' ||
        assignment.clubId !== session.clubId ||
        assignment.itemType !== session.itemType ||
        assignment.eventRequestId !== session.eventRequestId ||
        String(session.assignedMemberEmail || session.createdBy)
          .trim()
          .toLowerCase() !==
          String(req.studentAccount.email || '')
            .trim()
            .toLowerCase() ||
        !memberHashMatches ||
        session.assignedDeviceHash !== assignment.checkInDeviceHash
      ) {
        return res.status(403).json({ message: 'This account no longer has this attendance assignment.' });
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json(attendanceQrChallenge(token));
    } catch (error) {
      console.error('Member attendance QR challenge could not be created:', error.name);
      res.status(503).json({ message: 'A fresh attendance QR code could not be created.' });
    }
  });

  app.post('/api/member/attendance-assignments/:id/check-in', requireStudentAuth, async (req, res) => {
    if (!persistence.isValidObjectId(req.params.id))
      return res.status(404).json({ message: 'This attendance assignment could not be found.' });
    const email = String(req.studentAccount.email || '')
      .trim()
      .toLowerCase();
    try {
      if (!requireLiveDatabase(res)) return;
      const assignment = await currentMemberAttendanceAssignment(email);
      if (!assignment || String(assignment._id) !== req.params.id || assignment.status !== 'accepted') {
        return res.status(403).json({ message: 'Only the member who accepted this attendance task can check in.' });
      }
      // The accepted organizer records only their own attendance, from the device bound to this task.
      if (!isActivityScheduledToday(assignment.eventDate))
        return res.status(409).json({ message: 'You can check in only on the event or booth date.' });
      if (
        req.body?.action !== 'checkout' &&
        (await isAttendanceActivityManuallyEnded(assignment.clubId, assignment.itemType, assignment.eventRequestId))
      ) {
        return res.status(410).json({ message: 'Attendance has ended for this event or booth.' });
      }

      const assignedDeviceHash = await bindMemberAttendanceDevice(assignment, email, req, res);
      if (!assignedDeviceHash)
        return res.status(403).json({ message: 'This attendance task is tied to the device where you accepted it.' });
      // A member of a collaborating club, assigned by the Primary Organizer, belongs to that club, not the event's owner.
      const memberClubId = Number(assignment.memberClub?.clubId) || assignment.clubId;
      const [club, memberClub, acceptedApplication] = await Promise.all([
        Club.findOne({ id: assignment.clubId, archivedAt: null }).select('id name memberRoster events booths').lean(),
        memberClubId === assignment.clubId ? null : Club.findOne({ id: memberClubId, archivedAt: null }).select('id memberRoster').lean(),
        Application.findOne({ clubId: memberClubId, status: 'accepted', email }).select('id universityId major studentName').lean()
      ]);
      const rosterMember = ((memberClub || club)?.memberRoster || []).find(
        member =>
          String(member.email || '')
            .trim()
            .toLowerCase() === email
      );
      if (!club || (!rosterMember && !acceptedApplication)) {
        return res.status(403).json({ message: 'Attendance is for members of this club only.' });
      }
      const selected = findActivity(club, assignment.itemType, assignment.eventRequestId);
      const eventTitle = cleanText(selected?.title || selected?.boothName, 140);
      const eventDate = cleanText(selected?.date || selected?.boothOpenDate, 80);
      if (!selected || eventTitle !== assignment.eventTitle || !isActivityScheduledToday(eventDate)) {
        return res.status(404).json({ message: 'The assigned event or booth is no longer available.' });
      }
      if (memberClubId !== assignment.clubId && !(selected.collaboratorIds || []).map(Number).includes(memberClubId)) {
        return res.status(403).json({ message: 'Your club is no longer a collaborator on this event.' });
      }
      if (assignment.itemType === 'event' && selected.attendanceEnabled === false)
        return res.status(409).json({ message: 'This event was published without attendance tracking.' });
      const deviceHashes = attendanceDeviceHashes(req, res);
      const recordDeviceHash = deviceHashes[0];
      if (req.body?.action === 'checkout') {
        // shortcut: the event-day check above also ends self check-out at midnight, even if end + 2 h runs later; revisit if events end near midnight.
        const out = await require('./attendance-participation').selfCheckOut(
          AttendanceRecord,
          { clubId: assignment.clubId, itemType: assignment.itemType, eventRequestId: assignment.eventRequestId },
          email,
          deviceHashes,
          assignment.itemType === 'event' ? selected : null,
          AttendanceActivityClosure
        );
        return res.status(out.status).json(out.body);
      }
      const existing = await AttendanceRecord.findOne({
        clubId: assignment.clubId,
        itemType: assignment.itemType,
        eventRequestId: assignment.eventRequestId,
        $or: [{ email }, { deviceHash: { $in: deviceHashes } }]
      })
        .select('+deviceHash email')
        .lean();
      if (existing?.email === email) {
        if (existing.deviceHash && !deviceHashes.includes(existing.deviceHash))
          return res.status(409).json({ message: 'Your attendance for this activity is tied to another device.' });
        await AttendanceRecord.updateOne({ _id: existing._id, email }, { $set: { eventParticipation: { role: 'organizer' } } });
        return res.json({
          savedToDatabase: true,
          alreadyRecorded: true,
          message: 'Your attendance is already recorded for this event or booth.'
        });
      }
      if (existing) return res.status(409).json({ message: 'This device already checked in here.' });
      if (await isAttendanceActivityManuallyEnded(assignment.clubId, assignment.itemType, assignment.eventRequestId)) {
        return res.status(410).json({ message: 'Attendance has ended for this event or booth.' });
      }

      const session = await AttendanceSession.create({
        clubId: assignment.clubId,
        itemType: assignment.itemType,
        eventRequestId: assignment.eventRequestId,
        eventTitle,
        eventDate: assignment.eventDate,
        eventTime: assignment.eventTime,
        tokenHash: attendanceTokenHash(crypto.randomBytes(32).toString('base64url')),
        active: false,
        createdBy: email,
        assignedMemberEmail: email,
        assignedDeviceHash
      });
      try {
        const record = await AttendanceRecord.create({
          sessionId: session._id,
          clubId: assignment.clubId,
          itemType: assignment.itemType,
          eventRequestId: assignment.eventRequestId,
          eventTitle,
          eventDate: assignment.eventDate,
          eventTime: assignment.eventTime,
          name: cleanText(req.studentAccount.name || rosterMember?.name || assignment.memberName, 160),
          universityId: studentFields.displayMiuId(
            cleanText(req.studentAccount.universityId || acceptedApplication?.universityId, 40),
            email
          ),
          major: cleanText(req.studentAccount.major || acceptedApplication?.major, 120),
          email,
          studentAccountId: req.studentAccount._id,
          deviceHash: recordDeviceHash,
          attendedAt: new Date(),
          eventParticipation: { role: 'organizer' },
          attendanceAudience: selected.attendanceAudience === 'all_students' ? 'all_students' : 'members',
          ...(await require('./attendance-participation').membershipSnapshot(email, { Club, Application }))
        });
        const confirmed = await AttendanceRecord.findById(record._id).select('email clubId itemType eventRequestId').lean();
        if (
          !confirmed ||
          confirmed.email !== email ||
          confirmed.clubId !== assignment.clubId ||
          confirmed.itemType !== assignment.itemType ||
          confirmed.eventRequestId !== assignment.eventRequestId
        ) {
          throw new Error('Could not confirm your check-in. Please try again.');
        }
      } catch (error) {
        await AttendanceSession.deleteOne({ _id: session._id }).catch(() => {});
        if (error.code === 11000)
          return res
            .status(409)
            .json({
              message: error.keyPattern?.deviceHash
                ? 'This device already checked in here.'
                : 'Your attendance is already recorded for this event or booth.'
            });
        throw error;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({ savedToDatabase: true, message: 'Your attendance was recorded from your assigned MIU account.' });
    } catch (error) {
      console.error('Member self check-in failed:', error.name);
      res.status(503).json({ message: 'Attendance was not saved. Please try again.' });
    }
  });
}

module.exports = { registerAttendanceSessions };
