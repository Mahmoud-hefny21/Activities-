// Sign-in with Google, for students and staff.
const { personNameCase } = require('../clubs/excel-autofix');
const persistence = require('../../database');
const crypto = require('crypto');
const {
  verifyGoogleStudentCredential,
  decideGoogleAccount,
  decideGoogleLink,
  googleCsrfMatches,
  safeReturnPath
} = require('./google-auth');
const { cleanText } = require('../platform/helpers');
const { Club, Application, ClubAccount, StudentAccount, AdminAuthState } = require('../../database/app-models');
const { getConfiguredAdminEmail, setAdminSessionCookie } = require('./admin-session');
const { setClubSessionCookie } = require('./club-cookie');
const { getStaffDashboardOptions } = require('./club-session');
const { syncPersonToClubs } = require('./profile-sync');
const { checkLoginSourceLock, clearLoginSourceFailures, recordSuccessfulSignIn, countLoginSourceFailure } = require('./sign-in-records');
const { setStudentSessionCookie, requireStudentAuth } = require('./student-session');
const { reverseAttendanceService } = require('../attendance/attendance-access');
const { ensureReady } = require('../platform/live-database');
const { secureCookieSuffix, requestCookie, isSameOriginRequest } = require('../platform/request');
const { site } = require('../platform/site-state');

function clearGoogleNonceCookie(req, res) {
  const secure = secureCookieSuffix(req);
  res.append('Set-Cookie', `miu_google_nonce=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/;${secure}`);
}

// Full-page sign-in: Google posts back from its own site, so these cookies are SameSite=None and only sent to that one route.
const GOOGLE_REDIRECT_COOKIE_SCOPE = 'HttpOnly; SameSite=None; Secure; Path=/api/student-auth/google/redirect';

function clearGoogleRedirectCookies(res) {
  for (const name of ['miu_google_nonce_x', 'miu_google_return'])
    res.append('Set-Cookie', `${name}=; Max-Age=0; ${GOOGLE_REDIRECT_COOKIE_SCOPE}`);
}

async function verifyGoogleRequest(req, res, nonceCookie = 'miu_google_nonce') {
  const nonce = requestCookie(req, nonceCookie);
  clearGoogleNonceCookie(req, res);
  if (!nonce || !/^[A-Za-z0-9_-]{32}$/.test(nonce))
    throw Object.assign(new Error('GOOGLE_CREDENTIAL_INVALID'), { reason: 'nonce_missing' });
  const clientId = String(process.env.GOOGLE_CLIENT_ID || '').trim();
  return verifyGoogleStudentCredential({ credential: req.body?.credential, expectedNonce: nonce, clientId });
}

