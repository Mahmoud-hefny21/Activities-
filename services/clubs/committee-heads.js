const crypto = require('node:crypto');
const { staffRoleAssignments } = require('../staff/staff-google-auth');

// A committee head is a { role: 'head', clubId, committee } role assignment, so one
// MIU Google account can head committees in several clubs (one committee per club)
// alongside any other staff roles it already holds. Several accounts can share one committee
// (a head and co-heads); a club's president or vice president can also head one.
const { fail } = require('../platform/helpers');
const headFilter = clubId => ({ $or: [{ role: 'head', clubId }, { roleAssignments: { $elemMatch: { role: 'head', clubId } } }] });

function headsOf(accounts, clubId = null) {
  return accounts.flatMap(account =>
    staffRoleAssignments(account)
      .filter(item => item.role === 'head' && (clubId === null || item.clubId === clubId))
      .map(item => ({
        clubId: item.clubId,
        email: account.email,
        committee: item.committee,
        ...(item.permissions ? { permissions: item.permissions } : {})
      }))
  );
}

async function listHeads(ClubAccount, clubId = null, session = null) {
  const filter = clubId === null ? { $or: [{ role: 'head' }, { 'roleAssignments.role': 'head' }] } : headFilter(clubId);
  const query = ClubAccount.find(filter).select('email role clubId committee assignedClubIds roleAssignments');
  if (session) query.session(session);
  return headsOf(await query.lean(), clubId);
}

// The account's own role is the first of its roles.
const roleFields = assignments => {
  const [{ role, clubId, assignedClubIds, committee }] = assignments;
  return { role, clubId, assignedClubIds, committee, roleAssignments: assignments };
};

// Sessions stay valid when roles change: every request reads the roles again, so a removed role stops working at once.
async function saveAssignments(ClubAccount, session, existing, email, assignments) {
  const versionFilter =
    existing?.sessionVersion == null
      ? { $or: [{ sessionVersion: { $exists: false } }, { sessionVersion: null }] }
      : { sessionVersion: existing.sessionVersion };
  if (!assignments.length) {
    const result = await ClubAccount.deleteOne({ _id: existing._id, ...versionFilter }, { session });
    if (result.deletedCount !== 1) throw fail(409, 'This account changed. Refresh and try again.');
    return null;
  }
  const fields = roleFields(assignments);
  if (!existing) {
    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = crypto.scryptSync(crypto.randomBytes(48).toString('base64url'), salt, 64).toString('hex');
    const [created] = await ClubAccount.create([{ email, ...fields, salt, passwordHash, sessionVersion: 0 }], { session });
    return created.toObject();
  }
  const saved = await ClubAccount.findOneAndUpdate(
    { _id: existing._id, ...versionFilter },
    { $set: fields },
    { session, new: true, runValidators: true }
  ).lean();
  if (!saved) throw fail(409, 'This account changed. Refresh and try again.');
  return saved;
}

async function addHead({ ClubAccount, session, email, clubId, committee, blockedEmail }) {
  if (blockedEmail(email)) throw fail(400, 'Use a staff MIU Google account rather than the administrator account.');
  const existing = await ClubAccount.findOne({ email }).session(session).lean();
  const assignments = staffRoleAssignments(existing);
  if (existing && !assignments.length) throw fail(409, 'That email already has an account that cannot take a committee role.');
  if (assignments.some(item => item.role === 'head' && item.clubId === clubId)) {
    throw fail(409, 'This person already heads a committee in this club.');
  }
  return saveAssignments(ClubAccount, session, existing, email, [...assignments, { role: 'head', clubId, assignedClubIds: [], committee }]);
}

async function removeClubRole({ ClubAccount, session, email, clubId }, role, missing) {
  const existing = await ClubAccount.findOne({ email }).session(session).lean();
  const assignments = staffRoleAssignments(existing);
  const remaining = assignments.filter(item => !(item.role === role && item.clubId === clubId));
  if (!existing || remaining.length === assignments.length) throw fail(404, missing);
  return saveAssignments(ClubAccount, session, existing, email, remaining);
}
const removeHead = args => removeClubRole(args, 'head', 'Committee head not found.');
// The two roles that lead a club: president and vice president.
const LEADER_NAMES = { president: 'president', vice_president: 'vice president' };
const removeLeader = ({ role, ...args }) =>
  removeClubRole(args, role, `${role === 'president' ? 'President' : 'Vice president'} not found.`);

