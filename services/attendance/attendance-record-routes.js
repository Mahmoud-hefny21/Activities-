// Checking in, and the lists of who came or registered.
const studentFields = require('../../public/assets/js/student-fields');
const { cleanText } = require('../platform/helpers');
const { activityId } = require('../clubs/club-activity');
const {
  Club,
  Application,
  UniversityContent,
  ClubAccount,
  EventRegistration,
  AttendanceSession,
  AttendanceActivityClosure,
  AttendanceAssignment,
  AttendanceRecord
} = require('../../database/app-models');
const headPermissions = require('../clubs/head-permissions');
const { withCheckout } = require('./event-attendance-context');
const collaboration = require('../content/collaboration');
const { requireClubAuth } = require('../accounts/club-session');
const { requireStudentAuth } = require('../accounts/student-session');
const {
  attendanceClosureMapFor,
  attendanceActivityKey,
  isAttendanceActivityEnded,
  isActivityScheduledToday,
  isAttendanceActivityManuallyEnded,
  canManageAttendance
} = require('./attendance-access');
const {
  attendanceTokenHash,
  hasAttendanceScanProof,
  isCurrentAttendanceQrChallenge,
  ensureAttendanceDeviceCookie,
  setAttendanceScanProofCookie,
  clearAttendanceScanProofCookie,
  attendanceDeviceId,
  attendanceDeviceHash,
  attendanceDeviceHashes,
  bindUsherDevice,
  bindMemberAttendanceDevice
} = require('./attendance-device');
const { isClubOwner } = require('../clubs/club-access');
const { requireLiveDatabase } = require('../platform/live-database');

function requireInstitutionAttendanceHistory(req, res) {
  if (!['pr', 'sso', 'dean'].includes(req.clubAccount?.role)) {
    res
      .status(403)
      .json({ message: 'Attendance history is available to Public Relations, Student Support Office, and Dean of Student Life accounts.' });
    return false;
  }
  return true;
}

