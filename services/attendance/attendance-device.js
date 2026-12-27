// One phone, one student: the cookies and proofs behind the attendance QR.
const crypto = require('crypto');
const { AttendanceSession, AttendanceAssignment } = require('../../database/app-models');
const { secureCookieSuffix, requestCookie } = require('../platform/request');
const { sessionSecret } = require('../platform/site-state');

async function bindUsherDevice(session, email, req, res) {
  const deviceHash = attendanceDeviceHash(ensureMemberAttendanceDeviceCookie(req, res));
  if (session.assignedDeviceHash) return session.assignedDeviceHash === deviceHash;
  const result = await AttendanceSession.updateOne(
    {
      _id: session._id,
      sourceType: 'miu',
      active: true,
      assignedMemberEmail: email,
      assignedMemberAccepted: true,
      $or: [{ assignedDeviceHash: '' }, { assignedDeviceHash: { $exists: false } }]
    },
    { $set: { assignedDeviceHash: deviceHash } }
  );
  return result.modifiedCount === 1;
}

const ATTENDANCE_QR_PERIOD_MS = 15_000;
const ATTENDANCE_SCAN_PROOF_TTL_MS = 3 * 60 * 1000;

function attendanceQrChallenge(token) {
  const expiresAt = Date.now() + ATTENDANCE_QR_PERIOD_MS;
  const signature = crypto
    .createHmac('sha256', sessionSecret)
    .update(`${attendanceTokenHash(token)}.${expiresAt}`)
    .digest('base64url');
  return { code: `${expiresAt}.${signature}`, expiresAt };
}

function isCurrentAttendanceQrChallenge(token, code) {
  const [expiresText, signature] = String(code || '').split('.');
  if (!/^\d+$/.test(expiresText || '') || !/^[A-Za-z0-9_-]{40,50}$/.test(signature || '')) return false;
  const expiresAt = Number(expiresText);
  if (expiresAt <= Date.now() || expiresAt > Date.now() + ATTENDANCE_QR_PERIOD_MS) return false;
  const expected = crypto
    .createHmac('sha256', sessionSecret)
    .update(`${attendanceTokenHash(token)}.${expiresAt}`)
    .digest('base64url');
  return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}

function setAttendanceScanProofCookie(req, res, sessionId) {
  const expiresAt = Date.now() + ATTENDANCE_SCAN_PROOF_TTL_MS;
  const payload = `${sessionId}.${expiresAt}`;
  const signature = crypto.createHmac('sha256', sessionSecret).update(`attendance-scan:v2|${payload}`).digest('hex');
  const secure = secureCookieSuffix(req);
  appendAttendanceCookie(
    res,
    `miu_attendance_scan=p2.${payload}.${signature}; Max-Age=180; HttpOnly; SameSite=Strict; Path=/api/attendance/;${secure}`
  );
}

function appendAttendanceCookie(res, cookie) {
  const current = res.getHeader('Set-Cookie');
  const cookies = Array.isArray(current) ? current : current ? [current] : [];
  res.setHeader('Set-Cookie', [...cookies, cookie]);
}

function attendanceDeviceId(req) {
  const cookie = requestCookie(req, 'miu_attendance_event_device') || requestCookie(req, 'miu_attendance_device');
  const [id, signature] = cookie.split('.');
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(id || '') || !/^[a-f0-9]{64}$/.test(signature || '')) return '';
  const expected = crypto.createHmac('sha256', sessionSecret).update(`attendance-device.${id}`).digest('hex');
  return crypto.timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(expected, 'hex')) ? id : '';
}

function ensureAttendanceDeviceCookie(req, res) {
  if (req.attendanceCanonicalDeviceId) return req.attendanceCanonicalDeviceId;
  const existingId = attendanceDeviceId(req);
  if (existingId && requestCookie(req, 'miu_attendance_event_device')) return existingId;
  const id = existingId || memberAttendanceDeviceId(req) || crypto.randomBytes(32).toString('base64url');
  const signature = crypto.createHmac('sha256', sessionSecret).update(`attendance-device.${id}`).digest('hex');
  const secure = secureCookieSuffix(req);
  appendAttendanceCookie(
    res,
    `miu_attendance_event_device=${id}.${signature}; Max-Age=31536000; HttpOnly; SameSite=Strict; Path=/api/;${secure}`
  );
  appendAttendanceCookie(res, `miu_attendance_device=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/api/attendance/;${secure}`);
  req.attendanceCanonicalDeviceId = id;
  return id;
}

