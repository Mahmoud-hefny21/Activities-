// The signed cookie of club accounts and staff, and the account it belongs to.
const crypto = require('crypto');
const { ClubAccount } = require('../../database/app-models');
const { ensureReady } = require('../platform/live-database');
const { secureCookieSuffix } = require('../platform/request');
const { site, sessionSecret } = require('../platform/site-state');

function clubPasswordMatches(password, account) {
  if (typeof password !== 'string' || password.length > 200) return false;
  if (!account?.salt || !account?.passwordHash) return false;
  const expectedHash = Buffer.from(account.passwordHash, 'hex');
  if (expectedHash.length !== 64) return false;
  const providedHash = crypto.scryptSync(password, account.salt, expectedHash.length);
  return expectedHash.length === providedHash.length && crypto.timingSafeEqual(expectedHash, providedHash);
}

function createClubSession(account, assignment = null) {
  const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1000;
  const encodedEmail = Buffer.from(account.email).toString('base64url');
  const version = Number(account.sessionVersion) || 0;
  if (assignment) {
    const payload = `${Number(assignment.clubId) || 0}.${encodedEmail}.${assignment.role}.${expiresAt}.${version}`;
    const signature = crypto.createHmac('sha256', sessionSecret).update(`club:v2|${payload}`).digest('hex');
    return `c2.${payload}.${signature}`;
  }
  const payload = `${account.clubId}.${encodedEmail}.${expiresAt}.${version}`;
  const signature = crypto.createHmac('sha256', sessionSecret).update(`club:v2|${payload}`).digest('hex');
  return `c2.${payload}.${signature}`;
}

