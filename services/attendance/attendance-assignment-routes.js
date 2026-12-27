// Members who are asked to take attendance.
const persistence = require('../../database');
const crypto = require('crypto');
const { cairoDay, cleanText } = require('../platform/helpers');
const { activityId, findActivity } = require('../clubs/club-activity');
const { Club, Application, AttendanceActivityClosure, AttendanceAssignment, AttendanceRecord } = require('../../database/app-models');
const collaboration = require('../content/collaboration');
const { requireClubAuth } = require('../accounts/club-session');
const { requireStudentAuth } = require('../accounts/student-session');
const {
  runsClubAttendance,
  isActivityScheduledToday,
  attendanceActivityKey,
  isAttendanceActivityManuallyEnded,
  canManageAttendance,
  currentMemberAttendanceAssignment
} = require('./attendance-access');
const { isItCommitteeHead } = require('../clubs/club-access');
const { requireLiveDatabase } = require('../platform/live-database');
const { sessionSecret } = require('../platform/site-state');

function registerAttendanceAssignments(app) {
  app.get('/api/club/attendance-assignment-options', requireClubAuth, async (req, res) => {
    const isPresident = runsClubAttendance(req.clubAccount);
    if (!isPresident && !isItCommitteeHead(req.clubAccount))
      return res.status(403).json({ message: 'Only the club president or IT committee head can assign attendance tasks.' });
    try {
      if (!requireLiveDatabase(res)) return;
      const ownClubId = Number(req.clubAccount.clubId);
      const shared = isPresident ? await collaboration.sharedEvents(Club, [ownClubId]) : new Map();
      const activityClubFilter = isPresident ? { id: { $in: [ownClubId, ...shared.keys()] }, archivedAt: null } : { archivedAt: null };
      const [databaseClubs, ownClub, acceptedMembers] = await Promise.all([
        Club.find(activityClubFilter).select('id name events booths').lean(),
        Club.findOne({ id: req.clubAccount.clubId }).select('memberRoster').lean(),
        Application.find({ clubId: req.clubAccount.clubId, status: 'accepted' })
          .select('studentName email committee')
          .sort({ studentName: 1 })
          .lean()
      ]);
      const membersByEmail = new Map();
      [...(ownClub?.memberRoster || []), ...acceptedMembers].forEach(member => {
        // The president and the IT head choose from every member of the club.
        const email = cleanText(member.email, 254).toLowerCase();
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;
        membersByEmail.set(email, { name: cleanText(member.name || member.studentName, 160) || email.split('@')[0], email });
      });
      const allEvents = databaseClubs
        .flatMap(club =>
          ['event', 'booth'].flatMap(itemType => {
            const items = itemType === 'event' ? club.events : club.booths;
            return (Array.isArray(items) ? items : []).flatMap((item, itemIndex) => {
              const title = cleanText(item.title || item.boothName, 140);
              const date = cleanText(item.date || item.boothOpenDate, 80);
              if (!title || !isActivityScheduledToday(date) || !collaboration.mayShow(shared, club.id, itemType, item.requestId)) return [];
              const eventRequestId = activityId(item, itemType, itemIndex);
              return [
                {
                  clubId: club.id,
                  clubName: club.name,
                  itemType,
                  eventRequestId,
                  title,
                  date,
                  time: cleanText(item.time || item.boothOpenTime, 80),
                  collaboratorClubIds:
                    itemType === 'event' && isPresident && club.id === ownClubId
                      ? Array.isArray(item.collaboratorIds)
                        ? item.collaboratorIds.map(Number)
                        : []
                      : []
                }
              ];
            });
          })
        )
        .sort((left, right) => left.date.localeCompare(right.date) || left.title.localeCompare(right.title));
      const closures = allEvents.length
        ? await AttendanceActivityClosure.find({
            $or: allEvents.map(({ clubId, itemType, eventRequestId }) => ({ clubId, itemType, eventRequestId }))
          })
            .select('clubId itemType eventRequestId')
            .lean()
        : [];
      const closedKeys = new Set(closures.map(attendanceActivityKey));
      const events = allEvents.filter(activity => !closedKeys.has(attendanceActivityKey(activity)));
      // Members of clubs that accepted to collaborate: the Primary Organizer may pick them for that one event only.
      const collaboratorClubIds = [...new Set(events.flatMap(activity => activity.collaboratorClubIds))];
      const collaboratorMembers = [];
      if (collaboratorClubIds.length) {
        const [collabClubs, collabApplications] = await Promise.all([
          Club.find({ id: { $in: collaboratorClubIds }, archivedAt: null })
            .select('id name memberRoster')
            .lean(),
          Application.find({ clubId: { $in: collaboratorClubIds }, status: 'accepted' })
            .select('clubId studentName email')
            .lean()
        ]);
        const seen = new Set();
        for (const collab of collabClubs) {
          for (const member of [
            ...(collab.memberRoster || []),
            ...collabApplications.filter(application => application.clubId === collab.id)
          ]) {
            const email = cleanText(member.email, 254).toLowerCase();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || seen.has(`${collab.id}:${email}`)) continue;
            seen.add(`${collab.id}:${email}`);
            collaboratorMembers.push({
              name: cleanText(member.name || member.studentName, 160) || email.split('@')[0],
              email,
              clubId: collab.id,
              clubName: collab.name
            });
          }
        }
        collaboratorMembers.sort((left, right) => left.clubName.localeCompare(right.clubName) || left.name.localeCompare(right.name));
      }
      const assignments = (
        await AttendanceAssignment.find({ clubId: { $in: databaseClubs.map(club => club.id) }, status: { $in: ['assigned', 'accepted'] } })
          .sort({ createdAt: -1 })
          .limit(200)
          .lean()
      )
        .filter(
          assignment =>
            isActivityScheduledToday(assignment.eventDate) &&
            !closedKeys.has(attendanceActivityKey(assignment)) &&
            (!shared.has(assignment.clubId) || Number(assignment.memberClub?.clubId) === ownClubId)
        )
        .map(assignment => ({
          id: String(assignment._id),
          eventTitle: assignment.eventTitle,
          eventDate: assignment.eventDate,
          memberName: assignment.memberName,
          memberEmail: assignment.memberEmail,
          memberClubName: assignment.memberClub?.clubName || '',
          status: assignment.status
        }));
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        members: [...membersByEmail.values()].sort((left, right) => left.name.localeCompare(right.name)),
        collaboratorMembers,
        assignments,
        events
      });
    } catch (error) {
      console.error('Attendance delegation options could not be loaded:', error.name);
      res.status(503).json({ message: 'Could not load members and today’s events. Please try again.' });
    }
  });

  app.post('/api/club/attendance-assignments', requireClubAuth, async (req, res) => {
    const isPresident = runsClubAttendance(req.clubAccount);
    if (!isPresident && !isItCommitteeHead(req.clubAccount))
      return res.status(403).json({ message: 'Only the club president or IT committee head can assign attendance tasks.' });
    const clubId = Number(req.body.clubId);
    const eventRequestId = Number(req.body.eventRequestId);
    const itemType = req.body.itemType === 'booth' ? 'booth' : req.body.itemType === 'event' ? 'event' : '';
    const memberEmail = cleanText(req.body.memberEmail, 254).toLowerCase();
    // A member of a collaborating club: only the Primary Organizer's president, only for that club's accepted events.
    const memberClubId = req.body.memberClubId === undefined || req.body.memberClubId === '' ? null : Number(req.body.memberClubId);
    if (memberClubId !== null && (!Number.isSafeInteger(memberClubId) || memberClubId === clubId || !isPresident || itemType === 'booth')) {
      return res.status(403).json({ message: 'Only the club president can give a collaborating club\u2019s member access to an event.' });
    }
    if (!Number.isSafeInteger(clubId) || !Number.isSafeInteger(eventRequestId) || !itemType || !memberEmail) {
      return res.status(400).json({ message: 'Choose a member and an event or booth.' });
    }
    // On another club's event this club sends its own members only.
    const ownClubId = Number(req.clubAccount.clubId);
    if (isPresident && clubId !== ownClubId && (itemType !== 'event' || (memberClubId !== null && memberClubId !== ownClubId))) {
      return res.status(403).json({ message: 'A president can assign attendance only for their own club.' });
    }
    try {
      if (!requireLiveDatabase(res)) return;
      const [activityClub, memberClub, acceptedMember] = await Promise.all([
        Club.findOne({ id: clubId, archivedAt: null }).select('id name events booths').lean(),
        Club.findOne({ id: memberClubId ?? req.clubAccount.clubId, ...(memberClubId ? { archivedAt: null } : {}) })
          .select('id name memberRoster')
          .lean(),
        Application.findOne({ clubId: memberClubId ?? req.clubAccount.clubId, status: 'accepted', email: memberEmail })
          .select('studentName email committee')
          .lean()
      ]);
      const rosterMember = (memberClub?.memberRoster || []).find(member => String(member.email || '').toLowerCase() === memberEmail);
      const member = rosterMember || acceptedMember;
      if (!member) return res.status(403).json({ message: 'Choose an eligible member with a verified MIU email.' });
      const selected = findActivity(activityClub, itemType, eventRequestId);
      const eventTitle = cleanText(selected?.title || selected?.boothName, 140);
      const eventDate = cleanText(selected?.date || selected?.boothOpenDate, 80);
      const partner = clubId !== ownClubId && itemType === 'event' && collaboration.takesPart(selected, ownClubId);
      if (isPresident && clubId !== ownClubId && !partner)
        return res.status(403).json({ message: 'A president can assign attendance only for their own club.' });
      if (!activityClub || !selected || !eventTitle || !isActivityScheduledToday(eventDate)) {
        return res.status(404).json({ message: 'Choose an event or booth scheduled for today.' });
      }
      if (memberClubId && !(selected.collaboratorIds || []).map(Number).includes(memberClubId)) {
        return res.status(403).json({ message: 'That club is not a confirmed collaborator on this event.' });
      }
      if (itemType === 'event' && selected.attendanceEnabled === false)
        return res.status(409).json({ message: 'This event was published without attendance tracking.' });
      if (await isAttendanceActivityManuallyEnded(clubId, itemType, eventRequestId)) {
        return res.status(409).json({ message: 'Attendance has ended for this event or booth.' });
      }
      const activeMemberDayKey = crypto
        .createHmac('sha256', sessionSecret)
        .update(`attendance-assignment.${memberEmail}.${cairoDay()}`)
        .digest('hex');
      const existingActiveAssignments = await AttendanceAssignment.find({
        memberEmail,
        status: { $in: ['assigned', 'accepted'] }
      })
        .select('eventDate')
        .lean();
      if (existingActiveAssignments.some(assignment => isActivityScheduledToday(assignment.eventDate))) {
        return res.status(409).json({ message: 'This member already has an attendance assignment for today.' });
      }
      const assignment = await AttendanceAssignment.create({
        clubId,
        clubName: activityClub.name,
        itemType,
        eventRequestId,
        eventTitle,
        eventDate,
        eventTime: cleanText(selected.time || selected.boothOpenTime, 80),
        memberEmail,
        memberName: cleanText(member.name || member.studentName, 160),
        committee: cleanText(member.committee, 100) || 'Member',
        assignedBy: req.clubAccount.email,
        activeMemberDayKey,
        ...(memberClubId || partner
          ? { memberClub: { clubId: memberClubId || ownClubId, clubName: cleanText(memberClub?.name, 120) } }
          : {})
      });
      const saved = await AttendanceAssignment.findById(assignment._id).lean();
      if (
        !saved ||
        saved.memberEmail !== memberEmail ||
        saved.eventRequestId !== eventRequestId ||
        saved.activeMemberDayKey !== activeMemberDayKey ||
        !isActivityScheduledToday(saved.eventDate)
      ) {
        await AttendanceAssignment.deleteOne({ _id: assignment._id }).catch(() => {});
        return res.status(503).json({ message: 'The request could not be confirmed. Please try again.' });
      }
      res.setHeader('Cache-Control', 'no-store');
      res
        .status(201)
        .json({
          savedToDatabase: true,
          assignment: { id: String(saved._id), eventTitle: saved.eventTitle, eventDate: saved.eventDate, memberName: saved.memberName }
        });
    } catch (error) {
      if (error.code === 11000)
        return res
          .status(409)
          .json({ message: 'This member already has an attendance assignment for today, or the activity is already assigned.' });
      console.error('Attendance assignment could not be saved:', error.name);
      res.status(503).json({ message: 'The request was not saved. Please try again.' });
    }
  });

  // Revoking removes the task: the member's next check-in or QR request is refused (they no longer have a current task).
  app.delete('/api/club/attendance-assignments/:id', requireClubAuth, async (req, res) => {
    if (!canManageAttendance(req.clubAccount))
      return res.status(403).json({ message: 'Only the club president or IT committee head can change attendance tasks.' });
    if (!persistence.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'This attendance task could not be found.' });
    try {
      if (!requireLiveDatabase(res)) return;
      const assignment = await AttendanceAssignment.findOne({ _id: req.params.id }).select('clubId memberClub').lean();
      if (
        !assignment ||
        (runsClubAttendance(req.clubAccount) &&
          ![assignment.clubId, Number(assignment.memberClub?.clubId)].includes(Number(req.clubAccount.clubId)))
      )
        return res.status(404).json({ message: 'This attendance task could not be found.' });
      await AttendanceAssignment.deleteOne({ _id: req.params.id });
      res.json({ revoked: true });
    } catch (error) {
      console.error('Attendance assignment could not be revoked:', error.name);
      res.status(503).json({ message: 'The task was not revoked. Please try again.' });
    }
  });

  app.get('/api/member/attendance-assignments', requireStudentAuth, async (req, res) => {
    try {
      if (!requireLiveDatabase(res)) return;
      const assignment = await currentMemberAttendanceAssignment(req.studentAccount.email);
      res.setHeader('Cache-Control', 'no-store');
      if (!assignment) return res.json([]);
      const { _id, __v, activeMemberDayKey, checkInDeviceHash, ...publicAssignment } = assignment;
      const attendance = await AttendanceRecord.findOne({
        clubId: assignment.clubId,
        itemType: assignment.itemType,
        eventRequestId: assignment.eventRequestId,
        email: req.studentAccount.email
      })
        .select('eventParticipation checkedOutAt')
        .lean();
      const club = await Club.findOne({ id: assignment.clubId, archivedAt: null }).select('image').lean();
      res.json([
        {
          ...publicAssignment,
          id: String(_id),
          logo: club?.image || '',
          logoLabel: assignment.clubName || 'MIU',
          attendanceRecorded: Boolean(attendance),
          attendanceRole: attendance?.eventParticipation?.role || 'attendee',
          checkedOut: Boolean(attendance?.checkedOutAt)
        }
      ]);
    } catch (error) {
      console.error('Member attendance tasks could not be loaded:', error.name);
      res.status(503).json({ message: 'Could not load your club attendance tasks.' });
    }
  });

  app.post('/api/member/attendance-assignments/:id/accept', requireStudentAuth, async (req, res) => {
    if (!persistence.isValidObjectId(req.params.id))
      return res.status(404).json({ message: 'This attendance assignment could not be found.' });
    try {
      if (!requireLiveDatabase(res)) return;
      const requested = await currentMemberAttendanceAssignment(req.studentAccount.email);
      if (!requested || String(requested._id) !== req.params.id || requested.status !== 'assigned') {
        return res.status(409).json({ message: 'This task is no longer waiting for your response.' });
      }
      const assignment = await AttendanceAssignment.findOneAndUpdate(
        { _id: req.params.id, memberEmail: req.studentAccount.email, status: 'assigned' },
        { $set: { status: 'accepted', acceptedAt: new Date() } },
        { new: true }
      ).lean();
      if (!assignment) return res.status(409).json({ message: 'This task is no longer waiting for your response.' });
      await require('./attendance-participation').acceptedTask(AttendanceRecord, assignment, assignment.memberEmail, 'organizer');
      res.setHeader('Cache-Control', 'no-store');
      res.json({ savedToDatabase: true, id: String(assignment._id), status: assignment.status });
    } catch (error) {
      console.error('Member attendance task acceptance failed:', error.name);
      res.status(503).json({ message: 'Your response was not saved. Please try again.' });
    }
  });
}

module.exports = { registerAttendanceAssignments };
