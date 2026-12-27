// The club dashboard of the president, vice president and heads: banner, sidebar and panels.
import { ClubSidebar } from './club-sidebar.jsx';
import { ClubStatusPanel } from './club-status-panel.jsx';
import { CommitteeHeadsPanel } from './committee-heads-panel.jsx';
import { ApplicationFormPanel } from './application-form-panel.jsx';
import { InterviewQuestionsPanel } from './interview-questions-panel.jsx';
import { SpeakerRequestPanel } from './speaker-request-panel.jsx';
import { ClubOverviewPanel } from './club-overview-panel.jsx';
import { ApplicantsPanel } from './applicants-panel.jsx';

export const ClubDashboardView = () => (
  <section id="headDashboardView" className="view">
    <button id="backHomeBtn" className="secondary-btn club-dashboard-back" type="button">Back</button>
    {' '}
    <div className="committee-card">
      <div className="committee-top">
        <span className="staff-banner-line" aria-hidden="true"></span>
        <div className="club-dashboard-identity">
          <img id="clubDashboardLogo" className="club-dashboard-logo" alt="Club logo" />
          {' '}
          <div>
            <div id="clubDashboardRoleLabel" className="committee-label">CLUB APPLICATIONS</div>
            {' '}
            <h2 id="clubDashboardName">Club dashboard</h2>
            {' '}
            <p className="club-dashboard-facts"><span id="clubDashboardStatus" className="club-dashboard-status"></span><span id="clubDashboardMembers"></span></p>
          </div>
        </div>
        {' '}
        <div className="top-actions">
          <a id="openContentStudioBtn" className="secondary-btn" href="/pages/club-content.html">
            Open Content Studio
          </a>
        </div>
      </div>
      {' '}
      <section id="approvalCheckpointPanel" className="approval-checkpoints hidden" aria-label="Application workflow checkpoints">
        <div id="approvalCheckpointTrack" className="approval-checkpoint-track" aria-live="polite"></div>
        {' '}
        <div className="approval-checkpoint-more-row">
          <button id="approvalCheckpointMoreBtn" className="secondary-btn approval-checkpoint-more hidden" type="button">
            More
          </button>
          {' '}
          <span id="approvalCheckpointStatus" className="approval-checkpoint-status is-live">
            Loading timeline…
          </span>
        </div>
      </section>
      {' '}
      <dialog id="approvalCheckpointMoreDialog" className="approval-checkpoint-more-dialog" aria-labelledby="approvalCheckpointMoreTitle">
        <div className="approval-checkpoint-more-inner">
          <header className="approval-checkpoint-more-header">
            <div>
              <span className="admin-eyebrow">WORKFLOW TRACKING</span>
              <h2 id="approvalCheckpointMoreTitle">All requests</h2>
            </div>
            {' '}
            <button id="closeApprovalCheckpointMoreBtn" className="calendar-close-btn" type="button" aria-label="Close requests">
              ×
            </button>
          </header>
          {' '}
          <div id="approvalCheckpointMoreList" className="approval-checkpoint-more-list"></div>
        </div>
      </dialog>
      {' '}
      <div id="presidentDashboardLayout" className="president-dashboard-layout">
        <ClubSidebar />
        {' '}
        <div className="president-dashboard-main">
          <ClubStatusPanel />
          {' '}
          <CommitteeHeadsPanel />
          {' '}
          <ApplicationFormPanel />
          {' '}
          <InterviewQuestionsPanel />
          {' '}
          <SpeakerRequestPanel />
          {' '}
          <ClubOverviewPanel />
          {' '}
          <ApplicantsPanel />
          {' '}
          <section id="clubRegistrationsPanel" className="committee-head-manager hidden" aria-labelledby="clubRegistrationsTitle">
            <div className="admin-section-heading">
              <div>
                <span className="admin-eyebrow">EVENT REGISTRATIONS</span>
                <h3 id="clubRegistrationsTitle">Registrations</h3>
              </div>
              <button id="refreshClubRegistrationsBtn" className="secondary-btn" type="button">Refresh</button>
            </div>
            {' '}
            {' '}
            <p id="clubRegistrationsMessage" className="admin-feedback" role="status" aria-live="polite">
              Loading registrations…
            </p>
            {' '}
            <div id="clubRegistrationsList" className="club-registrations-list"></div>
          </section>
        </div>
      </div>
    </div>
  </section>
);