// A graduate gives up every club role at once; other staff roles stay.
const isClubRole = item => ['president', 'vice_president', 'head'].includes(item.role);
async function removeClubRoles({ ClubAccount, session, email }) {
  const existing = await ClubAccount.findOne({ email }).session(session).lean();
  return saveAssignments(
    ClubAccount,
    session,
    existing,
    email,
    staffRoleAssignments(existing).filter(item => !isClubRole(item))
  );
}
// The graduation is undone. account: as it was before it. Club roles return to their old places among the roles; the
// other staff roles stay as they are today.
async function restoreClubRoles({ ClubAccount, session, account }) {
  const existing = await ClubAccount.findOne({ email: account.email }).session(session).lean();
  const today = staffRoleAssignments(existing),
    same = (a, b) => a.role === b.role && a.clubId === b.clubId;
  const before = staffRoleAssignments(account)
    .map(item => (isClubRole(item) ? item : today.find(role => same(role, item))))
    .filter(Boolean);
  const others = today.filter(role => !before.some(item => same(item, role)));
  // Without the full account (an old graduation) the old places are not known: today's first role stays the first.
  const assignments = account.passwordHash ? [...before, ...others] : [...others, ...before];
  if (existing || !account.passwordHash) return saveAssignments(ClubAccount, session, existing, account.email, assignments);
  // The account was closed with its last role: the same one opens again, and sessions from before stay ended.
  const { __v, updatedAt, ...closed } = account;
  const [created] = await ClubAccount.create(
    [{ ...closed, ...roleFields(assignments), sessionVersion: (Number(account.sessionVersion) || 0) + 1 }],
    { session }
  );
  return created.toObject();
}

async function listLeaders(ClubAccount, clubId, role, session = null) {
  const query = ClubAccount.find({ $or: [{ role, clubId }, { roleAssignments: { $elemMatch: { role, clubId } } }] }).select(
    'email role clubId committee assignedClubIds roleAssignments'
  );
  if (session) query.session(session);
  return (await query.lean())
    .filter(account => staffRoleAssignments(account).some(item => item.role === role && item.clubId === clubId))
    .map(account => ({ email: account.email }));
}

// A co-vice president is a second person with the same vice_president role.
async function addLeader({ ClubAccount, session, email, clubId, role, blockedEmail }) {
  const name = LEADER_NAMES[role];
  if (blockedEmail(email)) throw fail(400, 'Use a staff MIU Google account rather than the administrator account.');
  const existing = await ClubAccount.findOne({ email }).session(session).lean();
  const assignments = staffRoleAssignments(existing);
  if (existing && !assignments.length) throw fail(409, 'That email already has an account that cannot take a club role.');
  const held = assignments.find(item => item.role === role);
  if (held)
    throw fail(
      409,
      held.clubId === clubId
        ? `This person is already ${role === 'president' ? 'the' : 'a'} ${name} of this club.`
        : `This person is already the ${name} of another club.`
    );
  if (assignments.some(item => item.role === 'president' && item.clubId === clubId))
    throw fail(409, 'This person is already the president of this club.');
  if (assignments.some(item => item.role === 'supervisor' && item.assignedClubIds.includes(clubId))) {
    throw fail(409, `The club's Faculty Advisor cannot also be its ${name}.`);
  }
  // Someone promoted in this club gives up the role below: a head can be made head again afterwards.
  const below = item => item.clubId === clubId && ['head', 'vice_president'].includes(item.role),
    at = assignments.findIndex(below);
  const roles = assignments.filter(item => !below(item));
  roles.splice(at < 0 ? roles.length : at, 0, { role, clubId, assignedClubIds: [], committee: '' });
  return saveAssignments(ClubAccount, session, existing, email, roles);
}

async function updateHead({ ClubAccount, session, oldEmail, email, clubId, committee, blockedEmail }) {
  const existing = await ClubAccount.findOne({ email: oldEmail }).session(session).lean();
  const assignments = staffRoleAssignments(existing);
  const current = assignments.find(item => item.role === 'head' && item.clubId === clubId);
  if (!current) throw fail(404, 'Committee head not found.');
  if (email === oldEmail) {
    return saveAssignments(
      ClubAccount,
      session,
      existing,
      email,
      assignments.map(item => (item === current ? { ...item, committee } : item))
    );
  }
  // A different email is a different person: move this club's head role to them.
  await removeHead({ ClubAccount, session, email: oldEmail, clubId });
  return addHead({ ClubAccount, session, email, clubId, committee, blockedEmail });
}

// The president or a vice president gives one head extra permissions in this club, or takes them away.
async function setHeadPermissions({ ClubAccount, session, email, clubId, permissions }) {
  const existing = await ClubAccount.findOne({ email }).session(session).lean();
  const assignments = staffRoleAssignments(existing);
  const current = assignments.find(item => item.role === 'head' && item.clubId === clubId);
  if (!current) throw fail(404, 'Committee head not found.');
  const { permissions: previous, ...head } = current;
  return saveAssignments(
    ClubAccount,
    session,
    existing,
    email,
    assignments.map(item => (item === current ? { ...head, ...(permissions.length ? { permissions } : {}) } : item))
  );
}

module.exports = {
  headsOf,
  listHeads,
  setHeadPermissions,
  addHead,
  updateHead,
  removeHead,
  removeClubRoles,
  restoreClubRoles,
  listLeaders,
  addLeader,
  removeLeader
};
