// The questions of a club's application and interview.
const headPermissions = require('./head-permissions');

// A head uses their committee's interview questions, and the club's own for another committee's applicant.
// The dashboard picks the same way (getInterviewScope in interview-review-controls.jsx).
function getInterviewFormScope(account, committee = account.committee) {
  const name = value =>
    String(value || '')
      .trim()
      .toLowerCase();
  return headPermissions.ownCommitteeOnly(account, 'recruitment') ||
    (account.role === 'head' && name(committee) === name(account.committee))
    ? account.committee
    : '__president__';
}

function getInterviewFormSections(interviewForms, scope) {
  const normalizedScope = String(scope || '')
    .trim()
    .toLowerCase();
  const forms = Array.isArray(interviewForms) ? interviewForms : [];
  const scopedForm = forms.find(
    item =>
      String(item?.scope || '')
        .trim()
        .toLowerCase() === normalizedScope
  );
  if (scopedForm) return Array.isArray(scopedForm.sections) ? scopedForm.sections : [];

  // Existing club interview questions remain the default for heads until they
  // save questions for their own committee. Saving then creates a committee scope.
  if (normalizedScope !== '__president__') {
    const clubForm = forms.find(
      item =>
        String(item?.scope || '')
          .trim()
          .toLowerCase() === '__president__'
    );
    return Array.isArray(clubForm?.sections) ? clubForm.sections : [];
  }
  return [];
}

module.exports = { getInterviewFormScope, getInterviewFormSections };
