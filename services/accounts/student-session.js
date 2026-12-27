// Sign-in of students: the cookie, the account behind it, and the check for student routes.
const crypto = require('crypto');
const { ClubAccount, StudentAccount, AuditLog } = require('../../database/app-models');
const { isAdminSessionValid } = require('./admin-guards');
const { loadAdminAuthState, getConfiguredAdminEmail } = require('./admin-session');
const { getClubAccountFromRequest } = require('./club-session');
const { adminStudentAccountFromRequest } = require('../admin/admin-identity');
const { reverseAttendanceService } = require('../attendance/attendance-access');
const { secureCookieSuffix } = require('../platform/request');
const { site, sessionSecret } = require('../platform/site-state');

// Committee heads sign in with MIU Google only.
const MIU_GOOGLE_EMAIL = /^[a-z0-9._%+-]+@miuegypt\.edu\.eg$/i;

function createStudentSession(account) {
  const expiresAt = Date.now() + 400 * 24 * 60 * 60 * 1000;
  const encodedEmail = Buffer.from(account.email).toString('base64url');
  const version = Number(account.sessionVersion) || 0;
  const payload = `${encodedEmail}.${expiresAt}.${version}`;
  const signature = crypto.createHmac('sha256', sessionSecret).update(`student:v2|${payload}`).digest('hex');
  return `s2.${payload}.${signature}`;
}

function setStudentSessionCookie(req, res, account) {
  const secure = secureCookieSuffix(req);
  res.setHeader(
    'Set-Cookie',
    `miu_student=${createStudentSession(account)}; Max-Age=34560000; HttpOnly; SameSite=Strict; Path=/;${secure}`
  );
}

// When a person's last staff role is removed their staff account is closed. Their student record is made ready and the
// last session versions are logged, so only a session that was still valid at that moment continues as a student, and
// not after they log out. The Google link moves along (never onto an account with its own password), so the next
// Google sign-in finds their student account.
const STAFF_ACCOUNT_CLOSED = 'staff_account_closed';
async function recordClosedStaffAccount(account, session) {
  if (!account?.googleSub || (await ClubAccount.findOne({ email: account.email }).session(session).lean())) return;
  const student = await StudentAccount.findOne({ email: account.email }).session(session).lean();
  if (student?.googleSub && student.googleSub !== account.googleSub) return;
  const subjectOwner = await StudentAccount.findOne({ googleSub: account.googleSub }).session(session).lean();
  if (subjectOwner && subjectOwner.email !== account.email) return;
  if (!student)
    await StudentAccount.create(
      [{ email: account.email, googleSub: account.googleSub, name: String(account.name || account.email.split('@')[0]).slice(0, 160) }],
      { session }
    );
  else if (!student.googleSub && !student.passwordHash)
    await StudentAccount.updateOne({ email: account.email }, { $set: { googleSub: account.googleSub } }, { session });
  await AuditLog.create(
    [
      {
        id: Date.now() * 1000 + crypto.randomInt(1000),
        actorEmail: account.email,
        actorRole: 'student',
        action: STAFF_ACCOUNT_CLOSED,
        targetType: 'staff',
        targetName: account.email,
        details: JSON.stringify({ version: Number(account.sessionVersion) || 0, student: Number(student?.sessionVersion) || 0 }),
        timestamp: new Date()
      }
    ],
    { session }
  );
}

async function formerStaffStudent(req, res) {
  const closed = req.closedStaffSession;
  if (!closed || !site.dbReady) return null;
  const entry = await AuditLog.findOne({ action: STAFF_ACCOUNT_CLOSED, actorEmail: closed.email }).sort({ timestamp: -1 }).lean();
  const logged = entry && JSON.parse(entry.details);
  if (logged?.version !== closed.version) return null;
  const student = await StudentAccount.findOne({ email: closed.email }).lean();
  if (!student || (Number(student.sessionVersion) || 0) !== logged.student) return null;
  if (res && !res.headersSent) {
    setStudentSessionCookie(req, res, student);
    res.append('Set-Cookie', `miu_club=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/;${secureCookieSuffix(req)}`);
  }
  return student;
}

