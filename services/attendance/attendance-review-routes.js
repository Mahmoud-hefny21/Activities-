// The approval team reads, corrects and approves attendance.
const crypto = require('crypto');
const { getVisitorIpAddress } = require('../security/visitor-network');
const ROLE_NAMES = require('../staff/role-names.json');
const { cleanText } = require('../platform/helpers');
const {
  Club,
  Application,
  UniversityContent,
  ClubAccount,
  AttendanceSession,
  AttendanceActivityClosure,
  AttendanceAssignment,
  AttendanceRecord,
  StudentAccount,
  AuditLog
} = require('../../database/app-models');
const { withCheckout } = require('./event-attendance-context');
const { requireClubAuth } = require('../accounts/club-session');
const { attendanceClosureMapFor, isAttendanceActivityEnded, attendanceActivityKey } = require('./attendance-access');
const { requireLiveDatabase } = require('../platform/live-database');
const { notifyAttendanceWorkflow } = require('../platform/notifications');

const attendanceApprovalStages = { pr: 'pending_pr', sso: 'pending_sso', dean: 'pending_dean' };
const attendanceApprovalNames = ROLE_NAMES;

// PR and SSO add or remove people on an attendance list while it waits for them; the Dean on any list
// that SSO has not approved yet (not approved, not rejected).
const deanEditableAttendance = {
  $or: [{ approvalStatus: { $in: ['pending_supervisor', 'pending_pr', 'pending_sso'] } }, { approvalStatus: { $exists: false } }]
};
function attendanceListTarget(req, res) {
  const role = req.clubAccount?.role;
  const stage = { pr: 'pending_pr', sso: 'pending_sso', dean: 'any' }[role];
  if (!stage) {
    res
      .status(403)
      .json({ message: 'Only Public Relations, Student Support Office and the Dean of Student Life can change an attendance list.' });
    return null;
  }
  const clubId = Number(req.params.clubId),
    eventRequestId = Number(req.params.eventRequestId),
    itemType = req.params.itemType;
  if (!Number.isSafeInteger(clubId) || !Number.isSafeInteger(eventRequestId) || !['event', 'booth'].includes(itemType)) {
    res.status(400).json({ message: 'Choose a valid event or booth review.' });
    return null;
  }
  const email = cleanText(req.body.email, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ message: 'Enter the student’s MIU email.' });
    return null;
  }
  const audience = req.query.audience === 'all_students' ? 'all_students' : 'members';
  return {
    role,
    stage,
    email,
    key: { clubId, itemType, eventRequestId },
    listFilter: {
      $and: [
        {
          clubId,
          itemType,
          eventRequestId,
          ...(audience === 'all_students' ? { attendanceAudience: 'all_students' } : { attendanceAudience: { $in: ['members', null] } })
        },
        role === 'dean'
          ? deanEditableAttendance
          : role === 'pr'
            ? { $or: [{ approvalStatus: stage }, { approvalStatus: { $exists: false } }] }
            : { approvalStatus: stage }
      ]
    }
  };
}
// Loads the list waiting for this reviewer; answers 409 itself when it cannot be changed.
async function editableAttendanceList(target, res) {
  const list = await AttendanceRecord.find(target.listFilter).lean();
  if (!list.length) {
    res
      .status(409)
      .json({
        message:
          target.role === 'dean'
            ? 'Student Support Office already approved or rejected this list, so it cannot be changed.'
            : `This list is not waiting for ${attendanceApprovalNames[target.role]} approval, so it cannot be changed.`
      });
    return null;
  }
  const closureMap = await attendanceClosureMapFor(list);
  if (list.some(record => !isAttendanceActivityEnded(record.eventDate) && !closureMap.has(attendanceActivityKey(record)))) {
    res.status(409).json({ message: 'The club must end attendance before this list can be changed.' });
    return null;
  }
  return list;
}
async function auditAttendanceEdit(req, action, record) {
  await AuditLog.create({
    id: crypto.randomBytes(6).readUIntBE(0, 6),
    actorEmail: req.clubAccount.email,
    actorRole: req.clubAccount.role,
    action,
    targetType: 'attendance',
    targetName: `${record.name} <${record.email}>`.slice(0, 300),
    details: JSON.stringify({
      clubId: record.clubId,
      itemType: record.itemType,
      eventRequestId: record.eventRequestId,
      eventTitle: record.eventTitle
    }),
    ip: getVisitorIpAddress(req),
    timestamp: new Date()
  });
}

