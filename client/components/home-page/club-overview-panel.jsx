// Club dashboard, Overview: quick cards, numbers and what waits. A new card needs its colour in pages/club-dashboard.css.
import { LineIcon } from '../shared/line-icon.jsx';

export const ClubOverviewPanel = () => (
  <div id="presidentOverviewPanel" className="president-dashboard-section">
    <div className="admin-section-heading president-overview-heading">
      <div>
        <span className="admin-eyebrow">CLUB DASHBOARD</span>
        {' '}
        <h3>Overview</h3>
      </div>
      {' '}
      <button id="toggleInterviewFormBtn" className="secondary-btn interview-form-toggle" type="button" aria-expanded="false" aria-controls="interviewFormManager">
        {' '}
        Manage interview questions
        {' '}
      </button>
    </div>
    {' '}
    {/* Quick actions first: the club's main jobs, one tap away. */}
    {' '}
    <section className="president-quick-actions" aria-label="Quick actions">
      <div className="president-quick-grid">
        <a className="president-quick-card" href="/pages/event-form.html" data-president-only="" data-content-manager="" data-permission="events">
          <LineIcon className="president-quick-icon">
            <rect x="3" y="4" width="18" height="17" rx="2"></rect>
            <path d="M8 2v4M16 2v4M3 10h18M12 14v4M10 16h4"></path>
          </LineIcon>
          <span className="president-quick-text">
            <strong>Create an event</strong>
            <span>Send a new event for approval</span>
          </span>
        </a>
        {' '}
        <a className="president-quick-card" href="/pages/club-content.html" data-assigned-content-only="">
          <LineIcon className="president-quick-icon">
            <path d="M12 20h9"></path>
            <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"></path>
          </LineIcon>
          <span className="president-quick-text">
            <strong>Content Studio</strong>
            <span>Posts, sponsors, booths</span>
          </span>
        </a>
        {' '}
        <button className="president-quick-card" type="button" data-quick-section="presidentApplicantsPanel">
          <LineIcon className="president-quick-icon">
            <path d="M16 21v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1"></path>
            <circle cx="9" cy="8" r="4"></circle>
            <path d="m17 11 2 2 4-4"></path>
          </LineIcon>
          <span className="president-quick-text">
            <strong>Review applicants</strong>
            <span>Accept or reject new applications</span>
          </span>
        </button>
        {' '}
        <a className="president-quick-card" href="/pages/post-event-reports.html" data-president-only="" data-content-manager="" data-permission="events">
          <LineIcon className="president-quick-icon">
            <rect x="3" y="5" width="18" height="14" rx="2"></rect>
            <circle cx="9" cy="11" r="2"></circle>
            <path d="m21 17-5-5-8 7"></path>
          </LineIcon>
          <span className="president-quick-text">
            <strong>Post-event reports</strong>
            <span>Report on events that have ended</span>
          </span>
        </a>
        {' '}
        <a className="president-quick-card" href="/pages/report-downloads.html?type=reports" data-president-only="" data-permission="events">
          <LineIcon className="president-quick-icon">
            <path d="M4 20V10M10 20V4M16 20v-7M22 20H2"></path>
          </LineIcon>
          <span className="president-quick-text">
            <strong>Event reports</strong>
            <span>Semester reports and Excel</span>
          </span>
        </a>
        {' '}
        <a className="president-quick-card" href="/pages/year-plan.html" data-president-only="" data-permission="events">
          <LineIcon className="president-quick-icon">
            <path d="M9 6h11M9 12h11M9 18h11"></path>
            <path d="m3 6 1.2 1.2L6.5 5M3 12l1.2 1.2 2.3-2.2M3 18l1.2 1.2 2.3-2.2"></path>
          </LineIcon>
          <span className="president-quick-text">
            <strong>Year plan</strong>
            <span>Your club's events of the year</span>
          </span>
        </a>
        {' '}
        <button className="president-quick-card" type="button" data-president-only="" data-club-qr-open="">
          <LineIcon className="president-quick-icon">
            <rect x="3" y="3" width="7" height="7" rx="1"></rect>
            <rect x="14" y="3" width="7" height="7" rx="1"></rect>
            <rect x="3" y="14" width="7" height="7" rx="1"></rect>
            <path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"></path>
          </LineIcon>
          <span className="president-quick-text">
            <strong>Club QR code</strong>
            <span>QR for applying</span>
          </span>
        </button>
        {' '}
        <button className="president-quick-card" type="button" data-president-only="" data-permission="events media" data-collab-dialog-open="">
          <LineIcon className="president-quick-icon">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path>
            <circle cx="9" cy="7" r="4"></circle>
            <path d="M22 21v-2a4 4 0 0 0-3-3.87"></path>
            <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
          </LineIcon>
          <span className="president-quick-text">
            <strong>Collaborations</strong>
            <span>Accept or decline club invitations</span>
          </span>
        </button>
        {' '}
        <button className="president-quick-card" type="button" data-president-only="" data-open-chats="">
          <LineIcon className="president-quick-icon">
            <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z"></path>
          </LineIcon>
          <span className="president-quick-text">
            <strong>Messages <b className="sidebar-unread-badge" data-chat-badge="club" hidden></b></strong>
            <span>Contact the MIU offices</span>
          </span>
        </button>
      </div>
    </section>
    {' '}
    <div className="stats-row">
      <div className="stat-box">
        <span>Total applicants</span>
        {' '}
        <strong id="statTotal">0</strong>
      </div>
      {' '}
      <div className="stat-box">
        <span>Accepted</span>
        {' '}
        <strong id="statAccepted">0</strong>
      </div>
      {' '}
      <div className="stat-box">
        <span>Rejected</span>
        {' '}
        <strong id="statRejected">0</strong>
      </div>
      {' '}
      <div className="stat-box stat-box-actionable">
        <span>Needs review</span>
        {' '}
        <strong id="statNeedsReview">0</strong>
      </div>
    </div>
    {' '}
    <section id="headInterviewOverview" className="head-interview-overview" aria-label="Interview overview">
      <section className="head-card head-recruitment" aria-labelledby="headRecruitmentTitle">
        <header className="head-card-heading">
          <h3 id="headRecruitmentTitle">Recruitment overview</h3>
          <span className="head-cycle-pill">This cycle</span>
        </header>
        {' '}
        <div className="head-recruitment-stats">
          <div className="is-total">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="9" cy="8" r="3"></circle>
              <path d="M3 20v-1a6 6 0 0 1 12 0v1M16 4a3 3 0 0 1 0 6M21 20v-1a5 5 0 0 0-3-4.6"></path>
            </svg>
            <strong id="headStatTotal">0</strong>
            <span>Total applicants</span>
          </div>
          {' '}
          <div className="is-accepted">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="9"></circle>
              <path d="m8 12 3 3 5-6"></path>
            </svg>
            <strong id="headStatAccepted">0</strong>
            <span>Accepted</span>
          </div>
          {' '}
          <div className="is-interviewed">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="3" y="4" width="18" height="17" rx="2"></rect>
              <path d="M8 2v4M16 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"></path>
            </svg>
            <strong id="headStatInterviewed">0</strong>
            <span>Interviewed</span>
          </div>
          {' '}
          <div className="is-pending">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="9"></circle>
              <path d="M12 7v5l3 2"></path>
            </svg>
            <strong id="headStatPending">0</strong>
            <span>Pending review</span>
          </div>
        </div>
        {' '}
        <div className="head-completion">
          <div className="head-completion-label">
            <span id="headCompletionLabel">Recruitment completion</span>
            <strong id="headCompletionValue">0%</strong>
          </div>
          {' '}
          <div className="head-completion-track" role="progressbar" aria-labelledby="headCompletionLabel" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="headCompletionBar">
            <span></span>
          </div>
        </div>
      </section>
      {' '}
      <section className="head-card head-next-interviews" aria-labelledby="headNextInterviewsTitle">
        <header className="head-card-heading">
          <h3 id="headNextInterviewsTitle">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="3" y="4" width="18" height="17" rx="2"></rect>
              <path d="M8 2v4M16 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"></path>
            </svg>
            Next interviews
          </h3>
          {' '}
          <button id="headViewScheduleBtn" className="head-card-link" type="button" aria-haspopup="dialog">
            View schedule
            {' '}
            <span aria-hidden="true">→</span>
          </button>
        </header>
        {' '}
        <div id="headNextInterviewsList" className="head-next-list" aria-live="polite"></div>
      </section>
    </section>
    {' '}
    <section id="presidentTodo" className="president-todo" aria-labelledby="presidentTodoTitle">
      <h4 id="presidentTodoTitle" className="president-quick-title">Needs your attention</h4>
      {' '}
      <ul id="presidentTodoList" className="president-todo-list" aria-live="polite">
        <li className="president-todo-loading">Checking your club…</li>
      </ul>
    </section>
    {' '}
    <section id="presidentRecentApplicants" className="president-recent-applicants" aria-labelledby="presidentRecentApplicantsTitle">
      <div className="president-recent-heading">
        <div>
          <span className="admin-eyebrow">LATEST ACTIVITY</span>
          <h4 id="presidentRecentApplicantsTitle">Recent applicants</h4>
        </div>
        <button id="presidentOverviewApplicantsBtn" className="secondary-btn" type="button">
          View applicants
        </button>
      </div>
      {' '}
      <div id="presidentRecentApplicantsList" className="president-recent-list" aria-live="polite"></div>
    </section>
  </div>
);