async function getGoogleStudentAccountFromRequest(req, res = null) {
  const staff = await getClubAccountFromRequest(req, res);
  let identity = staff;
  if (!identity && (await isAdminSessionValid(req, res))) {
    const admin = await loadAdminAuthState();
    if (admin?.email === getConfiguredAdminEmail()) identity = admin;
  }
  if (!identity) return formerStaffStudent(req, res);
  if (!identity.googleSub) return null;
  return require('./university-account-session').resolveUniversityStudentProfile(StudentAccount, identity);
}

async function getStudentAccountFromRequest(req, res, allowGoogleStaff = true) {
  if (!site.dbReady) return null;
  const account = await getStudentCookieAccount(req, res);
  if (account || !allowGoogleStaff) return account;
  return getGoogleStudentAccountFromRequest(req, res);
}

async function getStudentCookieAccount(req, res) {
  const cookie = String(req.headers.cookie || '')
    .split(';')
    .map(part => part.trim())
    .find(part => part.startsWith('miu_student='));
  if (!cookie) return null;
  let parts = cookie.slice('miu_student='.length).split('.');
  const typedStudentCookie = parts.length === 5 && parts[0] === 's2';
  if (typedStudentCookie) parts = parts.slice(1);
  if (parts.length !== 4) return null;
  const [encodedEmail, expiresText, versionText, signature] = parts;
  if (!/^\d+$/.test(expiresText) || Number(expiresText) < Date.now() || !/^\d+$/.test(versionText) || !/^[a-f0-9]{64}$/.test(signature))
    return null;
  const payload = `${encodedEmail}.${expiresText}.${versionText}`;
  const expected = crypto
    .createHmac('sha256', sessionSecret)
    .update(typedStudentCookie ? `student:v2|${payload}` : payload)
    .digest('hex');
  if (!crypto.timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(expected, 'hex'))) return null;
  let email;
  try {
    email = Buffer.from(encodedEmail, 'base64url').toString('utf8').toLowerCase();
  } catch {
    return null;
  }
  const account = await StudentAccount.findOne({ email }).select('email name universityId major phone sessionVersion googleSub').lean();
  if (!account || Number(account.sessionVersion || 0) !== Number(versionText)) return null;
  // Browsers cap persistent cookies near 400 days. Renew active student
  // sessions so students remain signed in while they continue using the site.
  if (res && Number(expiresText) - Date.now() < 200 * 24 * 60 * 60 * 1000) setStudentSessionCookie(req, res, account);
  return account;
}

async function requireStudentAuth(req, res, next) {
  try {
    if (!site.dbReady) return res.status(503).json({ message: 'Student sign-in is temporarily unavailable.' });
    let account = await getStudentAccountFromRequest(req, res);
    // The administrator uses its own student record (created on first need), never the staff-session note.
    if (!account && typeof adminStudentAccountFromRequest === 'function') account = await adminStudentAccountFromRequest(req, res);
    if (!account) {
      // A staff session signed in with a password has no verified student identity; say so instead of
      // a generic "sign in", which reads as a login loop to someone who is already signed in.
      if (await getClubAccountFromRequest(req, res))
        return res.status(401).json({ code: 'STUDENT_SESSION_REQUIRED', message: 'Sign in with your student Google account.' });
      return res.status(401).json({ message: 'Sign in with your verified MIU account to check in.' });
    }
    await reverseAttendanceService.bindDevice(account, req, res);
    req.studentAccount = account;
    next();
  } catch (error) {
    console.error('Student session validation failed:', error.name);
    res.status(503).json({ message: 'Student sign-in is temporarily unavailable.' });
  }
}

// ?optional=1: a page only checking "am I signed in?" gets 204 instead of a 401 console error.
function skipWhenSignedOut(req, res, next) {
  if (req.query.optional === '1' && !/(?:^|;\s*)miu_student=[^;]+/.test(req.headers.cookie || '')) return res.status(204).end();
  return next();
}

module.exports = {
  getStudentAccountFromRequest,
  getStudentCookieAccount,
  formerStaffStudent,
  setStudentSessionCookie,
  requireStudentAuth,
  recordClosedStaffAccount,
  MIU_GOOGLE_EMAIL,
  skipWhenSignedOut
};
