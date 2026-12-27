const crypto = require('node:crypto');
const { normalizeProfileFields, isPlaceholderName } = require('../accounts/student-profile-sync');

// A members-list entry for someone who gets a role in a club before being in its list. Their details come from their
// student account, then from the other clubs they are in. What nobody knows yet stays empty until they sign in
// (syncRostersFromStudent); until then the name is the first part of their MIU email.
async function newMember({ Club, StudentAccount, session, email, position, committee }) {
  const known = [];
  if (StudentAccount) {
    known.push(await StudentAccount.findOne({ email }).select('email name universityId major phone').session(session).lean());
    const clubs = await Club.find({ 'memberRoster.email': email }).select('memberRoster').session(session).lean();
    known.push(
      ...clubs.flatMap(club =>
        club.memberRoster.filter(
          member =>
            String(member.email || '')
              .trim()
              .toLowerCase() === email
        )
      )
    );
  }
  const records = [...known.filter(Boolean), {}].map(record => normalizeProfileFields(record, email));
  const first = key => records.map(record => record[key]).find(Boolean) || '';
  const name = records.map(record => record.name).find(value => !isPlaceholderName(value, email)) || email.split('@')[0];
  return {
    id: crypto.randomBytes(16).toString('hex'),
    name: name.slice(0, 120),
    email,
    universityId: first('universityId'),
    major: first('major'),
    phone: first('phone'),
    committee,
    position,
    createdAt: new Date().toISOString()
  };
}

module.exports = { newMember };