function attendanceDeviceHashes(req, res) {
  return [...new Set([ensureAttendanceDeviceCookie(req, res), memberAttendanceDeviceId(req)].filter(Boolean).map(attendanceDeviceHash))];
}

function attendanceDeviceHash(id) {
  return crypto.createHmac('sha256', sessionSecret).update(`attendance-record-device.${id}`).digest('hex');
}

function memberAttendanceDeviceId(req) {
  const cookie = requestCookie(req, 'miu_member_attendance_device');
  const [id, signature] = cookie.split('.');
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(id || '') || !/^[a-f0-9]{64}$/.test(signature || '')) return '';
  const expected = crypto.createHmac('sha256', sessionSecret).update(`member-attendance-device.${id}`).digest('hex');
  return crypto.timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(expected, 'hex')) ? id : '';
}

function ensureMemberAttendanceDeviceCookie(req, res) {
  const existingId = memberAttendanceDeviceId(req);
  if (existingId) return existingId;
  const id = crypto.randomBytes(32).toString('base64url');
  const signature = crypto.createHmac('sha256', sessionSecret).update(`member-attendance-device.${id}`).digest('hex');
  const secure = secureCookieSuffix(req);
  appendAttendanceCookie(
    res,
    `miu_member_attendance_device=${id}.${signature}; Max-Age=31536000; HttpOnly; SameSite=Strict; Path=/api/;${secure}`
  );
  return id;
}

async function bindMemberAttendanceDevice(assignment, email, req, res) {
  const deviceHash = attendanceDeviceHash(ensureMemberAttendanceDeviceCookie(req, res));
  const normalizedEmail = String(email || '')
    .trim()
    .toLowerCase();
  if (assignment.checkInDeviceHash) return assignment.checkInDeviceHash === deviceHash ? deviceHash : '';
  const updated = await AttendanceAssignment.findOneAndUpdate(
    {
      _id: assignment._id,
      memberEmail: normalizedEmail,
      status: 'accepted',
      $or: [{ checkInDeviceHash: '' }, { checkInDeviceHash: { $exists: false } }]
    },
    { $set: { checkInDeviceHash: deviceHash } },
    { new: true }
  ).lean();
  if (updated?.checkInDeviceHash === deviceHash) return deviceHash;
  const current = await AttendanceAssignment.findOne({ _id: assignment._id, memberEmail: normalizedEmail, status: 'accepted' })
    .select('checkInDeviceHash')
    .lean();
  return current?.checkInDeviceHash === deviceHash ? deviceHash : '';
}

function hasAttendanceScanProof(req, sessionId) {
  const cookie = String(req.headers.cookie || '')
    .split(';')
    .map(part => part.trim())
    .find(part => part.startsWith('miu_attendance_scan='));
  if (!cookie) return false;
  let parts = cookie.slice('miu_attendance_scan='.length).split('.');
  const typedProof = parts.length === 4 && parts[0] === 'p2';
  if (typedProof) parts = parts.slice(1);
  if (
    parts.length !== 3 ||
    parts[0] !== String(sessionId) ||
    !/^\d+$/.test(parts[1]) ||
    Number(parts[1]) < Date.now() ||
    !/^[a-f0-9]{64}$/.test(parts[2])
  )
    return false;
  const payload = `${parts[0]}.${parts[1]}`;
  const expected = crypto
    .createHmac('sha256', sessionSecret)
    .update(typedProof ? `attendance-scan:v2|${payload}` : payload)
    .digest('hex');
  return crypto.timingSafeEqual(Buffer.from(parts[2], 'hex'), Buffer.from(expected, 'hex'));
}

function clearAttendanceScanProofCookie(req, res) {
  const secure = secureCookieSuffix(req);
  res.setHeader('Set-Cookie', `miu_attendance_scan=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/api/attendance/;${secure}`);
}

function attendanceTokenHash(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

module.exports = {
  attendanceDeviceHashes,
  bindUsherDevice,
  bindMemberAttendanceDevice,
  attendanceTokenHash,
  attendanceQrChallenge,
  attendanceDeviceHash,
  ensureMemberAttendanceDeviceCookie,
  hasAttendanceScanProof,
  isCurrentAttendanceQrChallenge,
  ensureAttendanceDeviceCookie,
  setAttendanceScanProofCookie,
  clearAttendanceScanProofCookie,
  attendanceDeviceId
};
