// One rule for "is this the same committee?", used wherever a committee head only sees their own committee.
// Member records and head accounts come from different places in the database, so the same committee can be
// written differently: "IT", "IT Committee", "it committee ", "Innovation & Technology", "Information Technology".
const FILLER = new Set(['and', 'of', 'the', 'for', 'committee', 'committees', 'team', 'department', 'dept']);

// A head is saved with the committee they lead, not their title: "Head of HR", "Co-Head of HR", "HR Head" -> "HR".
const withoutHeadTitle = value =>
  String(value || '')
    .trim()
    .replace(/^(co[\s-]*)?head\s+of\s+(the\s+)?/i, '')
    .replace(/\s+(co[\s-]*)?head$/i, '');

// "IT Committee" -> "it"; "Media & Press" -> "mediapress".
function committeeKey(value) {
  return withoutHeadTitle(value)
    .toLowerCase()
    .replace(/\bcommittees?\b/g, '')
    .replace(/[^a-z0-9؀-ۿ]+/g, '');
}

// "Innovation & Technology" -> "it"; "Human Resources" -> "hr". Only names of two words or more have initials.
function committeeInitials(value) {
  const words = withoutHeadTitle(value)
    .toLowerCase()
    .split(/[^a-z0-9؀-ۿ]+/)
    .filter(word => word && !FILLER.has(word));
  return words.length > 1 ? words.map(word => word[0]).join('') : '';
}

function sameCommittee(left, right) {
  const a = committeeKey(left),
    b = committeeKey(right);
  if (!a || !b) return false;
  if (a === b) return true;
  // A short name on one side matches the initials of the full name on the other ("IT" and "Innovation & Technology").
  const ia = committeeInitials(left),
    ib = committeeInitials(right);
  return (ia !== '' && ia === b) || (ib !== '' && ib === a);
}

// The committee that runs the club's technology has another name in every club: "IT", "Technical", "Innovation &
// Technology", "Software Development". Committees that teach it ("Technical Training", "Technical Coaches") are not it.
const isItCommittee = value => {
  const name = withoutHeadTitle(value).toLowerCase();
  return (
    /(^|[^a-z])(it|tech|technical|technology|software|web)([^a-z]|$)/.test(name) &&
    !/(^|[^a-z])(training|trainers?|coach(es|ing)?)([^a-z]|$)/.test(name)
  );
};

const isMediaHead = account => account?.role === 'head' && /\bmedia\b/i.test(String(account.committee || ''));

module.exports = { committeeKey, sameCommittee, withoutHeadTitle, isItCommittee, isMediaHead };