function registerAttendanceRecords(app) {
  app.get('/api/club/attendance-records', requireClubAuth, async (req, res) => {
    if (!['president', 'vice_president', 'head'].includes(req.clubAccount.role)) {
      return res.status(403).json({ message: 'Attendance history is available to club presidents and committee heads.' });
    }
    try {
      if (!requireLiveDatabase(res)) return;
      // Attendance history stays inside the leader's own club (an IT committee head no longer sees other clubs), with the
      // events it runs together with other clubs: every club that accepted reads the same list.
      const shared = await collaboration.sharedEvents(Club, [req.clubAccount.clubId]);
      const filter = {
        $or: [
          { clubId: req.clubAccount.clubId },
          ...[...shared].map(([clubId, ids]) => ({ clubId, itemType: 'event', eventRequestId: { $in: [...ids] } }))
        ]
      };
      const records = await AttendanceRecord.find(filter).sort({ attendedAt: -1 }).lean();
      const clubIds = [...new Set(records.map(record => record.clubId))];
      const clubsById = new Map(
        (
          await Club.find({ id: { $in: clubIds } })
            .select('id name')
            .lean()
        ).map(club => [club.id, club.name])
      );
      const closureMap = await attendanceClosureMapFor(records);
      const withStay = await withCheckout(records, { Club, UniversityContent, AttendanceActivityClosure });
      res.setHeader('Cache-Control', 'no-store');
      res.json(
        withStay.map(({ _id, __v, ...record }) => {
          const closure = closureMap.get(attendanceActivityKey(record));
          return {
            ...record,
            clubName: clubsById.get(record.clubId) || '',
            attendanceEnded: isAttendanceActivityEnded(record.eventDate) || Boolean(closure),
            attendanceEndedAt: closure?.endedAt || null
          };
        })
      );
    } catch (error) {
      console.error('Attendance records could not be loaded:', error.name);
      res.status(503).json({ message: 'Could not load attendance records right now. Please try again.' });
    }
  });

  app.get('/api/committee/attendance-overview', requireClubAuth, async (req, res) => {
    if (!requireInstitutionAttendanceHistory(req, res)) return;
    try {
      if (!requireLiveDatabase(res)) return;
      const [clubs, attendanceRecords] = await Promise.all([
        Club.find({}).select('id name events booths').sort({ name: 1 }).lean(),
        AttendanceRecord.find({}).select('clubId itemType eventRequestId eventTitle eventDate eventTime').sort({ attendedAt: -1 }).lean()
      ]);
      const clubsById = new Map(clubs.map(club => [Number(club.id), club]));
      const activitiesByKey = new Map();
      clubs.forEach(club => {
        ['event', 'booth'].forEach(itemType => {
          const items = itemType === 'event' ? club.events : club.booths;
          (Array.isArray(items) ? items : []).forEach((item, itemIndex) => {
            const title = cleanText(item.title || item.boothName, 140);
            if (!title) return;
            const eventRequestId = activityId(item, itemType, itemIndex);
            const key = `${club.id}:${itemType}:${eventRequestId}`;
            activitiesByKey.set(key, {
              clubId: club.id,
              clubName: club.name,
              itemType,
              eventRequestId,
              title,
              date: cleanText(item.date || item.boothOpenDate, 80),
              time: cleanText(item.time || item.boothOpenTime, 80)
            });
          });
        });
      });
      attendanceRecords.forEach(record => {
        const itemType = record.itemType === 'booth' ? 'booth' : 'event';
        const key = `${record.clubId}:${itemType}:${record.eventRequestId}`;
        if (!activitiesByKey.has(key)) {
          activitiesByKey.set(key, {
            clubId: record.clubId,
            clubName: Number(record.clubId) === 0 ? 'MIU events' : clubsById.get(Number(record.clubId))?.name || `Club ${record.clubId}`,
            itemType,
            eventRequestId: record.eventRequestId,
            title: record.eventTitle || '(Archived activity)',
            date: record.eventDate || '',
            time: record.eventTime || ''
          });
        }
      });
      const knownClubIds = new Set(clubs.map(club => Number(club.id)));
      attendanceRecords.forEach(record => {
        if (!knownClubIds.has(Number(record.clubId))) {
          clubsById.set(Number(record.clubId), {
            id: record.clubId,
            name: Number(record.clubId) === 0 ? 'MIU events' : `Club ${record.clubId}`
          });
          knownClubIds.add(Number(record.clubId));
        }
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        clubs: [...clubsById.values()].map(({ id, name }) => ({ id, name })).sort((left, right) => left.name.localeCompare(right.name)),
        activities: [...activitiesByKey.values()].sort(
          (left, right) => left.clubName.localeCompare(right.clubName) || left.title.localeCompare(right.title)
        )
      });
    } catch (error) {
      console.error('Committee attendance filters could not be loaded:', error.name);
      res.status(503).json({ message: 'Could not load attendance filters right now. Please try again.' });
    }
  });

  app.get('/api/committee/attendance-records', requireClubAuth, async (req, res) => {
    if (!requireInstitutionAttendanceHistory(req, res)) return;
    const query = {};
    if (req.query.clubId && req.query.clubId !== 'all') {
      const clubId = Number(req.query.clubId);
      if (!Number.isSafeInteger(clubId)) return res.status(400).json({ message: 'Choose a valid club.' });
      query.clubId = clubId;
    }
    if (req.query.itemType && req.query.itemType !== 'all') {
      if (!['event', 'booth'].includes(req.query.itemType)) return res.status(400).json({ message: 'Choose an event or booth.' });
      query.itemType = req.query.itemType;
    }
    if (req.query.eventRequestId && req.query.eventRequestId !== 'all') {
      const eventRequestId = Number(req.query.eventRequestId);
      if (!Number.isSafeInteger(eventRequestId) || !query.itemType) return res.status(400).json({ message: 'Choose a valid activity.' });
      query.eventRequestId = eventRequestId;
    }
    try {
      if (!requireLiveDatabase(res)) return;
      const records = await AttendanceRecord.find(query).sort({ attendedAt: -1 }).lean();
      const clubIds = [...new Set(records.map(record => Number(record.clubId)))];
      const clubsById = new Map(
        (
          await Club.find({ id: { $in: clubIds.filter(id => id > 0) } })
            .select('id name image')
            .lean()
        ).map(club => [Number(club.id), club])
      );
      const closureMap = await attendanceClosureMapFor(records);
      const withStay = await withCheckout(records, { Club, UniversityContent, AttendanceActivityClosure });
      res.setHeader('Cache-Control', 'no-store');
      res.json(
        withStay.map(({ _id, __v, ...record }) => {
          const closure = closureMap.get(attendanceActivityKey(record));
          return {
            ...record,
            attendanceEnded: isAttendanceActivityEnded(record.eventDate) || Boolean(closure),
            attendanceEndedAt: closure?.endedAt || null,
            clubName: Number(record.clubId) === 0 ? 'MIU events' : clubsById.get(Number(record.clubId))?.name || `Club ${record.clubId}`,
            clubImage: clubsById.get(Number(record.clubId))?.image || ''
          };
        })
      );
    } catch (error) {
      console.error('Committee attendance records could not be loaded:', error.name);
      res.status(503).json({ message: 'Could not load attendance records right now. Please try again.' });
    }
  });

  app.get('/api/attendance/:token', async (req, res) => {
    const token = String(req.params.token || '');
    if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return res.status(404).json({ message: 'This attendance QR code is invalid or expired.' });
    try {
      if (!requireLiveDatabase(res)) return;
      const session = await AttendanceSession.findOne({ tokenHash: attendanceTokenHash(token), active: true }).lean();
      if (!session) return res.status(404).json({ message: 'This attendance QR code is invalid or expired.' });
      if (session.itemType !== 'booth')
        return res
          .status(403)
          .json({
            code: 'SUPERVISOR_SCAN_REQUIRED',
            message: 'Display your personal event QR for an authorized Faculty Advisor to scan.',
            qrUrl: '/pages/attendance-qr.html'
          });
      if (!isActivityScheduledToday(session.eventDate))
        return res.status(410).json({ message: 'This attendance QR code expired when the event day ended.' });
      // "End attendance" stops check-in only: the page then offers check-out alone.
      const attendanceEnded = await isAttendanceActivityManuallyEnded(session.clubId, session.itemType || 'event', session.eventRequestId);
      const hasProof = hasAttendanceScanProof(req, session._id);
      if (!hasProof && !isCurrentAttendanceQrChallenge(token, req.query.code)) {
        return res.status(410).json({ message: 'This QR code has changed. Scan the current code shown by the club.' });
      }
      const club = session.sourceType === 'miu' ? { name: 'MIU events' } : await Club.findOne({ id: session.clubId }).select('name').lean();
      res.setHeader('Cache-Control', 'no-store');
      ensureAttendanceDeviceCookie(req, res);
      if (!hasProof) setAttendanceScanProofCookie(req, res, session._id);
      res.json({
        clubName: club?.name || '',
        itemType: session.itemType || 'event',
        eventTitle: session.eventTitle,
        eventDate: session.eventDate || '',
        eventTime: session.eventTime || '',
        attendanceAudience: session.attendanceAudience || 'members',
        attendanceEnded
      });
    } catch (error) {
      console.error('Attendance QR could not be checked:', error.name);
      res.status(503).json({ message: 'Attendance is temporarily unavailable.' });
    }
  });

  app.post('/api/attendance/:token', requireStudentAuth, async (req, res) => {
    const token = String(req.params.token || '');
    // Identity always comes from the signed, verified student session. Never
    // trust a name or email supplied by the browser for an attendance record.
    const name = req.studentAccount.name;
    const email = req.studentAccount.email;
    const normalizedEmail = String(email || '')
      .trim()
      .toLowerCase();
    let session;
    const note = cleanText(req.body.note, 500);
    if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return res.status(404).json({ message: 'This attendance QR code is invalid or expired.' });
    try {
      if (!requireLiveDatabase(res)) return;
      session = await AttendanceSession.findOne({ tokenHash: attendanceTokenHash(token), active: true }).lean();
      if (!session) return res.status(404).json({ message: 'This attendance QR code is invalid or expired.' });
      if (session.itemType !== 'booth')
        return res
          .status(403)
          .json({
            code: 'SUPERVISOR_SCAN_REQUIRED',
            message: 'Display your personal event QR for an authorized Faculty Advisor to scan.',
            qrUrl: '/pages/attendance-qr.html'
          });
      if (!isActivityScheduledToday(session.eventDate))
        return res.status(410).json({ message: 'Attendance is closed because the event day is over.' });
      if (
        req.body?.action !== 'checkout' &&
        (await isAttendanceActivityManuallyEnded(session.clubId, session.itemType || 'event', session.eventRequestId))
      ) {
        clearAttendanceScanProofCookie(req, res);
        return res.status(410).json({ message: 'Attendance has ended for this event or booth.' });
      }
      const isMiuSession = session.sourceType === 'miu';
      const isAllStudents = session.attendanceAudience === 'all_students';
      const [activityClub, acceptedApplication, memberClubs, acceptedMemberships] = await Promise.all([
        session.clubId > 0
          ? Club.findOne({ id: session.clubId, archivedAt: null }).select('name memberRoster').lean()
          : Promise.resolve(null),
        session.clubId > 0
          ? Application.findOne({ clubId: session.clubId, status: 'accepted', email: normalizedEmail }).select('_id').lean()
          : Promise.resolve(null),
        isAllStudents || isMiuSession
          ? Club.find({ archivedAt: null, 'memberRoster.email': normalizedEmail }).select('name memberRoster').lean()
          : Promise.resolve([]),
        isAllStudents || isMiuSession
          ? Application.find({ email: normalizedEmail, status: 'accepted' }).select('clubId').lean()
          : Promise.resolve([])
      ]);
      const isRosterMember = (activityClub?.memberRoster || []).some(
        member =>
          String(member.email || '')
            .trim()
            .toLowerCase() === normalizedEmail
      );
      const isAnyClubMember = isRosterMember || Boolean(acceptedApplication) || memberClubs.length > 0 || acceptedMemberships.length > 0;
      if (!isAllStudents && !(isMiuSession ? isAnyClubMember : activityClub && isAnyClubMember)) {
        return res
          .status(403)
          .json({ message: isMiuSession ? 'Only members of an MIU club can attend.' : 'Only members of this club can attend.' });
      }
      if (isMiuSession) {
        const published = await UniversityContent.exists({
          id: session.eventRequestId,
          type: 'event',
          attendanceEnabled: true,
          date: session.eventDate
        });
        if (!published) return res.status(410).json({ message: 'This MIU event is no longer published for attendance.' });
      }
      if (!hasAttendanceScanProof(req, session._id)) {
        return res.status(410).json({ message: 'Scan the current QR code to confirm attendance.' });
      }
      const deviceId = attendanceDeviceId(req);
      if (!deviceId) return res.status(403).json({ message: 'Reopen the current QR code on this device, then try again.' });
      const itemType = session.itemType || 'event';
      const deviceHash = attendanceDeviceHash(deviceId);
      const deviceHashes = attendanceDeviceHashes(req, res);
      // Check out with the booth QR: needs the same current-QR proof and device as the check-in.
      if (req.body?.action === 'checkout') {
        const out = await require('./attendance-participation').selfCheckOut(
          AttendanceRecord,
          { clubId: session.clubId, itemType, eventRequestId: session.eventRequestId },
          normalizedEmail,
          deviceHashes
        );
        clearAttendanceScanProofCookie(req, res);
        return res.status(out.status).json(out.body);
      }
      let eventParticipation = {
        role: await require('./attendance-participation').participationRole(
          email,
          { clubId: session.clubId, itemType, eventRequestId: session.eventRequestId },
          { Club, ClubAccount, AttendanceAssignment, AttendanceSession }
        )
      };
      const ownTask = isMiuSession
        ? await AttendanceSession.findOne({
            sourceType: 'miu',
            active: true,
            eventRequestId: session.eventRequestId,
            assignedMemberEmail: email,
            assignedMemberAccepted: true
          }).lean()
        : await AttendanceAssignment.findOne({
            clubId: session.clubId,
            itemType,
            eventRequestId: session.eventRequestId,
            memberEmail: email,
            status: 'accepted'
          }).lean();
      if (ownTask) {
        const bound = isMiuSession
          ? await bindUsherDevice(ownTask, email, req, res)
          : await bindMemberAttendanceDevice(ownTask, email, req, res);
        if (!bound) return res.status(403).json({ message: 'Use the device assigned to your attendance task.' });
        eventParticipation = { role: isMiuSession ? 'usher' : 'organizer' };
      }
      const existing = await AttendanceRecord.findOne({
        clubId: session.clubId,
        itemType,
        eventRequestId: session.eventRequestId,
        $or: [{ email }, { deviceHash: { $in: deviceHashes } }]
      })
        .select('+deviceHash')
        .lean();
      if (existing) {
        clearAttendanceScanProofCookie(req, res);
        if (existing.email === email) {
          if (ownTask) await AttendanceRecord.updateOne({ _id: existing._id, email }, { $set: { eventParticipation } });
          return res.json({ alreadyRecorded: true, message: 'You are already checked in for this event or booth.' });
        }
        return res.status(409).json({ message: 'Attendance has already been recorded from this device for this event.' });
      }
      if (await isAttendanceActivityManuallyEnded(session.clubId, itemType, session.eventRequestId)) {
        clearAttendanceScanProofCookie(req, res);
        return res.status(410).json({ message: 'Attendance has ended for this event or booth.' });
      }
      const memberClubIds = new Set(acceptedMemberships.map(membership => Number(membership.clubId)));
      const memberClubNames = memberClubs
        .filter(club =>
          (club.memberRoster || []).some(
            member =>
              String(member.email || '')
                .trim()
                .toLowerCase() === normalizedEmail
          )
        )
        .map(club => cleanText(club.name, 100));
      if (memberClubIds.size) {
        const acceptedClubs = await Club.find({ id: { $in: [...memberClubIds] }, archivedAt: null })
          .select('name')
          .lean();
        acceptedClubs.forEach(memberClub => {
          if (!memberClubNames.includes(memberClub.name)) memberClubNames.push(cleanText(memberClub.name, 100));
        });
      }
      if ((isRosterMember || acceptedApplication) && activityClub?.name) memberClubNames.push(activityClub.name);
      const uniqueMemberClubNames = [...new Set(memberClubNames)];
      const attendanceRecord = new AttendanceRecord({
        studentAccountId: req.studentAccount._id,
        universityId: studentFields.displayMiuId(cleanText(req.studentAccount.universityId, 40), req.studentAccount.email),
        major: cleanText(req.studentAccount.major, 120),
        attendanceAudience: isAllStudents ? 'all_students' : 'members',
        membershipStatus: uniqueMemberClubNames.length ? 'member' : 'non_member',
        memberClubNames: uniqueMemberClubNames,
        eventParticipation,
        supervisorEmail: cleanText(session.assignedSupervisorEmail, 254).toLowerCase(),
        sessionId: session._id,
        clubId: session.clubId,
        itemType,
        eventRequestId: session.eventRequestId,
        eventTitle: session.eventTitle,
        eventDate: session.eventDate || '',
        eventTime: session.eventTime || '',
        name,
        email,
        deviceHash,
        note,
        attendedAt: new Date()
      });
      await attendanceRecord.save();
      const savedRecord = await AttendanceRecord.findById(attendanceRecord._id).select('clubId itemType eventRequestId email').lean();
      if (
        !savedRecord ||
        savedRecord.clubId !== session.clubId ||
        savedRecord.itemType !== itemType ||
        savedRecord.eventRequestId !== session.eventRequestId ||
        savedRecord.email !== email
      ) {
        return res.status(503).json({ message: 'Not confirmed. Check your status before retrying.' });
      }
      clearAttendanceScanProofCookie(req, res);
      res.status(201).json({ savedToDatabase: true, message: 'Your attendance was recorded.' });
    } catch (error) {
      if (error.code === 11000) {
        clearAttendanceScanProofCookie(req, res);
        const accountRecord = await AttendanceRecord.findOne({
          clubId: session.clubId,
          itemType: session.itemType || 'event',
          eventRequestId: session.eventRequestId,
          email: normalizedEmail
        })
          .select('email')
          .lean();
        if (error.keyPattern?.email || accountRecord)
          return res.json({ alreadyRecorded: true, message: 'You are already checked in for this event or booth.' });
        return res.status(409).json({ message: 'Attendance has already been recorded from this device for this event.' });
      }
      console.error('Attendance was not saved:', error.name);
      res.status(503).json({ message: 'Attendance was not saved. Please try again.' });
    }
  });

  // Club admins can view their event registrations.
  app.get('/api/club/event-registrations', requireClubAuth, async (req, res) => {
    // Registrations for the club's events are the president's and vice president's, not a committee's.
    if (!isClubOwner(req.clubAccount) && !headPermissions.headCan(req.clubAccount, 'events')) {
      return res.status(403).json({ message: 'Only the club president and vice president can view registrations.' });
    }
    try {
      if (!requireLiveDatabase(res)) return;
      // The club's own events, and the ones it runs together with other clubs: those have one list for all of them.
      const ownId = Number(req.clubAccount.clubId),
        shared = await collaboration.sharedEvents(Club, [ownId]);
      const ids = [ownId, ...shared.keys()];
      const [clubs, records] = await Promise.all([
        Club.find({ id: { $in: ids }, archivedAt: null })
          .select('id name events')
          .lean(),
        EventRegistration.find({ clubId: { $in: ids } })
          .sort({ createdAt: -1 })
          .lean()
      ]);
      if (!clubs.some(club => club.id === ownId)) return res.status(404).json({ message: 'Club not found.' });
      clubs.sort((a, b) => Number(b.id === ownId) - Number(a.id === ownId));
      const { eventsFor } = require('../reports/event-reports');
      const eventsOf = (club, keyedEvents = eventsFor(club)) =>
        (Array.isArray(club.events) ? club.events : []).flatMap((event, eventIndex) => {
          const title = cleanText(event?.title, 140);
          if (!title || !collaboration.mayShow(shared, club.id, 'event', event.requestId)) return [];
          const requestId = Number(event.requestId) > 0 ? Number(event.requestId) : null;
          const keyed = keyedEvents[eventIndex];
          const registrations = records.filter(
            record =>
              record.clubId === club.id &&
              record.eventIndex === eventIndex &&
              record.eventTitle === title &&
              (requestId ? record.eventRequestId === requestId || record.eventRequestId == null : record.eventRequestId == null)
          );
          return [
            {
              clubId: club.id,
              eventKey: keyed?.key || '',
              attendanceAudience: event.attendanceAudience === 'all_students' ? 'all_students' : 'members',
              canDownloadSheets: canManageAttendance(req.clubAccount),
              title,
              date: cleanText(event.date, 80),
              time: cleanText(event.time, 40),
              location: cleanText(event.location, 160),
              ...(shared.has(club.id) ? { clubName: club.name } : {}),
              registrations: registrations.map(record => ({ name: record.name, email: record.email, registeredAt: record.createdAt }))
            }
          ];
        });
      res.setHeader('Cache-Control', 'no-store');
      res.json(clubs.flatMap(club => eventsOf(club)));
    } catch (error) {
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'The data store is temporarily unavailable.' });
    }
  });
}

module.exports = { registerAttendanceRecords };
