// A person's profile and their clubs know the same details.
const { personNameCase } = require('../clubs/excel-autofix');
const persistence = require('../../database');
const { cleanText } = require('../platform/helpers');
const { Club, Application, StudentAccount } = require('../../database/app-models');
const { Graduate } = require('../graduates/graduate-models');
const { refuseGraduates } = require('../graduates/graduate-check');
const memberBadges = require('../clubs/member-badges');
const { clubRolesOf, refreshCachedBadges } = require('../clubs/club-roles');
const { inTransaction } = require('../platform/live-database');
const { site } = require('../platform/site-state');

// What a student saves in their own profile reaches every club they are in.
function syncStudentToClubs(before, saved) {
  return require('./student-profile-sync').syncRostersFromStudent(
    { Club, Application, persistence, clubs: site.clubs, applications: site.applications },
    before,
    { ...before, ...saved }
  );
}

// Someone signed in, or got a new club: the president, vice presidents and heads are in their club's members list, and what their clubs
// do not know about them is filled in from their profile. A failure is only logged, so it never stops the sign-in.
// googleName: only for a staff account whose person has no student account; it fills a blank name.
async function syncPersonToClubs(emailValue, { staff = null, googleName = '' } = {}) {
  const email = String(emailValue || '')
    .trim()
    .toLowerCase();
  try {
    const roles = require('../staff/staff-google-auth').staffRoleAssignments(staff);
    const leads = roles.some(item => item.role === 'software_development')
      ? []
      : roles.filter(item => memberBadges.LEADER_ROLES.includes(item.role));
    for (const clubId of new Set(leads.map(item => item.clubId))) {
      if (
        (await Club.exists({ id: clubId, 'memberRoster.email': email })) ||
        (await Application.exists({ clubId, email, status: 'accepted' }))
      )
        continue;
      const badges = await inTransaction(async session => {
        await refuseGraduates(Graduate, [email], session);
        const opened = await memberBadges.openBadges({ Club, Application, StudentAccount, clubId, session });
        return (await memberBadges.joinLeader(opened, email, await clubRolesOf(clubId, email, session))) && opened;
      });
      if (badges) refreshCachedBadges(clubId, badges, [email]);
    }
    let account = await StudentAccount.findOne({ email }).lean();
    if (account) account = await hydrateStudentProfile(account);
    const profile = account || { email, name: personNameCase(cleanText(googleName, 160)) };
    await require('./student-profile-sync').syncRostersFromStudent(
      { Club, Application, persistence, clubs: site.clubs, applications: site.applications },
      profile,
      profile
    );
  } catch (error) {
    console.error('A person was not brought up to date in their clubs:', error.name);
  }
}

function hydrateStudentProfile(account) {
  return require('./student-profile-sync').hydrateStudentProfileFromRosters(Club, StudentAccount, account, Application);
}

function toStudentProfile(account) {
  return {
    name: account.name || '',
    email: account.email || '',
    universityId: account.universityId || '',
    major: account.major || '',
    phone: account.phone || ''
  };
}

module.exports = { syncStudentToClubs, hydrateStudentProfile, syncPersonToClubs, toStudentProfile };
