// Who is in a club, from its own list and from accepted applications.
const studentFields = require('../../public/assets/js/student-fields');
const persistence = require('../../database');
const { Club, Application } = require('../../database/app-models');
const { Graduate } = require('../graduates/graduate-models');
const { requireLiveDatabase } = require('../platform/live-database');
const { site } = require('../platform/site-state');

function acceptedApplicationsAsMembers(applicationsForClub) {
  return applicationsForClub.map(application => ({
    id: `application-${application.id}`,
    name: application.studentName,
    email: application.email || '',
    committee: application.committee,
    position: application.memberPosition || 'Member',
    ...(application.unassignedFrom ? { unassignedFrom: application.unassignedFrom } : {}),
    source: 'accepted-application',
    createdAt: application.updatedAt,
    // Only filled values, so an empty application field never blanks a roster value when merged.
    ...Object.fromEntries(
      ['universityId', 'major', 'phone']
        .filter(key => String(application[key] || '').trim())
        .map(key => [key, String(application[key]).trim()])
    )
  }));
}

function buildClubMemberListing(club, acceptedApplications) {
  const members = Array.isArray(club.memberRoster) ? [...club.memberRoster] : [];
  const acceptedMembers = acceptedApplicationsAsMembers(acceptedApplications);
  const memberIndexByEmail = new Map(
    members
      .map((member, index) => [
        String(member.email || '')
          .trim()
          .toLowerCase(),
        index
      ])
      .filter(([email]) => email)
  );
  acceptedMembers.forEach(member => {
    const email = String(member.email || '')
      .trim()
      .toLowerCase();
    const existingIndex = email ? memberIndexByEmail.get(email) : undefined;
    if (existingIndex === undefined) {
      members.push(member);
      if (email) memberIndexByEmail.set(email, members.length - 1);
    } else {
      // Accepted application data is the live source for new members.
      members[existingIndex] = { ...members[existingIndex], ...member };
    }
  });
  return {
    id: club.id,
    name: club.name,
    // Counted from the MIU ID and the major on the day it is read, so it moves on by itself every year.
    members: members.map(member => ({ ...member, memberType: studentFields.isSenior(member) ? 'senior' : 'new' })),
    totalCount: members.length
  };
}
const sendAllClubMembersWorkbook = require('./club-members-workbook').allClubMembersHandler({
  requireLiveDatabase,
  Club,
  Application,
  Graduate,
  buildClubMemberListing
});

async function getClubMemberDirectory() {
  if (!site.dbReady || persistence.connection.readyState !== 1) throw new Error('Live club data is unavailable.');
  const [directoryClubs, acceptedApplications] = await Promise.all([
    Club.find({}).select('id name members memberRoster').sort({ name: 1 }).lean(),
    Application.find({ status: 'accepted' })
      .select('id clubId studentName email universityId major phone committee memberPosition unassignedFrom updatedAt')
      .sort({ updatedAt: -1 })
      .lean()
  ]);
  const acceptedByClub = new Map();
  acceptedApplications.forEach(application => {
    const grouped = acceptedByClub.get(application.clubId) || [];
    grouped.push(application);
    acceptedByClub.set(application.clubId, grouped);
  });
  return directoryClubs.map(club => buildClubMemberListing(club, acceptedByClub.get(club.id) || []));
}

module.exports = { buildClubMemberListing, sendAllClubMembersWorkbook, getClubMemberDirectory };
