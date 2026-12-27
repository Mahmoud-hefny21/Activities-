// The administrator's first setup, sign-in and sign-out.
const httpSecurity = require('../security/http-security');
const persistence = require('../../database');
const crypto = require('crypto');
const { AdminAuthState } = require('../../database/app-models');
const {
  hasAdminPassword,
  isLoopbackRequest,
  matchesScryptPassword,
  setAdminSessionCookie,
  emailMatches,
  passwordMatches
} = require('./admin-session');
const { revokeSessionsOnLogout } = require('./club-session-routes');
const { checkLoginSourceLock, countLoginSourceFailure, clearLoginSourceFailures, recordSuccessfulSignIn } = require('./sign-in-records');
const { secureCookieSuffix } = require('../platform/request');
const { site, sessionSecret, writeJsonFile, adminCredentialsFile } = require('../platform/site-state');

function registerAdminSignIn(app) {
  app.post('/api/admin/setup', async (req, res) => {
    const replacingConfiguredAccount = hasAdminPassword();
    if (httpSecurity.production(process.env) || replacingConfiguredAccount || process.env.ALLOW_LOCAL_ADMIN_SETUP !== 'true') {
      return res
        .status(403)
        .json({ message: 'Administrator setup is disabled. Use authenticated account settings for an existing administrator.' });
    }
    if (!isLoopbackRequest(req)) {
      return res.status(403).json({ message: 'Admin account setup is only allowed from this computer.' });
    }
    if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
      return res.status(409).json({ message: 'The admin account is managed by environment settings and cannot be changed here.' });
    }
    if (!site.dbReady) {
      return res
        .status(503)
        .json({ message: 'The admin account was not changed because the database is unavailable. Try again after it reconnects.' });
    }

    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const { password, confirmPassword } = req.body;
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ message: 'Enter a valid admin email address.' });
    }
    if (typeof password !== 'string' || password.length < 12 || password.length > 200 || password !== confirmPassword) {
      return res.status(400).json({ message: 'Use a password of at least 12 characters and confirm it correctly.' });
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const nextSessionVersion = (Number(site.adminAuthState?.sessionVersion) || 0) + 1;
    const nextCredentials = {
      email,
      salt,
      passwordHash: crypto.scryptSync(password, salt, 64).toString('hex'),
      sessionSecret: site.adminCredentials?.sessionSecret || sessionSecret
    };
    let savedAccount = null;
    if (site.dbReady) {
      const databaseSession = await persistence.startSession();
      try {
        await databaseSession.withTransaction(async () => {
          await AdminAuthState.deleteMany({}).session(databaseSession);
          await AdminAuthState.create(
            [
              {
                email,
                salt,
                passwordHash: nextCredentials.passwordHash,
                sessionVersion: nextSessionVersion,
                passwordChangedAt: new Date(),
                lastLoginAt: null
              }
            ],
            { session: databaseSession }
          );
        });
        savedAccount = await AdminAuthState.findOne({ email }).lean();
        if (!savedAccount || !matchesScryptPassword(password, savedAccount.salt, savedAccount.passwordHash)) {
          throw new Error('ADMIN_CREDENTIAL_VERIFICATION_FAILED');
        }
      } catch (error) {
        console.error('Admin account setup could not be confirmed in the database:', error.name);
        return res
          .status(503)
          .json({
            message:
              'The database could not confirm the final account state. Refresh the admin page and check the new login before trying again.'
          });
      } finally {
        await databaseSession.endSession();
      }
    }

    site.adminCredentials = nextCredentials;
    site.adminAuthState = savedAccount;
    try {
      writeJsonFile(adminCredentialsFile, site.adminCredentials);
    } catch (error) {
      console.error('Admin credential cache update failed:', error.name);
    }
    setAdminSessionCookie(req, res);
    res.status(replacingConfiguredAccount ? 200 : 201).json({ authenticated: true, email, savedToDatabase: true });
  });

  app.post('/api/admin/login', async (req, res) => {
    if (!hasAdminPassword()) {
      return res.status(503).json({ message: 'Complete the one-time admin password setup first.' });
    }
    if (await checkLoginSourceLock(req, res)) return;
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    let passwordValid = false;
    if (emailMatches(email) && typeof req.body.password === 'string') {
      try {
        passwordValid = await passwordMatches(req.body.password);
      } catch (error) {
        console.error('Admin login failed:', error.name);
        return res.status(503).json({ message: 'Admin sign-in is temporarily unavailable.' });
      }
    }
    if (!passwordValid) {
      if (await countLoginSourceFailure(req, res)) return;
      return res.status(401).json({ message: 'Incorrect email or password.' });
    }

    if (!(await clearLoginSourceFailures(req, res))) return;
    await recordSuccessfulSignIn('admin', email);
    setAdminSessionCookie(req, res);
    res.json({ authenticated: true });
  });

  app.post('/api/admin/logout', async (req, res) => {
    if (site.dbReady) await revokeSessionsOnLogout(req);
    const secure = secureCookieSuffix(req);
    res.setHeader(
      'Set-Cookie',
      ['miu_admin', 'miu_club', 'miu_student', 'miu_act'].map(name => `${name}=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/;${secure}`)
    );
    res.status(204).end();
  });
}

module.exports = { registerAdminSignIn };
