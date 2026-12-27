// Wrong sign-ins are counted per account and per network, and too many lock the sign-in for a while.
const crypto = require('crypto');
const httpSecurity = require('./http-security');

function createLoginLock({ LoginAttempt, databaseReady, sessionSecret }) {
  const loginAttempts = new Map();
  const MAX_LOGIN_FAILURES = 5;
  const LOGIN_LOCK_MS = 15 * 60 * 1000;

  function loginAttemptKey(req, scope = 'account') {
    const sourceAddress = httpSecurity.trustedClientIp(req) || 'unknown';
    const email =
      scope === 'account'
        ? String(req.body?.email || '')
            .trim()
            .toLowerCase()
            .slice(0, 254)
        : '';
    const hashSecret = process.env.LOGIN_ATTEMPT_SECRET || process.env.ADMIN_SESSION_SECRET || sessionSecret;
    return crypto.createHmac('sha256', hashSecret).update(`${scope}|${sourceAddress}|${email}`).digest('hex');
  }

  // Per-account counter (email only, any IP). The first lock needs 5 failures in 15 minutes; after that each
  // further failure within 24 hours locks again for twice as long (15, 30, 60, 120, then 240 minutes at most).
  const ACCOUNT_LOCK_WINDOW_MS = 24 * 60 * 60 * 1000;
  const ACCOUNT_LOCK_STEPS = 4;
  const accountLockDuration = step => LOGIN_LOCK_MS * 2 ** Math.min(Math.max(step, 0), ACCOUNT_LOCK_STEPS);

  function loginAccountKey(req) {
    const email = String(req.body?.email || '')
      .trim()
      .toLowerCase()
      .slice(0, 254);
    if (!email) return null;
    const hashSecret = process.env.LOGIN_ATTEMPT_SECRET || process.env.ADMIN_SESSION_SECRET || sessionSecret;
    return crypto.createHmac('sha256', hashSecret).update(`email||${email}`).digest('hex');
  }

  async function loginLockExpiry(key) {
    const now = new Date();
    if (databaseReady()) {
      const entry = await LoginAttempt.findOne({ sourceHash: key, lockedUntil: { $gt: now } })
        .select('lockedUntil')
        .lean();
      return entry?.lockedUntil || null;
    }
    if (process.env.VERCEL) throw new Error('Persistent login protection is unavailable.');

    const entry = loginAttempts.get(key);
    if (!entry) return null;
    if (entry.lockedUntil && entry.lockedUntil > now.getTime()) return new Date(entry.lockedUntil);
    if (entry.lockedUntil && !entry.escalating) loginAttempts.delete(key);
    return null;
  }

  async function recordLoginFailure(key, threshold = MAX_LOGIN_FAILURES, { escalating = false } = {}) {
    const now = Date.now();
    if (databaseReady()) {
      const resetWindow = {
        $or: [
          { $eq: [{ $ifNull: ['$windowStart', null] }, null] },
          escalating
            ? {
                $or: [
                  { $lte: ['$windowStart', new Date(now - ACCOUNT_LOCK_WINDOW_MS)] },
                  { $and: [{ $lte: ['$windowStart', new Date(now - LOGIN_LOCK_MS)] }, { $lt: [{ $ifNull: ['$failures', 0] }, threshold] }] }
                ]
              }
            : { $lte: ['$windowStart', new Date(now - LOGIN_LOCK_MS)] }
        ]
      };
      let lockedUntil = { $cond: [{ $gte: ['$failures', threshold] }, new Date(now + LOGIN_LOCK_MS), null] };
      if (escalating) {
        lockedUntil = null;
        for (let step = 0; step <= ACCOUNT_LOCK_STEPS; step++) {
          lockedUntil = { $cond: [{ $gte: ['$failures', threshold + step] }, new Date(now + accountLockDuration(step)), lockedUntil] };
        }
      }
      const updates = [
        {
          $set: {
            sourceHash: key,
            windowStart: { $cond: [resetWindow, new Date(now), '$windowStart'] },
            failures: { $cond: [resetWindow, 1, { $add: [{ $ifNull: ['$failures', 0] }, 1] }] }
          }
        },
        {
          $set: {
            lockedUntil,
            expiresAt: new Date(now + (escalating ? ACCOUNT_LOCK_WINDOW_MS : LOGIN_LOCK_MS))
          }
        }
      ];
      try {
        await LoginAttempt.findOneAndUpdate({ sourceHash: key }, updates, { upsert: true, new: true });
      } catch (error) {
        if (error.code !== 11000) throw error;
        await LoginAttempt.findOneAndUpdate({ sourceHash: key }, updates, { new: true });
      }
      return;
    }
    if (process.env.VERCEL) throw new Error('Persistent login protection is unavailable.');

    let entry = loginAttempts.get(key);
    const windowAge = entry ? now - entry.windowStart : Infinity;
    const windowExpired = escalating
      ? windowAge >= ACCOUNT_LOCK_WINDOW_MS || (windowAge >= LOGIN_LOCK_MS && entry.failures < threshold)
      : windowAge >= LOGIN_LOCK_MS;
    if (!entry || windowExpired) {
      entry = { windowStart: now, failures: 0, escalating };
    }
    entry.failures += 1;
    if (entry.failures >= threshold) {
      entry.lockedUntil = now + (escalating ? accountLockDuration(entry.failures - threshold) : LOGIN_LOCK_MS);
    }
    loginAttempts.set(key, entry);
  }

  async function clearLoginFailures(key) {
    if (databaseReady()) {
      await LoginAttempt.deleteOne({ sourceHash: key });
      return;
    }
    if (process.env.VERCEL) throw new Error('Persistent login protection is unavailable.');
    loginAttempts.delete(key);
  }

  function sendLoginLockResponse(res, lockedUntil) {
    const remainingSeconds = Math.max(1, Math.ceil((new Date(lockedUntil).getTime() - Date.now()) / 1000));
    const remainingMinutes = Math.max(1, Math.ceil(remainingSeconds / 60));
    res.setHeader('Retry-After', String(remainingSeconds));
    res.status(429).json({
      message: `Too many failed login attempts. Login is temporarily blocked. Try again in ${remainingMinutes} minute${remainingMinutes === 1 ? '' : 's'}.`,
      retryAfterSeconds: remainingSeconds
    });
  }

  async function checkLoginSourceLock(req, res) {
    try {
      const accountKey = loginAccountKey(req);
      const expiries = await Promise.all([
        loginLockExpiry(loginAttemptKey(req)),
        loginLockExpiry(loginAttemptKey(req, 'source')),
        accountKey ? loginLockExpiry(accountKey) : null
      ]);
      const lockedUntil = expiries.find(Boolean);
      if (!lockedUntil) return false;
      sendLoginLockResponse(res, lockedUntil);
      return true;
    } catch (error) {
      console.error('Login protection unavailable:', error.name);
      res.status(503).json({ message: 'Sign-in is temporarily unavailable. Please try again shortly.' });
      return true;
    }
  }

  async function countLoginSourceFailure(req, res) {
    const sourceKey = loginAttemptKey(req);
    try {
      await recordLoginFailure(sourceKey);
      await recordLoginFailure(loginAttemptKey(req, 'source'), 100);
      const accountKey = loginAccountKey(req);
      if (accountKey) await recordLoginFailure(accountKey, MAX_LOGIN_FAILURES, { escalating: true });
      return await checkLoginSourceLock(req, res);
    } catch (error) {
      console.error('Login protection unavailable:', error.name);
      res.status(503).json({ message: 'Sign-in is temporarily unavailable. Please try again shortly.' });
      return true;
    }
  }

  async function clearLoginSourceFailures(req, res) {
    try {
      await clearLoginFailures(loginAttemptKey(req));
      const accountKey = loginAccountKey(req);
      if (accountKey) await clearLoginFailures(accountKey);
      return true;
    } catch (error) {
      console.error('Login protection unavailable:', error.name);
      res.status(503).json({ message: 'Sign-in is temporarily unavailable. Please try again shortly.' });
      return false;
    }
  }

  return { checkLoginSourceLock, countLoginSourceFailure, clearLoginSourceFailures };
}

module.exports = { createLoginLock };