async function completeGoogleSignIn(req, res, verifyIdentity) {
  if (await checkLoginSourceLock(req, res)) return;
  if (!site.dbReady) await ensureReady();
  if (!site.dbReady) return res.status(503).json({ message: 'Sign-in is unavailable right now. Try again shortly.' });
  try {
    const identity = await verifyIdentity();
    if (identity.email === getConfiguredAdminEmail()) {
      site.adminAuthState = await require('../staff/staff-google-auth').resolveAdminGoogleAccount({
        AdminAuthState,
        identity,
        configuredEmail: getConfiguredAdminEmail(),
        async fallbackCredentials() {
          if (process.env.ADMIN_EMAIL?.trim().toLowerCase() === identity.email && process.env.ADMIN_PASSWORD) {
            const salt = crypto.randomBytes(16).toString('hex');
            const passwordHash = await new Promise((resolve, reject) =>
              crypto.scrypt(process.env.ADMIN_PASSWORD, salt, 64, (error, hash) => (error ? reject(error) : resolve(hash.toString('hex'))))
            );
            return { salt, passwordHash };
          }
          return site.adminCredentials?.email === identity.email
            ? { salt: site.adminCredentials.salt, passwordHash: site.adminCredentials.passwordHash }
            : null;
        }
      });
      if (!site.adminAuthState) throw new Error('STAFF_GOOGLE_ACCOUNT_CONFLICT');
      if (!(await clearLoginSourceFailures(req, res))) return;
      await recordSuccessfulSignIn('admin', identity.email);
      setAdminSessionCookie(req, res);
      res.append('Set-Cookie', `miu_club=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/;${secureCookieSuffix(req)}`);
      res.append('Set-Cookie', `miu_student=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/;${secureCookieSuffix(req)}`);
      clearGoogleNonceCookie(req, res);
      return res.json({ authenticated: true, role: 'admin', redirect: '/admin' });
    }
    const staff = await require('../staff/staff-google-auth').resolveStaffGoogleAccount(ClubAccount, identity);
    if (staff) {
      if (!(await clearLoginSourceFailures(req, res))) return;
      await recordSuccessfulSignIn('club', staff.account.email);
      await syncPersonToClubs(staff.account.email, { staff: staff.account, googleName: identity.name });
      setClubSessionCookie(req, res, staff.account);
      res.append('Set-Cookie', `miu_admin=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/;${secureCookieSuffix(req)}`);
      res.append('Set-Cookie', `miu_student=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/;${secureCookieSuffix(req)}`);
      clearGoogleNonceCookie(req, res);
      // Several dashboards (or a linked student account): stay on the page they signed in from and switch from there.
      const multiRole =
        getStaffDashboardOptions(staff.account).length > 1 ||
        Boolean(
          await StudentAccount.findOne({ email: staff.account.email })
            .lean()
            .catch(() => null)
        );
      return res.json({ authenticated: true, role: staff.account.role, redirect: multiRole ? null : staff.redirect });
    }
    const accountBySubject = await StudentAccount.findOne({ googleSub: identity.googleSub }).lean();
    const accountByEmail = accountBySubject ? null : await StudentAccount.findOne({ email: identity.email }).lean();
    const decision = decideGoogleAccount({ accountBySubject, accountByEmail });
    if (decision.action === 'explicit_link_required') {
      if (await countLoginSourceFailure(req, res)) return;
      return res.status(409).json({ message: 'This email has an account. Sign in with your password, then choose Link Google account.' });
    }
    let account = decision.account;
    if (decision.action === 'claim') account = await require('./google-auth').claimGoogleAccount(StudentAccount, account, identity);
    if (decision.action === 'create') {
      try {
        account = await StudentAccount.create({
          email: identity.email,
          name: personNameCase(cleanText(identity.name, 160)) || identity.email.split('@')[0],
          googleSub: identity.googleSub
        });
        account = account.toObject();
      } catch (error) {
        if (error.code !== 11000) throw error;
        account = await StudentAccount.findOne({ googleSub: identity.googleSub }).lean();
        if (!account) {
          const emailAccount = await StudentAccount.findOne({ email: identity.email }).lean();
          if (emailAccount) {
            if (await countLoginSourceFailure(req, res)) return;
            return res
              .status(409)
              .json({ message: 'This email has an account. Sign in with your password, then choose Link Google account.' });
          }
          throw error;
        }
      }
    }
    if (!account || account.googleSub !== identity.googleSub) {
      if (await countLoginSourceFailure(req, res)) return;
      return res.status(403).json({ message: 'This Google account could not be matched to a student account.' });
    }
    if (!(await clearLoginSourceFailures(req, res))) return;
    await require('./student-profile-sync').correctMisspelledEmail(
      { Club, StudentAccount, ClubAccount, persistence, clubs: site.clubs },
      account.email
    );
    account = await require('./student-profile-sync').hydrateStudentProfileFromRosters(Club, StudentAccount, account, Application);
    req.securityActor = { email: account.email, role: 'student' };
    await recordSuccessfulSignIn('student', account.email);
    await syncPersonToClubs(account.email);
    await reverseAttendanceService.bindDevice(account, req, res);
    setStudentSessionCookie(req, res, account);
    res.append('Set-Cookie', `miu_club=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/;${secureCookieSuffix(req)}`);
    res.append('Set-Cookie', `miu_admin=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/;${secureCookieSuffix(req)}`);
    clearGoogleNonceCookie(req, res);
    return res.json({ authenticated: true, role: 'student' });
  } catch (error) {
    if (error.message === 'STAFF_GOOGLE_ACCOUNT_CONFLICT' || error.code === 11000) {
      return res.status(409).json({ message: 'This staff Google account could not be linked. Contact the platform administrator.' });
    }
    if (error.message !== 'GOOGLE_ACCOUNT_NOT_ALLOWED' && error.message !== 'GOOGLE_CREDENTIAL_INVALID') {
      console.error('Google sign-in failed:', error.name);
      return res.status(503).json({ message: 'Google sign-in is temporarily unavailable.' });
    }
    if (await countLoginSourceFailure(req, res)) return;
    const messages = {
      nonce_missing: 'This Google check expired. Reload the page and try again.',
      nonce_mismatch: 'Google returned a different sign-in check. Reload the page and try again.',
      miu_domain_mismatch: 'Choose your MIU Google Workspace account ending in @miuegypt.edu.eg.',
      email_unverified: 'Google did not confirm this email address. Verify it in your MIU Google account and try again.',
      client_not_configured: 'Google sign-in is not configured correctly on this site. Contact the site administrator.',
      token_rejected:
        'Google could not verify this sign-in. Reload and try again; if it continues, the site administrator should check the Google OAuth client ID.'
    };
    res.status(401).json({ message: messages[error.reason] || 'Use a verified Google account from the MIU university domain.' });
  }
}

