// What a president or vice president may give one committee head or co-head on top of their own committee's work.
// Saved as `permissions` on the head's role in that club, so a permission never reaches another club, and every
// request reads it again, so taking it away works at once. The dashboard shows the same list (head-permissions.json).
const PERMISSIONS = require('./head-permissions.json');
const KEYS = PERMISSIONS.map(item => item.key);

const cleanPermissions = list => (Array.isArray(list) ? KEYS.filter(key => list.includes(key)) : []);

function headPermissions(account) {
  if (account?.role !== 'head') return [];
  return cleanPermissions(
    account.roleAssignments?.find(item => item?.role === 'head' && Number(item.clubId) === Number(account.clubId))?.permissions
  );
}
const headCan = (account, key) => headPermissions(account).includes(key);
// A head who works on their own committee only, because this permission was not given to them.
const ownCommitteeOnly = (account, key) => account?.role === 'head' && !headCan(account, key);

// The permission each kind of club content belongs to.
const CONTENT_PERMISSION = {
  event: 'events',
  year_plan: 'events',
  feed: 'media',
  sponsor: 'sponsors',
  booth: 'booths',
  entry_permit: 'entry_permits'
};

// { value } or { error } for a submitted list: unknown names are refused, never ignored.
function validatePermissions(list) {
  if (!Array.isArray(list) || list.some(key => !KEYS.includes(key))) return { error: 'Choose permissions from the list.' };
  return { value: cleanPermissions(list) };
}

module.exports = { KEYS, CONTENT_PERMISSION, cleanPermissions, headPermissions, headCan, ownCommitteeOnly, validatePermissions };
