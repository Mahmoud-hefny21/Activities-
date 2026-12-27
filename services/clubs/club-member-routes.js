// The members of a club: the list, adding and editing.
const crypto = require('crypto');
const { cleanText } = require('../platform/helpers');
const { Club, Application, StudentAccount } = require('../../database/app-models');
const headPermissions = require('./head-permissions');
const { sameCommittee } = require('./committee-match');
const { Graduate } = require('../graduates/graduate-models');
const { refuseGraduates } = require('../graduates/graduate-check');
const clubCommittees = require('./club-committees');
const { requireClubAuth } = require('../accounts/club-session');
const { isClubOwner, canManageMembers, requireMemberEditor } = require('./club-access');
const { clubCommitteeNames, clubBadgeNames } = require('./club-committee-list');
const { buildClubMemberListing, sendAllClubMembersWorkbook, getClubMemberDirectory } = require('./club-member-list');
const { applyBadgeAccess, isClubLeader, leadersOnlyByOwner, vicePresidentOnlyByPresident } = require('./club-roles');
const { getInterviewFormScope, getInterviewFormSections } = require('./interview-forms');
const { requireLiveDatabase } = require('../platform/live-database');
const { site } = require('../platform/site-state');

function registerClubMembers(app) {
  app.get('/api/club/members', requireClubAuth, async (req, res) => {
    if (!isClubOwner(req.clubAccount) && req.clubAccount.role !== 'head') {
      return res.status(403).json({ message: 'Only the club president, vice president and committee heads can view club members.' });
    }
    try {
      if (!requireLiveDatabase(res)) return;
      const [club, acceptedApplications] = await Promise.all([
        Club.findOne({ id: req.clubAccount.clubId }).select('id name members memberRoster committeeAvailability applicationFields').lean(),
        Application.find({ clubId: req.clubAccount.clubId, status: 'accepted' })
          .select('id studentName email universityId major phone committee memberPosition unassignedFrom updatedAt')
          .sort({ updatedAt: -1 })
          .lean()
      ]);
      if (!club) return res.status(404).json({ message: 'Club not found.' });
      const cachedClub = site.clubs.find(item => item.id === req.clubAccount.clubId);
      if (cachedClub) {
        cachedClub.memberRoster = club.memberRoster || [];
        cachedClub.committeeAvailability = club.committeeAvailability || [];
      }
      const committees = clubCommitteeNames(req.clubAccount.clubId, club.memberRoster || [], acceptedApplications, club);
      const badges = clubBadgeNames(club.memberRoster || [], acceptedApplications);
      const listing = buildClubMemberListing(club, acceptedApplications);
      const committeeBadgeMap = new Map();
      const committeeCounts = new Map();
      const committeeLabels = new Map(committees.map(name => [name.toLowerCase(), name]));
      for (const member of listing.members) {
        const rawCommittee = String(member.committee || '').trim();
        const comm = committeeLabels.get(rawCommittee.toLowerCase()) || rawCommittee;
        const pos = String(member.position || '').trim();
        if (comm) {
          committeeCounts.set(comm, (committeeCounts.get(comm) || 0) + 1);
          if (!committeeBadgeMap.has(comm)) committeeBadgeMap.set(comm, new Map());
          if (pos) {
            const map = committeeBadgeMap.get(comm);
            if (!map.has(pos.toLowerCase())) map.set(pos.toLowerCase(), pos);
          }
        }
      }
      const committeeBadges = Object.fromEntries(
        [...committeeBadgeMap.entries()].map(([comm, map]) => {
          if (!map.has('member')) map.set('member', 'Member');
          return [comm, [...map.values()].sort((a, b) => a.localeCompare(b))];
        })
      );
      const isHead = headPermissions.ownCommitteeOnly(req.clubAccount, 'members');
      const visibleMembers = isHead
        ? listing.members.filter(member => sameCommittee(member.committee, req.clubAccount.committee))
        : listing.members;
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        clubId: listing.id,
        clubName: club.name,
        committee: isHead ? req.clubAccount.committee : '',
        // Their committee was taken away: the page asks for a new one.
        members: clubCommittees.markWaiting(visibleMembers),
        totalCount: isHead ? visibleMembers.length : listing.totalCount,
        committees,
        badges,
        committeeBadges,
        committeeCounts: Object.fromEntries(committeeCounts),
        canManage: canManageMembers(req.clubAccount)
      });
    } catch (error) {
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'Could not load club members right now.' });
    }
  });

  // A member's badge is "committee · position". The club's owners can set both; a committee head can set
  // the position of members in their own committee only.
  app.patch('/api/club/members/:memberId', requireClubAuth, async (req, res) => {
    if (!isClubOwner(req.clubAccount) && req.clubAccount.role !== 'head') {
      return res.status(403).json({ message: 'Only the club president, vice president and committee heads can edit member badges.' });
    }
    const memberId = cleanText(req.params.memberId, 100);
    const position = cleanText(req.body.position, 100);
    const requestedCommittee = cleanText(req.body.committee, 100);
    if (!position) return res.status(400).json({ message: 'Enter the member’s role.' });
    if (requestedCommittee && !canManageMembers(req.clubAccount))
      return res.status(403).json({ message: 'Only the club president or vice president can move a member to another committee.' });
    // The president, vice presidents and other officers are on the Board, whatever committee they were in.
    const boardBadge = require('./member-badges').isBoardBadge(position);
    if (boardBadge && !isClubOwner(req.clubAccount))
      return res.status(403).json({ message: 'Only the club president or vice president can give a Board badge.' });
    try {
      if (!requireLiveDatabase(res)) return;
      let committee = boardBadge ? 'Board' : '';
      if (requestedCommittee && !boardBadge) {
        const [rosterClub, accepted] = await Promise.all([
          Club.findOne({ id: req.clubAccount.clubId }).select('memberRoster.committee committeeAvailability applicationFields').lean(),
          Application.find({ clubId: req.clubAccount.clubId, status: 'accepted' }).select('committee').lean()
        ]);
        committee =
          clubCommitteeNames(req.clubAccount.clubId, rosterClub?.memberRoster || [], accepted, rosterClub).find(
            name => name.toLowerCase() === requestedCommittee.toLowerCase()
          ) || '';
        if (!committee) return res.status(400).json({ message: 'Choose a committee of this club.' });
      }
      // A member who waits for a committee stays marked when only the badge changes: the form sends "General" again.
      const assigned = committee && committee.toLowerCase() !== 'general';
      // Vice President and Head badges are given and taken away together with their dashboard.
      await applyBadgeAccess(req.clubAccount, memberId, position, committee);
      if (memberId.startsWith('application-')) {
        const applicationId = Number(memberId.slice('application-'.length));
        if (!Number.isSafeInteger(applicationId)) return res.status(400).json({ message: 'Invalid member.' });
        const filter = { id: applicationId, clubId: req.clubAccount.clubId, status: 'accepted' };
        if (headPermissions.ownCommitteeOnly(req.clubAccount, 'members')) {
          // The committee as written on the application, so a head of "IT" can edit an "Innovation & Technology" member.
          const current = await Application.findOne(filter).select('committee').lean();
          if (!current || !sameCommittee(current.committee, req.clubAccount.committee))
            return res.status(404).json({ message: 'Accepted member not found in your committee.' });
          filter.committee = current.committee;
        }
        const application = await Application.findOneAndUpdate(
          filter,
          {
            $set: { memberPosition: position, ...(committee ? { committee, ...(assigned ? { unassignedFrom: '' } : {}) } : {}) }
          },
          { new: true, runValidators: true }
        );
        if (!application) return res.status(404).json({ message: 'Accepted member not found in your committee.' });
        const cached = site.applications.find(item => item.id === applicationId);
        if (cached) Object.assign(cached, { memberPosition: position, committee: application.committee });
        return res.json({
          member: {
            id: memberId,
            name: application.studentName,
            email: application.email,
            committee: application.committee,
            position: application.memberPosition
          }
        });
      }

      const club = await Club.findOne({ id: req.clubAccount.clubId }).select('memberRoster');
      if (!club) return res.status(404).json({ message: 'Club not found.' });
      const member = club.memberRoster.find(
        item =>
          item.id === memberId &&
          (!headPermissions.ownCommitteeOnly(req.clubAccount, 'members') || sameCommittee(item.committee, req.clubAccount.committee))
      );
      if (!member) return res.status(404).json({ message: 'Member not found in your committee.' });
      member.position = position;
      if (committee) Object.assign(member, { committee, ...(assigned ? { unassignedFrom: undefined } : {}) });
      await club.save();
      const cachedClub = site.clubs.find(item => item.id === req.clubAccount.clubId);
      if (cachedClub) cachedClub.memberRoster = club.memberRoster || [];
      return res.json({
        member: { id: member.id, name: member.name, email: member.email, committee: member.committee, position: member.position }
      });
    } catch (error) {
      if (error.status) return res.status(error.status).json({ message: error.message });
      console.error('Database operation failed:', error.name);
      return res.status(503).json({ message: 'Could not update this member right now.' });
    }
  });

  // The club's owners, and a head for their own committee, add a member by their MIU email; the club then appears on that student's dashboard
  // (My clubs) with the committee and badge given here, like every other member.
  app.post('/api/club/members', requireClubAuth, requireMemberEditor, async (req, res) => {
    const club = site.clubs.find(item => item.id === req.clubAccount.clubId);
    if (!club) return res.status(404).json({ message: 'Club not found.' });
    try {
      if (!requireLiveDatabase(res)) return;
      const [persistedClub, acceptedCommittees] = await Promise.all([
        Club.findOne({ id: req.clubAccount.clubId })
          .select('interviewForms memberRoster.committee committeeAvailability applicationFields')
          .lean(),
        Application.find({ clubId: req.clubAccount.clubId, status: 'accepted' }).select('committee').lean()
      ]);
      if (!persistedClub) return res.status(404).json({ message: 'Club not found.' });
      const committees = clubCommitteeNames(req.clubAccount.clubId, persistedClub.memberRoster || [], acceptedCommittees, persistedClub);
      // A head adds to their own committee only, written the way the club already writes it.
      const ownCommittee =
        headPermissions.ownCommitteeOnly(req.clubAccount, 'members') &&
        (committees.find(name => sameCommittee(name, req.clubAccount.committee)) || req.clubAccount.committee);
      if (ownCommittee && !sameCommittee(req.body?.committee, ownCommittee))
        return res.status(403).json({ message: `You can add members only to ${ownCommittee}.` });
      const interviewScope = getInterviewFormScope(req.clubAccount);
      const interviewSections = getInterviewFormSections(persistedClub.interviewForms, interviewScope);
      const questions = interviewSections.flatMap(section => section.questions || []);
      let memberDetails;
      try {
        memberDetails = require('./club-member-intake').validateDirectMember(
          ownCommittee ? { ...req.body, committee: ownCommittee } : req.body || {},
          ownCommittee ? [ownCommittee] : committees,
          questions,
          require('./club-questions').validateAnswers
        );
      } catch (error) {
        return res.status(400).json({ message: error.message });
      }
      const { isBoardBadge, isViceBadge, isHeadTitle } = require('./member-badges');
      if (!isClubOwner(req.clubAccount) && isClubLeader([], memberDetails.position))
        return res.status(403).json({ message: leadersOnlyByOwner().message });
      if (isBoardBadge(memberDetails.position)) memberDetails.committee = 'Board';
      // A new vice president or head is saved as a plain member first; the badge and its dashboard then come together.
      const vice = isViceBadge(memberDetails.position);
      const accessBadge =
        vice || isHeadTitle(memberDetails.position) ? { position: memberDetails.position, committee: memberDetails.committee } : null;
      if (vice && req.clubAccount.role !== 'president') return res.status(403).json({ message: vicePresidentOnlyByPresident().message });
      if (accessBadge && !vice && memberDetails.committee.toLowerCase() === 'general')
        return res.status(400).json({ message: 'Choose the committee this head will manage.' });
      if (accessBadge) Object.assign(memberDetails, { position: 'Member', committee: vice ? 'General' : memberDetails.committee });
      const existingRosterMember = await Club.exists({ id: req.clubAccount.clubId, 'memberRoster.email': memberDetails.email });
      const existingAcceptedApplication = await Application.exists({
        clubId: req.clubAccount.clubId,
        email: memberDetails.email,
        status: 'accepted'
      });
      if (existingRosterMember || existingAcceptedApplication)
        return res.status(409).json({ message: 'This person is already listed as a member of the club.' });
      await refuseGraduates(Graduate, [memberDetails.email]);
      const member = { id: crypto.randomBytes(16).toString('hex'), ...memberDetails, createdAt: new Date().toISOString() };
      const savedClub = await Club.findOneAndUpdate(
        { id: req.clubAccount.clubId, 'memberRoster.email': { $ne: member.email } },
        { $push: { memberRoster: member }, $inc: { members: 1 } },
        { new: true, runValidators: true }
      ).select('id members memberRoster');
      if (!savedClub) {
        const clubStillExists = await Club.exists({ id: req.clubAccount.clubId });
        return clubStillExists
          ? res.status(409).json({ message: 'This person is already listed as a member of the club.' })
          : res.status(404).json({ message: 'Club not found.' });
      }
      const savedMember = savedClub.memberRoster?.find(item => item.id === member.id);
      if (
        !savedMember ||
        savedMember.email !== member.email ||
        savedMember.universityId !== member.universityId ||
        savedMember.interviewAnswers?.length !== member.interviewAnswers.length
      )
        return res.status(503).json({ message: 'Could not confirm the member was saved. Please retry.' });
      club.members = Number(savedClub.members) || (Number(club.members) || 0) + 1;
      club.memberRoster = [...(club.memberRoster || []), member];
      const memberPayload = savedMember.toObject ? savedMember.toObject() : member;
      await require('../accounts/student-profile-sync').syncStudentProfileFromMember(StudentAccount, memberPayload);
      if (accessBadge) {
        try {
          await applyBadgeAccess(req.clubAccount, member.id, accessBadge.position, accessBadge.committee);
          Object.assign(memberPayload, accessBadge);
        } catch (error) {
          if (!error.status) console.error('Badge access change failed:', error.name);
          return res
            .status(error.status || 503)
            .json({
              message: `${member.name} was added as a member, but not as ${accessBadge.position}: ${error.status ? error.message : 'please set the badge again.'}`
            });
        }
      }
      res.status(201).json({ member: memberPayload, totalCount: club.members });
    } catch (error) {
      if (error.status) return res.status(error.status).json({ message: error.message });
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'Could not add this member right now.' });
    }
  });

  app.get(
    '/api/committee/club-members.xlsx',
    requireClubAuth,
    (req, res, next) =>
      req.clubAccount?.role === 'pr'
        ? next()
        : res.status(403).json({ message: 'Only Public Relations can download member rosters across clubs.' }),
    sendAllClubMembersWorkbook
  );

  app.get('/api/committee/club-members', requireClubAuth, async (req, res) => {
    if (req.clubAccount?.role !== 'pr') {
      return res.status(403).json({ message: 'Only Public Relations can view member rosters across clubs.' });
    }
    try {
      res.setHeader('Cache-Control', 'no-store');
      res.json(await getClubMemberDirectory());
    } catch (error) {
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'Could not load club member rosters right now.' });
    }
  });
}

module.exports = { registerClubMembers };
