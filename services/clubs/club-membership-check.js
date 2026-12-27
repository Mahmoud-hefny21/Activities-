// Whether someone already belongs to a club, so they cannot apply to it again. A graduate cannot apply to any club.
// A person belongs to a club when they hold one of its roles (president, vice president or committee head),
// are on its imported member roster, or have an accepted application to it.
const { staffRoleAssignments } = require('../staff/staff-google-auth');
const { graduatedAmong } = require('../graduates/graduate-check');

const CLUB_ROLES = new Set(['president', 'vice_president', 'head']);
const { norm } = require('../platform/helpers');

const MESSAGES = {
  role: 'You already have a role in this club, so you cannot apply to it.',
  member: 'You are already a member of this club, so you cannot apply to it.',
  graduate: 'You are marked as graduated, so you cannot apply to clubs.'
};

// Pure check over data already loaded: the club (with memberRoster), the accounts that may hold its roles,
// and the person's accepted applications to it. Returns 'role', 'member' or null.
function clubMembershipReason({ club, clubId, emails, accounts = [], acceptedApplications = [] }) {
  const wanted = new Set((emails || []).map(norm).filter(Boolean));
  if (!wanted.size) return null;
  const id = Number(clubId);
  const hasRole = accounts.some(
    account =>
      wanted.has(norm(account?.email)) && staffRoleAssignments(account).some(item => CLUB_ROLES.has(item.role) && item.clubId === id)
  );
  if (hasRole) return 'role';
  const onRoster = (club?.memberRoster || []).some(member => wanted.has(norm(member?.email)));
  const accepted = acceptedApplications.some(
    application => Number(application?.clubId) === id && application?.status === 'accepted' && wanted.has(norm(application?.email))
  );
  return onRoster || accepted ? 'member' : null;
}

// Loads what clubMembershipReason needs. `club` may be passed when the caller already has it with memberRoster.
async function findClubMembership({ Club, ClubAccount, Application, Graduate, clubId, emails, club = null }) {
  const list = [...new Set((emails || []).map(norm).filter(Boolean))];
  if (!list.length) return null;
  if ((await graduatedAmong(Graduate, list)).size) return 'graduate';
  const id = Number(clubId);
  const [loadedClub, accounts, acceptedApplications] = await Promise.all([
    club?.memberRoster ? club : Club.findOne({ id }).select('id memberRoster').lean(),
    ClubAccount.find({ email: { $in: list } })
      .select('email role clubId committee assignedClubIds roleAssignments')
      .lean(),
    Application.find({ clubId: id, status: 'accepted', email: { $in: list } })
      .select('clubId email status')
      .lean()
  ]);
  return clubMembershipReason({ club: loadedClub, clubId: id, emails: list, accounts, acceptedApplications });
}

// Why this email cannot have an(other) application to this club, or null. `excludeId`: the application being edited.
async function findApplicationConflict({
  Club,
  ClubAccount,
  Application,
  Graduate,
  clubId,
  club = null,
  email,
  student = null,
  excludeId = null
}) {
  const membership = await findClubMembership({ Club, ClubAccount, Application, Graduate, clubId, club, emails: [email, student?.email] });
  if (membership) return MESSAGES[membership];
  const same = [{ email }, ...(student ? [{ studentAccountId: student._id }, { email: norm(student.email) }] : [])];
  const existing = await Application.findOne({
    clubId,
    status: { $ne: 'removed' },
    ...(excludeId === null ? {} : { id: { $ne: excludeId } }),
    $or: same
  })
    .select('id')
    .lean();
  return existing ? 'You already applied to this club. See My Forms.' : null;
}

module.exports = { clubMembershipReason, findClubMembership, findApplicationConflict, MESSAGES };
