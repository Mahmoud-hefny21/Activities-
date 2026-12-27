// The task of taking attendance at an MIU event.
const { sendPage } = require('../platform/react-pages');
const { AttendanceSession, AttendanceRecord } = require('../../database/app-models');
const { isAdminSessionValid } = require('../accounts/admin-guards');
const { getClubAccountFromRequest } = require('../accounts/club-session');
const { getStudentAccountFromRequest } = require('../accounts/student-session');
const { isActivityScheduledToday, isAttendanceActivityManuallyEnded, assignedMiuAttendanceToken } = require('./attendance-access');
const { attendanceTokenHash, bindUsherDevice, attendanceQrChallenge } = require('./attendance-device');
const { sendHttpErrorPage } = require('../platform/error-pages');
const { requireLiveDatabase } = require('../platform/live-database');

async function requireAttendanceTaskAuth(req, res, next) {
  try {
    const student = await getStudentAccountFromRequest(req, res);
    if (student) {
      req.attendanceTaskAccount = student;
      req.attendanceTaskIsStudent = true;
      return next();
    }
    const staff = await getClubAccountFromRequest(req, res);
    if (staff) {
      req.attendanceTaskAccount = staff;
      return next();
    }
    // The header asks on every page: an administrator is signed in and simply has no task.
    if (req.method === 'GET' && req.path === '/api/miu-attendance-task' && (await isAdminSessionValid(req, res)))
      return res.json({ task: null });
    if (!req.path.startsWith('/api/'))
      return sendHttpErrorPage(res, 401, 'Sign in required', 'Sign in to the student or staff account assigned to this task.');
    return res.status(401).json({ message: 'Sign in to the student or staff account assigned to this task.' });
  } catch {
    if (!req.path.startsWith('/api/'))
      return sendHttpErrorPage(
        res,
        503,
        'Attendance task is temporarily unavailable',
        'Could not verify the account assigned to this task.'
      );
    return res.status(503).json({ message: 'Could not verify the account assigned to this task.' });
  }
}

