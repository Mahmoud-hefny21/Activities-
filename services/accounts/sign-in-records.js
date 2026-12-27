// Notes the last sign-in of an account, and locks the sign-in after wrong passwords.
const { ClubAccount, StudentAccount, LoginAttempt, AdminAuthState } = require('../../database/app-models');
const { site, writePrivateClubAccountsFile, sessionSecret } = require('../platform/site-state');

// Count unique accounts that have successfully signed in. Tracking errors never
// interrupt authentication; the admin card reports accounts, not live sessions.
async function recordSuccessfulSignIn(accountType, emailValue) {
  const email = String(emailValue || '')
    .trim()
    .toLowerCase();
  if (!email) return;
  const lastLoginAt = new Date();
  try {
    if (accountType === 'admin') {
      if (site.dbReady) {
        site.adminAuthState =
          (await AdminAuthState.findOneAndUpdate({ email }, { $set: { lastLoginAt } }, { new: true }).lean()) || site.adminAuthState;
      }
      return;
    }
    if (accountType === 'club') {
      if (site.dbReady) {
        await ClubAccount.updateOne({ email }, { $set: { lastLoginAt } });
      } else {
        const account = site.clubAccounts.find(item => item.email === email);
        if (account) {
          account.lastLoginAt = lastLoginAt.toISOString();
          writePrivateClubAccountsFile();
        }
      }
      return;
    }
    if (accountType === 'student' && site.dbReady) {
      await StudentAccount.updateOne({ email }, { $set: { lastLoginAt } });
    }
  } catch (error) {
    console.error('Successful sign-in tracking failed:', error.name);
  }
}

const { checkLoginSourceLock, countLoginSourceFailure, clearLoginSourceFailures } = require('../security/login-lock').createLoginLock({
  LoginAttempt,
  databaseReady: () => site.dbReady,
  sessionSecret
});

module.exports = { checkLoginSourceLock, clearLoginSourceFailures, recordSuccessfulSignIn, countLoginSourceFailure };
