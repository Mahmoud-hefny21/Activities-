// Club dashboard, Applicants: filters and the list.

export const ApplicantsPanel = () => (
  <div id="presidentApplicantsPanel" className="president-applicants-panel">
    <div className="applicant-list-heading">
      <div>
        <span className="admin-eyebrow">APPLICATIONS</span>
        <h3>Applicants</h3>
      </div>
      {' '}
      <span id="applicantResultsCount" className="admin-club-count" aria-live="polite">
        Loading applicants…
      </span>
    </div>
    {' '}
    <div className="applicant-filter-bar filter-fold" role="search" aria-label="Filter applicants">
      <label>
        Search applicants
        {' '}
        <input id="applicantSearchFilter" type="search" placeholder="Name, email, or student ID" autoComplete="off" />
        {' '}
      </label>
      {' '}
      <div id="applicantFilterButton"></div>
      {' '}
      <label>
        Status
        {' '}
        <select id="applicantStatusFilter">
          <option value="all">All statuses</option>
          {' '}
          <option value="pending">Pending</option>
          {' '}
          <option value="processing">Interviewed · pending</option>
          {' '}
          <option value="accepted">Accepted</option>
          {' '}
          <option value="rejected">Rejected</option>
          {' '}
          <option value="removed">Removed</option>
        </select>
        {' '}
      </label>
      {' '}
      <label>
        Committee
        {' '}
        <select id="applicantCommitteeFilter"><option value="all">All committees</option></select>
        {' '}
      </label>
    </div>
    {' '}
    <div id="applicationsList" className="applications-list" aria-live="polite"></div>
  </div>
);