function registerMiuAttendanceTask(app) {
  app.get('/api/miu-attendance-task', requireAttendanceTaskAuth, async (req, res) => {
    try {
      if (!requireLiveDatabase(res)) return;
      const session = await AttendanceSession.findOne({
        sourceType: 'miu',
        active: true,
        assignedMemberEmail: req.attendanceTaskAccount.email
      })
        .select('eventRequestId eventTitle eventDate eventTime assignedMemberAccepted assignedMemberEmail')
        .sort({ createdAt: -1 })
        .lean();
      const attendance = session
        ? await AttendanceRecord.findOne({
            clubId: 0,
            itemType: 'event',
            eventRequestId: session.eventRequestId,
            email: req.attendanceTaskAccount.email
          })
            .select('eventParticipation checkedOutAt')
            .lean()
        : null;
      res.json({
        task: session
          ? {
              eventRequestId: session.eventRequestId,
              eventTitle: session.eventTitle,
              eventDate: session.eventDate,
              eventTime: session.eventTime,
              accepted: session.assignedMemberAccepted === true,
              attendanceRecorded: Boolean(attendance),
              attendanceAsUsher: attendance?.eventParticipation?.role === 'usher',
              checkedOut: Boolean(attendance?.checkedOutAt),
              profile: {
                name: req.attendanceTaskAccount.name || '',
                universityId: req.attendanceTaskAccount.universityId || '',
                major: req.attendanceTaskAccount.major || ''
              }
            }
          : null
      });
    } catch {
      res.status(503).json({ message: 'Could not load your MIU attendance task.' });
    }
  });

  app.get('/pages/my-attendance-task.html', requireAttendanceTaskAuth, async (req, res) => {
    try {
      if (!requireLiveDatabase(res)) return;
      const assignedTask = await AttendanceSession.exists({
        sourceType: 'miu',
        active: true,
        assignedMemberEmail: req.attendanceTaskAccount.email
      });
      if (!assignedTask)
        return sendHttpErrorPage(res, 404, 'Attendance task not found', 'No active attendance task is assigned to this account.');
      // Students accept and work their tasks in the student dashboard; this page stays for staff accounts.
      if (req.attendanceTaskIsStudent) return res.redirect(302, '/?myForms=1&section=attendance');
      return sendPage(res, '/pages/my-attendance-task.html');
    } catch {
      return sendHttpErrorPage(res, 503, 'Attendance task is temporarily unavailable', 'Please try again in a moment.');
    }
  });

  app.post('/api/miu-attendance-task/accept', requireAttendanceTaskAuth, async (req, res) => {
    try {
      if (!requireLiveDatabase(res)) return;
      const session = await AttendanceSession.findOne({
        sourceType: 'miu',
        active: true,
        assignedMemberEmail: req.attendanceTaskAccount.email
      }).sort({ createdAt: -1 });
      if (!session) return res.status(404).json({ message: 'No MIU attendance task is assigned to your account.' });
      if (!isActivityScheduledToday(session.eventDate))
        return res.status(410).json({ message: 'This attendance task is only available on the event day.' });
      session.assignedMemberAccepted = true;
      session.assignedAcceptedAt = new Date();
      await session.save();
      await require('./attendance-participation').acceptedTask(AttendanceRecord, session, req.attendanceTaskAccount.email, 'usher');
      res.json({ accepted: true, message: 'Task accepted. Open the QR panel on the device you will use at the event.' });
    } catch {
      res.status(503).json({ message: 'Your attendance task acceptance could not be saved.' });
    }
  });

  app.post('/api/miu-attendance-task/session', requireAttendanceTaskAuth, async (req, res) => {
    try {
      if (!requireLiveDatabase(res)) return;
      const session = await AttendanceSession.findOne({
        sourceType: 'miu',
        active: true,
        assignedMemberEmail: req.attendanceTaskAccount.email,
        assignedMemberAccepted: true
      })
        .sort({ createdAt: -1 })
        .lean();
      if (!session) return res.status(403).json({ message: 'Accept your assigned attendance task before opening its QR.' });
      if (!isActivityScheduledToday(session.eventDate) || (await isAttendanceActivityManuallyEnded(0, 'event', session.eventRequestId)))
        return res.status(410).json({ message: 'Attendance has ended for this MIU event.' });
      const token = assignedMiuAttendanceToken(session._id, req.attendanceTaskAccount.email);
      if (attendanceTokenHash(token) !== session.tokenHash)
        return res.status(503).json({ message: 'The assigned QR could not be confirmed.' });
      res.json({ token, eventTitle: session.eventTitle, eventDate: session.eventDate });
    } catch {
      res.status(503).json({ message: 'The assigned QR could not be opened.' });
    }
  });

  app.post('/api/miu-attendance-task/qr-challenge', requireAttendanceTaskAuth, async (req, res) => {
    const token = String(req.body.token || '');
    if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return res.status(400).json({ message: 'Attendance session is invalid.' });
    try {
      if (!requireLiveDatabase(res)) return;
      const session = await AttendanceSession.findOne({
        tokenHash: attendanceTokenHash(token),
        sourceType: 'miu',
        active: true,
        assignedMemberEmail: req.attendanceTaskAccount.email,
        assignedMemberAccepted: true
      })
        .select('_id clubId itemType eventRequestId eventDate assignedDeviceHash')
        .lean();
      if (
        !session ||
        !isActivityScheduledToday(session.eventDate) ||
        (await isAttendanceActivityManuallyEnded(0, 'event', session.eventRequestId))
      )
        return res.status(410).json({ message: 'This attendance task is no longer active.' });
      if (!(await bindUsherDevice(session, req.attendanceTaskAccount.email, req, res)))
        return res.status(403).json({ message: 'This attendance task is tied to the device where you first opened it.' });
      res.setHeader('Cache-Control', 'no-store');
      res.json(attendanceQrChallenge(token));
    } catch {
      res.status(503).json({ message: 'A fresh attendance QR could not be created.' });
    }
  });
}

module.exports = { requireAttendanceTaskAuth, registerMiuAttendanceTask };
