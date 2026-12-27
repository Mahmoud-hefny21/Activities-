// Who is the administrator: the email, the password and the session cookie.
const persistence = require('../../database');
const { readAdminSessionData } = require('../admin/admin-session-read');
const crypto = require('crypto');
const { AdminAuthState } = require('../../database/app-models');
const { ensureReady } = require('../platform/live-database');
const { secureCookieSuffix } = require('../platform/request');
const { site, sessionSecret } = require('../platform/site-state');

function hasAdminPassword() {
  const hasEnvironmentAccount = Boolean(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD);
  const hasStoredAccount = Boolean(site.adminCredentials?.email && site.adminCredentials?.salt && site.adminCredentials?.passwordHash);
  const hasDatabaseAccount = Boolean(site.adminAuthState?.email && site.adminAuthState?.salt && site.adminAuthState?.passwordHash);
  return hasEnvironmentAccount || hasStoredAccount || hasDatabaseAccount;
}

function isLoopbackRequest(req) {
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
}

function getConfiguredAdminEmail() {
  return process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD
    ? process.env.ADMIN_EMAIL.trim().toLowerCase()
    : site.adminAuthState?.email || site.adminCredentials?.email;
}

function matchesScryptPassword(password, salt, storedHash) {
  if (typeof password !== 'string' || password.length > 200 || !salt || !/^[a-f0-9]{128}$/i.test(String(storedHash || ''))) return false;
  const expectedHash = Buffer.from(storedHash, 'hex');
  const providedHash = crypto.scryptSync(password, salt, expectedHash.length);
  return expectedHash.length === providedHash.length && crypto.timingSafeEqual(expectedHash, providedHash);
}

async function loadAdminAuthState(email = getConfiguredAdminEmail()) {
  if (email && !site.dbReady) {
    await ensureReady();
    if (!site.dbReady) throw Object.assign(new Error('Session storage is temporarily unavailable.'), { code: 'DATABASE_UNAVAILABLE' });
  }
  if (site.dbReady && email) {
    site.adminAuthState = await readAdminSessionData(() => AdminAuthState.findOne({ email }).lean(), persistence);
  }
  return site.adminAuthState?.email === email ? site.adminAuthState : null;
}

async function passwordMatches(password) {
  const email = getConfiguredAdminEmail();
  const resetState = await loadAdminAuthState(email);
  if (resetState) return matchesScryptPassword(password, resetState.salt, resetState.passwordHash);

  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    if (typeof password !== 'string') return false;
    const expectedHash = crypto.scryptSync(process.env.ADMIN_PASSWORD, 'miu-admin-env', 64);
    const providedHash = crypto.scryptSync(password, 'miu-admin-env', 64);
    return crypto.timingSafeEqual(expectedHash, providedHash);
  }

  return matchesScryptPassword(password, site.adminCredentials?.salt, site.adminCredentials?.passwordHash);
}

function emailMatches(email) {
  const expectedEmail = getConfiguredAdminEmail();
  return typeof email === 'string' && email.trim().toLowerCase() === expectedEmail;
}

// Signed session values start with a type and version ("a2." admin, "c2." staff, "s2." student,
// "p2." attendance scan proof, "x2." admin acting) and the HMAC input names that type, so one kind of
// value can never be accepted as another. Unprefixed values issued before this change are accepted
// until they expire; the old 2-part admin and 3/4-part club shapes are no longer accepted.
function createAdminSession() {
  const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1000;
  const version = Number(site.adminAuthState?.sessionVersion) || 0;
  const payload = `${expiresAt}.${version}`;
  const signature = crypto.createHmac('sha256', sessionSecret).update(`admin:v2|${payload}`).digest('hex');
  return `a2.${payload}.${signature}`;
}

// The global administrator's own session cookie (miu_admin), without the delegated staff check.
async function isMiuAdminCookieValid(req, res = null) {
  const cookies = String(req.headers.cookie || '').split(';');
  const adminCookie = cookies.map(cookie => cookie.trim()).find(cookie => cookie.startsWith('miu_admin='));
  if (!adminCookie) return false;

  const parts = adminCookie.slice('miu_admin='.length).split('.');
  const typed = parts.length === 4 && parts[0] === 'a2';
  if (!typed && parts.length !== 3) return false;
  const [expiresAt, versionText, signature] = typed ? parts.slice(1) : parts;
  const version = Number(versionText);
  const payload = `${expiresAt}.${versionText}`;
  const expectedSignature = crypto
    .createHmac('sha256', sessionSecret)
    .update(typed ? `admin:v2|${payload}` : payload)
    .digest('hex');
  if (!/^\d+$/.test(expiresAt || '') || Number(expiresAt) < Date.now() || !/^[a-f0-9]{64}$/.test(signature || '')) return false;
  if (!Number.isInteger(version) || version < 0) return false;
  if (!crypto.timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(expectedSignature, 'hex'))) return false;

  const resetState = await loadAdminAuthState();
  const currentVersion = Number(resetState?.sessionVersion) || 0;
  const valid = version === currentVersion;
  if (valid) {
    req.securityActor = { email: getConfiguredAdminEmail(), role: 'admin' };
    if (res && !res.headersSent && Number(expiresAt) - Date.now() < 7 * 24 * 60 * 60 * 1000) {
      const secure = secureCookieSuffix(req);
      const value = `miu_admin=${createAdminSession()}; Max-Age=2592000; HttpOnly; SameSite=Strict; Path=/;${secure}`;
      if (typeof res.append === 'function') res.append('Set-Cookie', value);
      else res.setHeader('Set-Cookie', value);
    }
  }
  return valid;
}

function setAdminSessionCookie(req, res) {
  req.securityActor = { email: getConfiguredAdminEmail(), role: 'admin' };
  const secure = secureCookieSuffix(req);
  res.setHeader('Set-Cookie', `miu_admin=${createAdminSession()}; Max-Age=2592000; HttpOnly; SameSite=Strict; Path=/;${secure}`);
}

module.exports = {
  getConfiguredAdminEmail,
  isMiuAdminCookieValid,
  hasAdminPassword,
  loadAdminAuthState,
  isLoopbackRequest,
  emailMatches,
  setAdminSessionCookie,
  passwordMatches,
  matchesScryptPassword
};
