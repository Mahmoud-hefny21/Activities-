// The email and password form.
const { ClubAccount, StudentAccount } = require('../../database/app-models');
const { emailMatches, passwordMatches, setAdminSessionCookie } = require('./admin-session');
const { clubPasswordMatches, setClubSessionCookie } = require('./club-cookie');
const { syncPersonToClubs } = require('./profile-sync');
const { checkLoginSourceLock, clearLoginSourceFailures, recordSuccessfulSignIn, countLoginSourceFailure } = require('./sign-in-records');
const { setStudentSessionCookie } = require('./student-session');
const { reverseAttendanceService } = require('../attendance/attendance-access');
const { secureCookieSuffix } = require('../platform/request');
const { site } = require('../platform/site-state');

function registerPasswordSignIn(app) {
  app.post('/api/auth/login', async (req, res) => {
    if (await checkLoginSourceLock(req, res)) return;
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = req.body.password;

    let adminPasswordValid = false;
    if (emailMatches(email) && typeof password === 'string') {
      try {
        adminPasswordValid = await passwordMatches(password);
      } catch (error) {
        console.error('Admin login failed:', error.name);
        return res.status(503).json({ message: 'Sign-in is temporarily unavailable. Please try again shortly.' });
      }
    }
    if (adminPasswordValid) {
      if (!(await clearLoginSourceFailures(req, res))) return;
      await recordSuccessfulSignIn('admin', email);
      setAdminSessionCookie(req, res);
      return res.json({ authenticated: true, role: 'admin', redirect: '/admin' });
    }

    let account;
    try {
      if (!site.dbReady) return res.status(503).json({ message: 'Sign-in storage is temporarily unavailable. Please try again.' });
      account = await ClubAccount.findOne({ email }).lean();
    } catch (error) {
      console.error('Club login failed:', error.name);
      return res.status(503).json({ message: 'Sign-in is temporarily unavailable. Please try again shortly.' });
    }
    if (account && typeof password === 'string' && clubPasswordMatches(password, account)) {
      if (account.role?.startsWith('custom_')) {
        try {
          account = await require('../staff/custom-staff-access').decorateCustomStaff(account);
        } catch {
          return res.status(503).json({ message: 'Role access is temporarily unavailable.' });
        }
        if (!account) return res.status(403).json({ message: 'Your dashboard assignment is no longer active.' });
      }
      if (!(await clearLoginSourceFailures(req, res))) return;
      await recordSuccessfulSignIn('club', account.email);
      await syncPersonToClubs(account.email, { staff: account });
      setClubSessionCookie(req, res, account);
      res.append('Set-Cookie', `miu_admin=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/;${secureCookieSuffix(req)}`);
      res.append('Set-Cookie', `miu_student=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/;${secureCookieSuffix(req)}`);
      const roleRedirects = {
        software_development: '/admin',
        miu_events: '/dashboards/miu-events-dashboard.html',
        supervisor: '/dashboards/supervisor-dashboard.html',
        president: '/club-dashboard',
        vice_president: '/club-dashboard',
        head: '/club-dashboard',
        pr: '/dashboards/pr-dashboard.html',
        english: '/dashboards/english-dashboard.html',
        security: '/dashboards/security-dashboard.html',
        sso: '/dashboards/sso-dashboard.html',
        dean: '/dashboards/dean-dashboard.html'
      };
      return res.json({
        authenticated: true,
        role: account.role,
        redirect: roleRedirects[account.role] || require('../staff/staff-google-auth').staffRoute(account.role) || '/club-login'
      });
    }

    if (account) {
      if (await countLoginSourceFailure(req, res)) return;
      return res.status(401).json({ message: 'Incorrect email or password.' });
    }
    const studentAccount = site.dbReady
      ? await StudentAccount.findOne({ email })
          .lean()
          .catch(error => {
            console.error('Student login failed:', error.name);
            return null;
          })
      : null;
    if (studentAccount && typeof password === 'string' && clubPasswordMatches(password, studentAccount)) {
      if (!(await clearLoginSourceFailures(req, res))) return;
      req.securityActor = { email: studentAccount.email, role: 'student' };
      await recordSuccessfulSignIn('student', studentAccount.email);
      await syncPersonToClubs(studentAccount.email);
      await reverseAttendanceService.bindDevice(studentAccount, req, res);
      setStudentSessionCookie(req, res, studentAccount);
      res.append('Set-Cookie', `miu_club=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/;${secureCookieSuffix(req)}`);
      res.append('Set-Cookie', `miu_admin=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/;${secureCookieSuffix(req)}`);
      return res.json({ authenticated: true, role: 'student', redirect: '/' });
    }

    if (await countLoginSourceFailure(req, res)) return;
    return res.status(401).json({ message: 'Incorrect email or password.' });
  });
}

module.exports = { registerPasswordSignIn };