function registerGoogleSignIn(app) {
  app.get('/api/student-auth/google-config', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const clientId = String(process.env.GOOGLE_CLIENT_ID || '').trim();
    if (!clientId) return res.json({ enabled: false });
    if (['localhost', '127.0.0.1', '[::1]', '::1'].includes(req.hostname?.toLowerCase())) {
      const origin = URL.parse(`${req.protocol}://${req.get('host')}`)?.origin;
      const localOrigins = (process.env.GOOGLE_LOCAL_ORIGINS || '')
        .split(',')
        .map(value => URL.parse(value.trim())?.origin)
        .filter(Boolean);
      if (!localOrigins.includes(origin)) {
        return res.json({ enabled: false, message: 'Google sign-in is unavailable on this local address.' });
      }
    }
    const nonce = crypto.randomBytes(24).toString('base64url');
    const secure = secureCookieSuffix(req);
    const cookies = [`miu_google_nonce=${nonce}; Max-Age=600; HttpOnly; SameSite=Strict; Path=/;${secure}`];
    if (req.query.ux === 'redirect') {
      const returnTo = encodeURIComponent(safeReturnPath(String(req.query.returnTo || '/')));
      cookies.push(
        `miu_google_nonce_x=${nonce}; Max-Age=600; ${GOOGLE_REDIRECT_COOKIE_SCOPE}`,
        `miu_google_return=${returnTo}; Max-Age=600; ${GOOGLE_REDIRECT_COOKIE_SCOPE}`
      );
    }
    res.setHeader('Set-Cookie', cookies);
    res.json({ enabled: true, clientId, nonce });
  });

  app.post('/api/student-auth/google', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginRequest(req))
      return res.status(403).json({ message: 'Google sign-in request was blocked. Reload this page and try again.' });
    await completeGoogleSignIn(req, res, () => verifyGoogleRequest(req, res));
  });

  // Google's full-page sign-in, for browsers that cannot open its popup (in-app browsers, the installed app).
  // Google posts this form from accounts.google.com, so instead of the origin check the request must carry
  // Google's matching g_csrf_token cookie and field, and the ID token must match the nonce cookie set for it.
  app.post('/api/student-auth/google/redirect', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    let returnTo = '/';
    try {
      returnTo = safeReturnPath(decodeURIComponent(requestCookie(req, 'miu_google_return')));
    } catch {}
    clearGoogleRedirectCookies(res);
    const loginPage = (params, destination = returnTo) =>
      `/pages/applicant-login.html?${new URLSearchParams({ ...params, ...(destination !== '/' ? { redirect: destination } : {}) })}`;
    // The message goes in a short-lived cookie, not the URL, so a link cannot put its own text on the login page.
    const fail = message => {
      const text = encodeURIComponent(String(message || 'Google sign-in failed. Try again.').slice(0, 300));
      res.append('Set-Cookie', `miu_google_error=${text}; Max-Age=120; SameSite=Lax; Path=/;${secureCookieSuffix(req)}`);
      return res.redirect(303, loginPage({ google_error: '1' }));
    };
    const origin = req.get('origin');
    // Browsers send Origin "null" for Google's cross-site form post after redirects; the g_csrf_token
    // double-submit check and the Google nonce below still verify the request.
    if (origin && !['https://accounts.google.com', 'null'].includes(origin) && !isSameOriginRequest(req))
      return fail('Google sign-in request was blocked. Reload this page and try again.');
    if (!googleCsrfMatches(requestCookie(req, 'g_csrf_token'), req.body?.g_csrf_token)) {
      return fail('Google sign-in could not be verified. Reload this page and try again.');
    }
    // Same sign-in as the popup; its JSON answers become page redirects. Success goes through the login page,
    // which moves on to the return target itself, so the browser sends the new SameSite=Strict session cookie.
    const pageRes = new Proxy(res, {
      get(target, prop) {
        if (prop === 'status') return () => pageRes;
        if (prop === 'json')
          return body => {
            if (body?.authenticated !== true) return fail(body?.message);
            const destination = body.role !== 'student' && body.redirect ? safeReturnPath(body.redirect) : returnTo;
            return target.redirect(303, loginPage({ google: 'signed-in' }, destination));
          };
        const value = Reflect.get(target, prop);
        return typeof value === 'function' ? value.bind(target) : value;
      }
    });
    await completeGoogleSignIn(req, pageRes, () => verifyGoogleRequest(req, pageRes, 'miu_google_nonce_x'));
  });

  app.post('/api/student-auth/google/link', requireStudentAuth, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginRequest(req))
      return res.status(403).json({ message: 'Google account linking request was blocked. Reload this page and try again.' });
    if (await checkLoginSourceLock(req, res)) return;
    if (!site.dbReady) return res.status(503).json({ message: 'Google account linking requires the database.' });
    try {
      const identity = await verifyGoogleRequest(req, res);
      if (identity.email !== String(req.studentAccount.email || '').toLowerCase()) {
        return res
          .status(403)
          .json({
            message: `The Google account you chose (${identity.email}) does not match the signed-in student account (${String(req.studentAccount.email || '').toLowerCase()}). Choose the matching MIU account.`
          });
      }
      const subjectOwner = await StudentAccount.findOne({ googleSub: identity.googleSub }).select('email').lean();
      const linkDecision = decideGoogleLink({
        accountEmail: req.studentAccount.email,
        googleEmail: identity.email,
        currentGoogleSub: req.studentAccount.googleSub,
        requestedGoogleSub: identity.googleSub,
        subjectOwnerEmail: subjectOwner?.email
      });
      if (linkDecision === 'subject_in_use') {
        return res.status(409).json({ message: 'This Google account is already linked to another student account.' });
      }
      if (linkDecision === 'different_google_account_linked') {
        return res.status(409).json({ message: 'A different Google account is already linked to this student account.' });
      }
      if (linkDecision !== 'link')
        return res.status(403).json({ message: 'The Google account email must match the signed-in student account.' });
      const result = await StudentAccount.updateOne(
        {
          email: req.studentAccount.email,
          sessionVersion: req.studentAccount.sessionVersion,
          $or: [{ googleSub: { $exists: false } }, { googleSub: null }, { googleSub: identity.googleSub }]
        },
        { $set: { googleSub: identity.googleSub } }
      );
      if (!result.matchedCount)
        return res
          .status(409)
          .json({ message: 'A different Google account is already linked, or this session expired. Sign in again and retry.' });
      if (!(await clearLoginSourceFailures(req, res))) return;
      return res.json({ linked: true });
    } catch (error) {
      if (error.code === 11000)
        return res.status(409).json({ message: 'This Google account is already linked to another student account.' });
      if (error.message !== 'GOOGLE_ACCOUNT_NOT_ALLOWED' && error.message !== 'GOOGLE_CREDENTIAL_INVALID') {
        console.error('Google account linking failed:', error.name);
        return res.status(503).json({ message: 'Google account linking is temporarily unavailable.' });
      }
      if (await countLoginSourceFailure(req, res)) return;
      const messages = {
        nonce_missing: 'This Google check expired. A fresh check is being prepared; try again.',
        nonce_mismatch: 'This Google check did not match. A fresh check is being prepared; try again.',
        miu_domain_mismatch: 'Google selected an account outside MIU Workspace. Choose the MIU account ending in @miuegypt.edu.eg.',
        email_unverified: 'Google did not confirm this email address. Verify your MIU account and try again.',
        client_not_configured: 'Google sign-in is not configured correctly on this site. Contact the site administrator.',
        token_rejected:
          'Google could not verify this sign-in. Try again; if it continues, the site administrator should check the Google OAuth client ID.'
      };
      return res
        .status(401)
        .json({
          message: messages[error.reason] || 'Google could not verify this MIU account. Try again with your university Google account.'
        });
    }
  });
}

module.exports = { registerGoogleSignIn };