// Reads the signed miu_club cookie only. getClubAccountFromRequest (below) adds the administrator's
// acting role on top of it.
async function getSignedClubAccountFromRequest(req, res = null) {
  const cookies = String(req.headers.cookie || '').split(';');
  const clubCookie = cookies.map(cookie => cookie.trim()).find(cookie => cookie.startsWith('miu_club='));
  if (!clubCookie) return null;

  let cookieParts = clubCookie.slice('miu_club='.length).split('.');
  const typedClubCookie = cookieParts[0] === 'c2';
  if (typedClubCookie) cookieParts = cookieParts.slice(1);
  if (![5, 6].includes(cookieParts.length)) return null;
  const [clubIdText] = cookieParts;
  let expiresText;
  let version = 0;
  let signature;
  let payload;
  let account;
  let selectedRole = '';
  // The role this session was opened with was removed. The session and page checks move it to another role the
  // person still holds (same club first); every other request is refused, so an open tab never writes elsewhere.
  const remainingRole = storedAccount => {
    if (!req.allowDashboardFallback) return null;
    const assignments = require('../staff/staff-google-auth').staffRoleAssignments(storedAccount);
    const next = assignments.find(item => item.clubId === Number(clubIdText)) || assignments[0];
    if (!next) return null;
    if (res && !res.headersSent) setClubSessionCookie(req, res, storedAccount, next);
    return { ...storedAccount, role: next.role, clubId: next.clubId, committee: next.committee, assignedClubIds: next.assignedClubIds };
  };
  const complete = (resolvedAccount, assignment = null) => {
    // Keep an actively used club session alive, while still requiring a fresh
    // sign-in after 30 days without activity.
    if (res && !res.headersSent && Number(expiresText) - Date.now() < 7 * 24 * 60 * 60 * 1000) {
      req.securityActor = { email: resolvedAccount.email, role: assignment?.role || resolvedAccount.role };
      const secure = secureCookieSuffix(req);
      const value = `miu_club=${createClubSession(resolvedAccount, assignment)}; Max-Age=2592000; HttpOnly; SameSite=Strict; Path=/;${secure}`;
      if (typeof res.append === 'function') res.append('Set-Cookie', value);
      else res.setHeader('Set-Cookie', value);
    }
    return assignment
      ? {
          ...resolvedAccount,
          role: assignment.role,
          clubId: assignment.clubId,
          committee: assignment.committee,
          assignedClubIds: assignment.assignedClubIds
        }
      : resolvedAccount;
  };

  if (cookieParts.length === 6) {
    const [, encodedEmail, roleText, newExpiresText, versionText, newSignature] = cookieParts;
    if (!/^[a-z_]{2,40}$/.test(roleText || '') || !/^\d+$/.test(versionText || '')) return null;
    selectedRole = roleText;
    try {
      Buffer.from(encodedEmail, 'base64url').toString('utf8').toLowerCase();
    } catch {
      return null;
    }
    expiresText = newExpiresText;
    version = Number(versionText);
    signature = newSignature;
    payload = `${clubIdText}.${encodedEmail}.${roleText}.${expiresText}.${versionText}`;
    const email = Buffer.from(encodedEmail, 'base64url').toString('utf8').toLowerCase();
    account = site.clubAccounts.find(item => item.email === email);
  } else if (cookieParts.length === 5) {
    const [, encodedEmail, newExpiresText, versionText, newSignature] = cookieParts;
    if (!/^\d+$/.test(versionText || '')) return null;
    let email;
    try {
      email = Buffer.from(encodedEmail, 'base64url').toString('utf8').toLowerCase();
    } catch {
      return null;
    }
    expiresText = newExpiresText;
    version = Number(versionText);
    signature = newSignature;
    payload = `${clubIdText}.${encodedEmail}.${expiresText}.${versionText}`;
    account = site.clubAccounts.find(item => item.clubId === Number(clubIdText) && item.email === email);
  } else {
    return null;
  }

  if (
    !/^\d+$/.test(clubIdText || '') ||
    !/^\d+$/.test(expiresText || '') ||
    Number(expiresText) < Date.now() ||
    !/^[a-f0-9]{64}$/.test(signature || '')
  )
    return null;

  const expectedSignature = crypto
    .createHmac('sha256', sessionSecret)
    .update(typedClubCookie ? `club:v2|${payload}` : payload)
    .digest('hex');
  if (!crypto.timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(expectedSignature, 'hex'))) return null;
  if (!site.dbReady) {
    await ensureReady();
    if (!site.dbReady) throw Object.assign(new Error('Session storage is temporarily unavailable.'), { code: 'DATABASE_UNAVAILABLE' });
  }
  if (!account && site.dbReady && [5, 6].includes(cookieParts.length)) {
    const email = Buffer.from(cookieParts[1], 'base64url').toString('utf8').toLowerCase();
    account = await ClubAccount.findOne({ email }).lean();
    // The account was closed with its last role: formerStaffStudent() keeps the person signed in as a student.
    if (!account) req.closedStaffSession = { email, version };
  }
  if (!account || (['supervisor', 'miu_events', 'software_development'].includes(account.role) && ![5, 6].includes(cookieParts.length)))
    return null;
  if (site.dbReady) {
    let storedAccount = await ClubAccount.findOne({ email: account.email }).lean();
    if (!storedAccount) req.closedStaffSession = { email: account.email, version };
    if (!storedAccount || Number(storedAccount.sessionVersion) !== version) return null;
    if (storedAccount.role?.startsWith('custom_') || storedAccount.roleAssignments?.some(item => item.role.startsWith('custom_'))) {
      storedAccount = await require('../staff/custom-staff-access').decorateCustomStaff(storedAccount);
      if (!storedAccount) return null;
    }
    const accountIndex = site.clubAccounts.findIndex(item => item.email === storedAccount.email);
    if (accountIndex >= 0) site.clubAccounts[accountIndex] = storedAccount;
    else site.clubAccounts.push(storedAccount);
    if (selectedRole) {
      const assignment = require('../staff/staff-google-auth').resolveStaffDashboardAssignment(
        storedAccount,
        selectedRole,
        Number(clubIdText)
      );
      if (!assignment) return remainingRole(storedAccount);
      return complete(storedAccount, assignment);
    }
    if (Number(storedAccount.clubId) !== Number(clubIdText)) return remainingRole(storedAccount);
    return complete(storedAccount);
  }
  if (Number(account.sessionVersion || 0) !== version) return null;
  if (selectedRole) {
    const assignment = require('../staff/staff-google-auth').resolveStaffDashboardAssignment(account, selectedRole, Number(clubIdText));
    if (!assignment) return null;
    return complete(account, assignment);
  }
  return complete(account);
}

function setClubSessionCookie(req, res, account, assignment = null) {
  req.securityActor = { email: account.email, role: assignment?.role || account.role };
  const secure = secureCookieSuffix(req);
  const cookie = `miu_club=${createClubSession(account, assignment)}; Max-Age=2592000; HttpOnly; SameSite=Strict; Path=/;${secure}`;
  if (typeof res.append === 'function') res.append('Set-Cookie', cookie);
  else res.setHeader('Set-Cookie', cookie);
}

module.exports = { getSignedClubAccountFromRequest, setClubSessionCookie, clubPasswordMatches };
