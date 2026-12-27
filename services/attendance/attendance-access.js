// Attendance of an event: is it today, has it ended, and who may take it.
const persistence = require('../../database');
const crypto = require('crypto');
const { cairoDay, cleanText } = require('../platform/helpers');
const {
  Club,
  Application,
  UniversityContent,
  ClubAccount,
  ContentRequest,
  EventRegistration,
  AttendanceSession,
  AttendanceActivityClosure,
  AttendanceAssignment,
  AttendanceRecord,
  StudentAccount,
  AuditLog
} = require('../../database/app-models');
const headPermissions = require('../clubs/head-permissions');
const { isAdminSessionValid } = require('../accounts/admin-guards');
const { getConfiguredAdminEmail } = require('../accounts/admin-session');
const { getClubAccountFromRequest } = require('../accounts/club-session');
const { attendanceDeviceHashes, bindUsherDevice, bindMemberAttendanceDevice } = require('./attendance-device');
const { isItCommitteeHead, isClubOwner } = require('../clubs/club-access');
const { pushNotice } = require('../platform/notifications');
const { site, sessionSecret } = require('../platform/site-state');

const reverseAttendanceService = require('./qr-attendance').createReverseAttendance({
  database: persistence,
  Club,
  ContentRequest,
  UniversityContent,
  Application,
  EventRegistration,
  AttendanceRecord,
  AttendanceSession,
  AttendanceAssignment,
  AttendanceActivityClosure,
  StudentAccount,
  ClubAccount,
  AuditLog,
  DeviceBinding: require('./attendance-device-model').AttendanceDeviceBinding,
  secret: sessionSecret,
  deviceHash: (req, res) => attendanceDeviceHashes(req, res)[0],
  isItHead: account => isItCommitteeHead(account) || headPermissions.headCan(account, 'attendance'),
  bindAssignedDevice: (assignment, source, email, req, res) =>
    source === 'miu' ? bindUsherDevice(assignment, email, req, res) : bindMemberAttendanceDevice(assignment, email, req, res),
  // The Faculty Advisor answers for everyone added without a check-in before the list goes on.
  notifyAdded: async ({ id, clubId, supervisorEmail, name, eventTitle }) =>
    pushNotice({
      eventKey: `attendance-added:${id}`,
      title: `Accept or decline: ${name}`,
      message: `Added without a check-in to ${eventTitle}.`,
      link: `/dashboards/supervisor-dashboard.html?${clubId ? `club=${clubId}&panel=reports` : 'panel=miuAttendance'}`,
      emails: supervisorEmail
        ? [supervisorEmail]
        : (await ClubAccount.find({ role: 'supervisor', assignedClubIds: clubId }).select('email').lean()).map(account => account.email)
    })
});

function canManageAttendance(account) {
  return runsClubAttendance(account) || isItCommitteeHead(account);
}

// Assigns any member of the club, for this club's own events only: the president, a vice president, and a head given
// Attendance. The IT head assigns them too, for every club's events.
function runsClubAttendance(account) {
  return isClubOwner(account) || (!isItCommitteeHead(account) && headPermissions.headCan(account, 'attendance'));
}

async function requireAttendanceSessionManager(req, res, next) {
  try {
    const account = await getClubAccountFromRequest(req, res);
    if (account) {
      req.clubAccount = account;
      return next();
    }
    // isAdminSessionValid is async: without await its Promise is always truthy and every visitor became admin.
    if (await isAdminSessionValid(req, res)) {
      req.clubAccount = { role: 'admin', email: site.adminAuthState?.email || getConfiguredAdminEmail() || '' };
      return next();
    }
    return res.status(401).json({ message: 'Sign in to an authorized dashboard to manage attendance.' });
  } catch {
    return res.status(503).json({ message: 'Could not verify attendance management access.' });
  }
}

function assignedMiuAttendanceToken(sessionId, email) {
  return crypto
    .createHmac('sha256', sessionSecret)
    .update(
      `miu-attendance-usher:${String(sessionId)}:${String(email || '')
        .trim()
        .toLowerCase()}`
    )
    .digest('base64url');
}

function isActivityScheduledToday(value) {
  const dateText = cleanText(value, 80);
  if (!dateText) return false;
  const isoDate = dateText.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoDate) return isoDate[1] === cairoDay();
  const parsed = new Date(dateText);
  return !Number.isNaN(parsed.getTime()) && cairoDay(parsed) === cairoDay();
}

function isAttendanceActivityEnded(value) {
  const dateText = cleanText(value, 80);
  if (!dateText) return true; // Legacy records without a stored date remain reviewable.
  const isoDate = dateText.match(/^(\d{4}-\d{2}-\d{2})/);
  const activityDay = isoDate
    ? isoDate[1]
    : (() => {
        const parsed = new Date(dateText);
        return Number.isNaN(parsed.getTime()) ? '' : cairoDay(parsed);
      })();
  return Boolean(activityDay) && activityDay < cairoDay();
}

function attendanceActivityKey(activity) {
  return `${Number(activity.clubId)}:${activity.itemType === 'booth' ? 'booth' : 'event'}:${Number(activity.eventRequestId)}`;
}

async function isAttendanceActivityManuallyEnded(clubId, itemType, eventRequestId) {
  return Boolean(await AttendanceActivityClosure.exists({ clubId: Number(clubId), itemType, eventRequestId: Number(eventRequestId) }));
}

async function attendanceClosureMapFor(records) {
  const keys = [
    ...new Map(
      records.map(record => [
        attendanceActivityKey(record),
        {
          clubId: Number(record.clubId),
          itemType: record.itemType === 'booth' ? 'booth' : 'event',
          eventRequestId: Number(record.eventRequestId)
        }
      ])
    ).values()
  ];
  if (!keys.length) return new Map();
  const closures = await AttendanceActivityClosure.find({ $or: keys })
    .select('clubId itemType eventRequestId endedAt endedByEmail endedByRole')
    .lean();
  return new Map(closures.map(closure => [attendanceActivityKey(closure), closure]));
}

async function currentMemberAttendanceAssignment(email) {
  const assignments = await AttendanceAssignment.find({
    memberEmail: email,
    status: { $in: ['assigned', 'accepted'] }
  })
    .sort({ createdAt: -1 })
    .limit(1000)
    .lean();
  const todayAssignments = assignments.filter(assignment => isActivityScheduledToday(assignment.eventDate));
  if (!todayAssignments.length) return null;
  const closures = await AttendanceActivityClosure.find({
    $or: todayAssignments.map(assignment => ({
      clubId: Number(assignment.clubId),
      itemType: assignment.itemType === 'booth' ? 'booth' : 'event',
      eventRequestId: Number(assignment.eventRequestId)
    }))
  })
    .select('clubId itemType eventRequestId')
    .lean();
  const closedKeys = new Set(closures.map(attendanceActivityKey));
  return todayAssignments.find(assignment => !closedKeys.has(attendanceActivityKey(assignment))) || null;
}

module.exports = {
  reverseAttendanceService,
  isActivityScheduledToday,
  attendanceActivityKey,
  canManageAttendance,
  requireAttendanceSessionManager,
  isAttendanceActivityManuallyEnded,
  assignedMiuAttendanceToken,
  currentMemberAttendanceAssignment,
  attendanceClosureMapFor,
  isAttendanceActivityEnded,
  runsClubAttendance
};
