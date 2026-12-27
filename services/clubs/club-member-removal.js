const { norm } = require('../platform/helpers');

// Someone in the roster and with an accepted application is one member.
const peopleIn = (...lists) => new Set(lists.flat().map(member => norm(member.email) || `id:${member.id}`)).size;

// Ends the memberships `matches` picks, in one club and inside the caller's transaction. Nothing is deleted: accepted
// applications become "removed" and `entry` joins the club's removedMembers. Answers the ids of those applications.
async function endMembership({ Application, session, club, accepted, matches, entry }) {
  const removedApplications = accepted.filter(matches).map(member => member.id);
  // An accepted application grants membership throughout the site. Revoke that
  // status, retaining the application and its interview/attendance history.
  if (removedApplications.length) {
    await Application.updateMany(
      { clubId: club.id, status: 'accepted', id: { $in: removedApplications } },
      { $set: { status: 'removed' }, $unset: { studentClubKey: 1 } },
      { session, runValidators: true }
    );
  }
  const remainingRoster = Array.from(club.memberRoster || []).filter(member => !matches(member));
  club.memberRoster = remainingRoster;
  club.removedMembers = [
    ...(club.removedMembers || []),
    { ...entry, applicationIds: removedApplications, status: 'removed', removedAt: new Date() }
  ];
  club.members = peopleIn(
    remainingRoster,
    accepted.filter(member => !matches(member))
  );
  await club.save({ session });
  return removedApplications;
}

// Takes that back: members return to the roster, and the entry `isEnded` finds stays in removedMembers with the day it was
// undone. The caller has already accepted the applications again.
async function restoreMembership({ Club, Application, session, clubId, members, isEnded }) {
  const club = await Club.findOne({ id: clubId }).select('id members memberRoster removedMembers').session(session);
  const accepted = await Application.find({ clubId, status: 'accepted' }).select('id email').session(session).lean();
  club.memberRoster = [...Array.from(club.memberRoster || []), ...members];
  club.removedMembers = (club.removedMembers || []).map(entry => (isEnded(entry) ? { ...entry, restoredAt: new Date() } : entry));
  club.members = peopleIn(club.memberRoster, accepted);
  await club.save({ session });
  return club;
}

// The same change in the lists the server keeps in memory.
function refreshCachedMembership({ clubs, applications }, club, removedApplications) {
  const cachedClub = clubs.find(item => item.id === club.id);
  if (cachedClub)
    Object.assign(cachedClub, { memberRoster: club.memberRoster, removedMembers: club.removedMembers, members: club.members });
  for (const application of applications) {
    if (application.clubId === club.id && removedApplications.includes(application.id)) {
      application.status = 'removed';
      delete application.studentClubKey;
    }
  }
}

function registerClubMemberRemoval(
  app,
  {
    requireClubAuth,
    requireClubPresident,
    requireLiveDatabase,
    persistence,
    Club,
    Application,
    clubs,
    applications,
    removeAccess = async () => {},
    afterRemoval = async () => {}
  }
) {
  // req.clubAccount: { role, clubId } of whoever removes; removeAccess decides whom they may remove.
  async function removeMember(req, res) {
    const memberId = String(req.params.memberId || '').trim();
    if (!memberId || memberId.length > 100) return res.status(400).json({ message: 'Invalid member.' });
    const applicationId = memberId.startsWith('application-') ? Number(memberId.slice(12)) : null;
    if (applicationId !== null && (!Number.isSafeInteger(applicationId) || applicationId <= 0)) {
      return res.status(400).json({ message: 'Invalid member.' });
    }
    let session;
    try {
      if (!requireLiveDatabase(res)) return;
      session = await persistence.startSession();
      let result;
      await session.withTransaction(async () => {
        result = null;
        const clubId = req.clubAccount.clubId;
        const club = await Club.findOne({ id: clubId }).select('id members memberRoster removedMembers').session(session);
        if (!club) return;
        const accepted = await Application.find({ clubId, status: 'accepted' })
          .select('id email studentName committee memberPosition')
          .session(session)
          .lean();
        const roster = Array.from(club.memberRoster || []);
        const target =
          applicationId === null ? roster.find(member => member.id === memberId) : accepted.find(member => member.id === applicationId);
        if (!target) return;
        const email = norm(target.email);
        const matches = member => member === target || (email && norm(member.email) === email);
        const matchingApplications = accepted.filter(matches);
        // The committees the person is in, as the members list shows them: an accepted application is newer than the roster.
        const committees = (matchingApplications.length ? matchingApplications : roster.filter(matches)).map(member => member.committee);
        await removeAccess({ account: req.clubAccount, email, position: target.position || target.memberPosition, committees, session });
        const removedApplications = await endMembership({
          Application,
          session,
          club,
          accepted,
          matches,
          entry: {
            id: memberId,
            name: target.name || target.studentName || '',
            email,
            committee: target.committee || '',
            position: target.position || target.memberPosition || 'Member',
            source: applicationId === null ? 'manual' : 'accepted-application'
          }
        });
        result = { email, club, removedApplications };
      });
      if (!result) return res.status(404).json({ message: 'Member not found in your club.' });
      refreshCachedMembership({ clubs, applications }, result.club, result.removedApplications);
      await afterRemoval(result.email);
      return res.json({ deleted: true, message: 'Member removed from this club.', totalCount: result.club.members });
    } catch (error) {
      if (error.status) return res.status(error.status).json({ message: error.message });
      console.error('Club member removal failed:', {
        name: error.name,
        code: error.code,
        number: error.number,
        fields: Object.keys(error.errors || {})
      });
      return res.status(503).json({ message: 'Could not remove this member right now. Refresh the list before retrying.' });
    } finally {
      if (session) await session.endSession();
    }
  }
  app.delete('/api/club/members/:memberId', requireClubAuth, requireClubPresident, removeMember);
  return removeMember;
}

module.exports = { registerClubMemberRemoval, endMembership, restoreMembership, refreshCachedMembership };
