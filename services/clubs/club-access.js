// What an account may do in its club.
const headPermissions = require('./head-permissions');
const { sameCommittee, isItCommittee, isMediaHead } = require('./committee-match');

function requireClubPresident(req, res, next) {
  // The vice president runs the club like the president.
  if (!isClubOwner(req.clubAccount)) {
    return res.status(403).json({ message: 'Only the club president can manage this.' });
  }
  next();
}
const requireClubPermission = key => (req, res, next) =>
  headPermissions.headCan(req.clubAccount, key) ? next() : requireClubPresident(req, res, next);
// Every head adds and removes members of their own committee (the routes check which); the Members permission covers the whole club.
const requireMemberEditor = (req, res, next) => (req.clubAccount?.role === 'head' ? next() : requireClubPresident(req, res, next));

// The club's owners: the president and the vice presidents (including a second vice president).
// They add members and give them their committee and badge.
const isClubOwner = account => ['president', 'vice_president'].includes(account?.role);
// A club's Head of Media (a committee named with "Media": "Media", "Media & Press", "Marketing & Media"…) works on
// everything the club publishes, like the president and vice president: posts, events, booths, sponsors, stories.
// Entry permits and assigning tasks to heads stay the president's.
const canManageClubContent = account => isClubOwner(account) || isMediaHead(account);
const canManageContentType = (account, type) =>
  isClubOwner(account) ||
  (type !== 'entry_permit' && isMediaHead(account)) ||
  headPermissions.headCan(account, headPermissions.CONTENT_PERMISSION[type]);
const contentTypesFor = account => Object.keys(headPermissions.CONTENT_PERMISSION).filter(type => canManageContentType(account, type));
const canManageMembers = account => isClubOwner(account) || headPermissions.headCan(account, 'members');

// Database filter for the applications a club account may review: its own club, and for a committee head
// only its own committee. Writes use it so the permission is re-checked in the database itself.
function reviewableApplicationFilter(account, application) {
  return {
    id: application.id,
    clubId: account.clubId,
    ...(headPermissions.ownCommitteeOnly(account, 'recruitment') ? { committee: application.committee } : {})
  };
}

function accountCanReviewApplication(account, application) {
  return (
    ['president', 'vice_president', 'head'].includes(account.role) &&
    application.clubId === account.clubId &&
    (!headPermissions.ownCommitteeOnly(account, 'recruitment') || sameCommittee(application.committee, account.committee))
  );
}

// Some saved records name only the main roles: a vice president acts as the president, the MIU Events team as the
// administration. The person's own email is saved beside it.
const recordedRole = role => ({ vice_president: 'president', miu_events: 'admin' })[role] || role;

// Innovation & Technology is an IT committee too, as is Technical: the names are in committee-match.js.
function isItCommitteeHead(account) {
  return account?.role === 'head' && isItCommittee(account.committee);
}

// Only the president appoints vice presidents, so one vice president cannot add or remove another.
function requirePresidentOnly(req, res, next) {
  if (req.clubAccount?.role !== 'president')
    return res.status(403).json({ message: 'Only the club president can manage vice presidents.' });
  next();
}

function requireCommitteeRole(req, res, next) {
  const role = req.clubAccount?.role;
  if (!['pr', 'english', 'security', 'dean'].includes(role)) {
    return res.status(403).json({ message: 'Committee access only.' });
  }
  next();
}

module.exports = {
  contentTypesFor,
  canManageClubContent,
  isClubOwner,
  recordedRole,
  isItCommitteeHead,
  requireClubPresident,
  requireClubPermission,
  canManageMembers,
  requireMemberEditor,
  requirePresidentOnly,
  canManageContentType,
  requireCommitteeRole,
  accountCanReviewApplication,
  reviewableApplicationFilter
};
