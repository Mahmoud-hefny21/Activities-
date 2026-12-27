// The student's session, profile and sign-out.
const studentFields = require('../../public/assets/js/student-fields');
const { personNameCase } = require('../clubs/excel-autofix');
const persistence = require('../../database');
const { cleanText } = require('../platform/helpers');
const { Club, Application, StudentAccount } = require('../../database/app-models');
const { toStudentProfile, syncStudentToClubs } = require('./profile-sync');
const { skipWhenSignedOut, requireStudentAuth, getStudentAccountFromRequest } = require('./student-session');
const { requireLiveDatabase } = require('../platform/live-database');
const { secureCookieSuffix } = require('../platform/request');
const { site } = require('../platform/site-state');

function registerStudentAccount(app) {
  app.get('/api/student-auth/session', skipWhenSignedOut, requireStudentAuth, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ authenticated: true, name: req.studentAccount.name, email: req.studentAccount.email });
  });

  app.get('/api/student-auth/profile', skipWhenSignedOut, requireStudentAuth, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const hydrated = await require('./student-profile-sync').hydrateStudentProfileFromRosters(
      Club,
      StudentAccount,
      req.studentAccount,
      Application
    );
    res.json(toStudentProfile(hydrated || req.studentAccount));
  });

  app.put('/api/student-auth/profile', requireStudentAuth, async (req, res) => {
    const submittedProfile = req.body || {};
    const profile = {
      name: personNameCase(cleanText(submittedProfile.name, 160)) || req.studentAccount.name,
      universityId: studentFields.resolveMiuId(submittedProfile.universityId, req.studentAccount.email),
      // A field the request does not name keeps what is saved; an empty one clears it.
      major:
        submittedProfile.major === undefined
          ? req.studentAccount.major || ''
          : studentFields.facultyName(submittedProfile.major) || cleanText(submittedProfile.major, 120),
      phone: submittedProfile.phone === undefined ? req.studentAccount.phone || '' : cleanText(submittedProfile.phone, 40)
    };
    if (profile.universityId === null) return res.status(422).json({ message: studentFields.MIU_ID_HINT });
    try {
      if (!requireLiveDatabase(res)) return;
      const updated = await StudentAccount.findOneAndUpdate(
        { email: req.studentAccount.email, sessionVersion: req.studentAccount.sessionVersion },
        { $set: profile },
        { new: true, runValidators: true }
      ).lean();
      if (!updated) return res.status(401).json({ message: 'Your session ended. Sign in again to save your profile.' });
      if (
        updated.name !== profile.name ||
        updated.universityId !== profile.universityId ||
        updated.major !== profile.major ||
        updated.phone !== profile.phone
      ) {
        return res.status(503).json({ message: 'Your profile could not be verified as saved. Please try again.' });
      }
      await syncStudentToClubs(req.studentAccount, profile);
      res.setHeader('Cache-Control', 'no-store');
      res.json(toStudentProfile(updated));
    } catch (error) {
      console.error('Student profile save failed:', error.name);
      res.status(503).json({ message: 'Your profile was not saved. Please try again.' });
    }
  });

  app.post('/api/student-auth/logout', async (req, res) => {
    const secure = secureCookieSuffix(req);
    const clearedCookies = ['miu_student', 'miu_club', 'miu_admin', 'miu_act'].map(
      name => `${name}=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/;${secure}`
    );
    try {
      if (!site.dbReady || persistence.connection.readyState !== 1) throw new Error('DATABASE_UNAVAILABLE');
      const account = await getStudentAccountFromRequest(req);
      if (account) {
        const result = await StudentAccount.updateOne(
          { email: account.email, sessionVersion: account.sessionVersion },
          { $inc: { sessionVersion: 1 } }
        );
        if (!result.modifiedCount) throw new Error('SESSION_REVOCATION_NOT_CONFIRMED');
      }
      res.setHeader('Set-Cookie', clearedCookies);
      res.status(204).end();
    } catch (error) {
      console.error('Student logout could not be verified:', error.name);
      res.setHeader('Set-Cookie', clearedCookies);
      res
        .status(503)
        .json({
          message:
            'This browser was signed out, but the session could not be revoked on the server. Try again when the database is available.'
        });
    }
  });
}

module.exports = { registerStudentAccount };