function registerAttendanceReviews(app) {
  app.get('/api/committee/attendance-reviews', requireClubAuth, async (req, res) => {
    const role = req.clubAccount?.role;
    const stage = attendanceApprovalStages[role];
    if (!stage)
      return res
        .status(403)
        .json({
          message: 'Attendance review is available to Public Relations, Student Support Office, and Dean of Student Life accounts.'
        });
    try {
      if (!requireLiveDatabase(res)) return;
      // The Dean does not approve attendance (SSO approval is final) but sees and edits every list SSO has not approved yet.
      const stageFilter =
        role === 'dean'
          ? deanEditableAttendance
          : role === 'pr'
            ? { $or: [{ approvalStatus: stage }, { approvalStatus: { $exists: false } }] }
            : { approvalStatus: stage };
      const records = await AttendanceRecord.find(stageFilter).sort({ attendedAt: -1 }).lean();
      const closureMap = await attendanceClosureMapFor(records);
      const reviewableRecords = (await withCheckout(records, { Club, UniversityContent, AttendanceActivityClosure })).filter(
        record => isAttendanceActivityEnded(record.eventDate) || closureMap.has(attendanceActivityKey(record))
      );
      const clubIds = [...new Set(records.map(record => Number(record.clubId)))];
      const clubsById = new Map(
        (
          await Club.find({ id: { $in: clubIds } })
            .select('id name image')
            .lean()
        ).map(club => [Number(club.id), club])
      );
      const reviews = new Map();
      reviewableRecords.forEach(record => {
        const itemType = record.itemType === 'booth' ? 'booth' : 'event';
        const attendanceAudience = record.attendanceAudience === 'all_students' ? 'all_students' : 'members';
        const key = `${record.clubId}:${itemType}:${record.eventRequestId}:${attendanceAudience}`;
        const club = Number(record.clubId) === 0 ? { name: 'MIU events', image: '' } : clubsById.get(Number(record.clubId));
        if (!reviews.has(key))
          reviews.set(key, {
            clubId: Number(record.clubId),
            clubName: club?.name || `Club ${record.clubId}`,
            clubImage: club?.image || '',
            itemType,
            eventRequestId: record.eventRequestId,
            attendanceAudience,
            eventTitle: record.eventTitle,
            attendanceEnded: true,
            attendanceEndedAt: closureMap.get(attendanceActivityKey(record))?.endedAt || null,
            eventDate: record.eventDate || '',
            eventTime: record.eventTime || '',
            status: record.approvalStatus || 'pending_pr',
            records: [],
            notes: []
          });
        const review = reviews.get(key);
        review.records.push({
          name: record.name,
          email: record.email,
          note: record.note || '',
          attendedAt: record.attendedAt,
          checkedOutAt: record.checkedOutAt || null,
          checkoutStatus: record.checkoutStatus,
          timeStayed: record.timeStayed,
          membershipStatus: record.membershipStatus || '',
          memberClubNames: record.memberClubNames || [],
          eventParticipation: record.eventParticipation
        });
        (record.approvalHistory || [])
          .filter(entry => entry.note)
          .forEach(entry => {
            const note = {
              role: entry.role,
              email: entry.email || '',
              action: entry.action,
              text: entry.note,
              createdAt: entry.createdAt || record.updatedAt || record.attendedAt
            };
            const noteKey = `${note.role}:${note.email}:${new Date(note.createdAt).getTime()}:${note.text}`;
            if (
              !review.notes.some(saved => `${saved.role}:${saved.email}:${new Date(saved.createdAt).getTime()}:${saved.text}` === noteKey)
            ) {
              review.notes.push(note);
            }
          });
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ stage, reviews: [...reviews.values()] });
    } catch (error) {
      console.error('Attendance reviews could not be loaded:', error.name);
      res.status(503).json({ message: 'Could not load attendance reviews right now. Please try again.' });
    }
  });

  app.post('/api/committee/attendance-reviews/:clubId/:itemType/:eventRequestId/approve', requireClubAuth, async (req, res) => {
    const role = req.clubAccount?.role;
    const stage = attendanceApprovalStages[role];
    if (!stage)
      return res
        .status(403)
        .json({
          message: 'Attendance review is available to Public Relations, Student Support Office, and Dean of Student Life accounts.'
        });
    if (role === 'dean')
      return res
        .status(403)
        .json({
          message:
            'Attendance approval ends with Student Support Office. The Dean of Student Life can add or remove people but does not approve lists.'
        });
    const clubId = Number(req.params.clubId);
    const eventRequestId = Number(req.params.eventRequestId);
    const itemType = req.params.itemType;
    const audience =
      req.query.audience === 'all_students'
        ? 'all_students'
        : req.query.audience === 'members' || req.query.audience === undefined
          ? 'members'
          : '';
    const action = ['approve', 'reject', 'note'].includes(req.body.action) ? req.body.action : 'approve';
    const note = cleanText(req.body.note, 500);
    if (!audience) return res.status(400).json({ message: 'Choose a valid attendance lane.' });
    if (!Number.isSafeInteger(clubId) || !Number.isSafeInteger(eventRequestId) || !['event', 'booth'].includes(itemType)) {
      return res.status(400).json({ message: 'Choose a valid event or booth review.' });
    }
    if (action === 'note' && !note) return res.status(400).json({ message: 'Write a note before saving it.' });
    if (action === 'reject' && !note) return res.status(400).json({ message: 'Add a short reason before rejecting this attendance list.' });
    const reviewFilter = {
      clubId,
      itemType,
      eventRequestId,
      ...(audience === 'all_students' ? { attendanceAudience: 'all_students' } : { attendanceAudience: { $in: ['members', null] } })
    };
    const stageFilter =
      role === 'pr' ? { $or: [{ approvalStatus: stage }, { approvalStatus: { $exists: false } }] } : { approvalStatus: stage };
    try {
      if (!requireLiveDatabase(res)) return;
      const pendingRecords = await AttendanceRecord.find({ $and: [reviewFilter, stageFilter] })
        .select('clubId itemType eventRequestId eventDate')
        .lean();
      if (!pendingRecords.length)
        return res.status(409).json({ message: `This activity is no longer waiting for ${attendanceApprovalNames[role]} approval.` });
      const closureMap = await attendanceClosureMapFor(pendingRecords);
      if (pendingRecords.some(record => !isAttendanceActivityEnded(record.eventDate) && !closureMap.has(attendanceActivityKey(record)))) {
        return res.status(409).json({ message: 'The club must end attendance before this list can be reviewed.' });
      }
      const update = {
        $push: {
          approvalHistory: {
            role,
            email: req.clubAccount.email,
            action: action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'noted',
            note,
            createdAt: new Date()
          }
        }
      };
      // PR -> SSO -> approved: SSO's approval is final (the Dean no longer approves attendance).
      if (action === 'approve') update.$set = { approvalStatus: role === 'pr' ? 'pending_sso' : 'approved' };
      if (action === 'reject') update.$set = { approvalStatus: 'rejected' };
      const result = await AttendanceRecord.updateMany({ $and: [reviewFilter, stageFilter] }, update);
      if (!result.modifiedCount)
        return res.status(409).json({ message: `This activity is no longer waiting for ${attendanceApprovalNames[role]} approval.` });
      await notifyAttendanceWorkflow(
        reviewFilter,
        action === 'approve' ? (role === 'pr' ? 'pending_sso' : 'approved') : action === 'reject' ? 'rejected' : stage,
        action
      );
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        action,
        nextStage: action === 'approve' ? (role === 'pr' ? 'sso' : 'complete') : '',
        recordsUpdated: result.modifiedCount
      });
    } catch (error) {
      console.error('Attendance review could not be approved:', error.name);
      res.status(503).json({ message: 'Approval was not saved. Please try again.' });
    }
  });

  app.post('/api/committee/attendance-reviews/:clubId/:itemType/:eventRequestId/people', requireClubAuth, async (req, res) => {
    const target = attendanceListTarget(req, res);
    if (!target) return;
    try {
      if (!requireLiveDatabase(res)) return;
      const list = await editableAttendanceList(target, res);
      if (!list) return;
      if (
        await AttendanceRecord.findOne({ ...target.key, email: target.email })
          .select('_id')
          .lean()
      ) {
        return res.status(409).json({ message: 'This student is already on this attendance list.' });
      }
      const student = await StudentAccount.findOne({ email: target.email }).select('name email universityId major').lean();
      if (!student)
        return res.status(404).json({ message: 'No student account uses this email. The student must sign in to the site once first.' });
      const sample = list[0];
      const record = await AttendanceRecord.create({
        ...target.key,
        sessionId: sample.sessionId,
        eventTitle: sample.eventTitle,
        eventDate: sample.eventDate || '',
        eventTime: sample.eventTime || '',
        attendanceAudience: sample.attendanceAudience || 'members',
        supervisorEmail: sample.supervisorEmail || '',
        name: cleanText(student.name, 160) || target.email,
        email: target.email,
        studentAccountId: student._id,
        universityId: student.universityId || '',
        major: student.major || '',
        ...(await require('./attendance-participation').membershipSnapshot(target.email, { Club, Application })),
        eventParticipation: {
          role: await require('./attendance-participation').participationRole(target.email, target.key, {
            Club,
            ClubAccount,
            AttendanceAssignment,
            AttendanceSession
          })
        },
        approvalStatus: sample.approvalStatus || 'pending_pr',
        approvalHistory: [],
        // Shown in Excel "Check-in verification": nobody scanned this person, a reviewer added them.
        reverseAttendance: { addedBy: attendanceApprovalNames[target.role], addedByEmail: req.clubAccount.email },
        attendedAt: new Date()
      });
      await auditAttendanceEdit(req, 'attendance_person_added', record);
      res.status(201).json({ message: `${record.name} was added to the attendance list.`, name: record.name, email: record.email });
    } catch (error) {
      if (error.code === 11000) return res.status(409).json({ message: 'This student is already on this attendance list.' });
      console.error('Attendance person could not be added:', error.name);
      res.status(503).json({ message: 'The person was not added. Please try again.' });
    }
  });

  app.post('/api/committee/attendance-reviews/:clubId/:itemType/:eventRequestId/people/remove', requireClubAuth, async (req, res) => {
    const target = attendanceListTarget(req, res);
    if (!target) return;
    try {
      if (!requireLiveDatabase(res)) return;
      const list = await editableAttendanceList(target, res);
      if (!list) return;
      const record = list.find(item => item.email === target.email);
      if (!record) return res.status(404).json({ message: 'This person is not on this attendance list.' });
      if (list.length === 1)
        return res.status(409).json({ message: 'This is the last person on the list. Reject the list instead of removing them.' });
      const result = await AttendanceRecord.deleteOne({ _id: record._id, approvalStatus: record.approvalStatus ?? null });
      if (!result.deletedCount) return res.status(409).json({ message: 'This list changed meanwhile. Refresh and try again.' });
      await auditAttendanceEdit(req, 'attendance_person_removed', record);
      res.json({ message: `${record.name} was removed from the attendance list.`, email: record.email });
    } catch (error) {
      console.error('Attendance person could not be removed:', error.name);
      res.status(503).json({ message: 'The person was not removed. Please try again.' });
    }
  });
}

module.exports = { registerAttendanceReviews };
