const { facultyName, resolveMiuId, MIU_ID_HINT } = require('../../public/assets/js/student-fields');

const { fixEmail, personNameCase } = require('./excel-autofix');

// New or senior member follows the position (President, Head, Board…), so nobody has to choose it.
const SENIOR_POSITION = /\b(president|vice|head|board|leader|director|coordinator|manager|secretary|secretariat|treasurer|founder|senior|moderator)\b/i;
const memberTypeFor = position => SENIOR_POSITION.test(String(position || '')) ? 'senior' : 'new';

function clean(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function validateDirectMember(body, committees, questions, validateAnswers) {
  const name = personNameCase(clean(body.name, 120));
  // The member's MIU email: it is how the club appears on their own student dashboard when they sign in.
  // Common typos (spaces, capitals, "@miuegpyt") are fixed the same way as in the members Excel import.
  const email = fixEmail(clean(body.email, 254));
  const universityId = resolveMiuId(clean(body.universityId, 40), email);
  const rawMajor = clean(body.major, 120);
  const major = facultyName(rawMajor) || rawMajor;
  const phone = clean(body.phone, 40);
  const motivation = clean(body.motivation, 2000);
  const requestedCommittee = clean(body.committee, 100);
  const position = clean(body.position, 100);
  const memberType = memberTypeFor(position);
  const committee = committees.find(item => item.toLowerCase() === requestedCommittee.toLowerCase());

  if (!name) throw new Error('Enter the member name.');
  if (!/^[^\s@]+@miuegypt\.edu\.eg$/.test(email)) throw new Error('Enter the member’s MIU email (name@miuegypt.edu.eg) so the club shows on their dashboard.');
  if (!universityId) throw new Error(MIU_ID_HINT);
  if (!major) throw new Error('Enter the member major.');
  if (!phone) throw new Error('Enter the member phone number.');
  if (!committee) throw new Error('Choose a committee of this club.');
  if (!position) throw new Error('Enter the member position.');
  if (typeof body.interviewNotes === 'string' && body.interviewNotes.length > 2000) throw new Error('Keep interview notes within 2000 characters.');
  const rating = body.interviewRating === undefined ? 0 : Number(body.interviewRating);
  if (!Number.isInteger(rating) || rating < 0 || rating > 5) throw new Error('Choose a valid interview rating.');
  const interviewAnswers = validateAnswers(questions, body.interviewAnswers ?? []);

  return {
    name, email, universityId, major, phone, motivation, committee, position, memberType,
    interviewAnswers, interviewNotes: clean(body.interviewNotes, 2000), interviewRating: rating
  };
}

module.exports = { validateDirectMember, memberTypeFor };
