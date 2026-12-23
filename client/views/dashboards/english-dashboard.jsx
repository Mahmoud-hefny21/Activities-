// The page at /dashboards/english-dashboard.html, served by Express (services/platform/react-pages.js) from this file.
import { CommitteeReview, AttachmentPreviewDialog, RequestDialog, StatusOverviewDialog } from '../../components/staff/committee-review.jsx';
import { approvalBodyProps, ApprovalBrand, ApprovalHead, ApprovalHero, ApprovalScripts } from '../../components/staff/approval-page.jsx';
export const htmlProps = { "lang": "en" };
export const bodyProps = approvalBodyProps;

export function Head() {
  return <ApprovalHead title="English Dashboard" />;
}

export function Body() {
  return (
    <>
      <div id="site-header"></div>
      {' '}
      <main className="app-container committee-dashboard-layout">
        <h1 className="visually-hidden">English department dashboard</h1>
        {' '}
        <aside className="committee-sidebar" data-unread-scope="english" aria-label="English Department dashboard navigation">
          <ApprovalBrand name="English Dept." />
          <h2>DASHBOARD</h2>
          <a className="committee-sidebar-link is-active" href="#committeeOverviewPanel" data-dashboard-panel="committeeOverviewPanel">
            Overview
          </a>
          <a className="committee-sidebar-link" href="#pendingRequestsSection" data-dashboard-panel="pendingRequestsSection">
            Pending requests
            {' '}
            <span className="sidebar-unread-badge" data-unread-badge="requests" hidden></span>
          </a>
          {' '}
          <h3>REVIEWS</h3>
          <button id="openStatusOverviewBtn" className="committee-sidebar-link" data-dashboard-panel="statusOverviewDialog" type="button">
            All requests
            {' '}
            <span className="sidebar-unread-badge" data-unread-badge="allRequests" hidden></span>
          </button>
          <button id="openRestartOverviewBtn" className="committee-sidebar-link" data-dashboard-panel="statusOverviewDialog" type="button">
            Restart review
          </button>
          {' '}
          <a className="committee-sidebar-link" href="/pages/post-event-reports.html">Post-event reports</a>
        </aside>
        {' '}
        <section id="committee-overview" className="committee-card">
          <ApprovalHero title="English Department — Preview & Approve" note="Requests ready for English Department review." />
          {' '}
          <p id="sessionMessage"></p>
          {' '}
          <section id="committeeOverviewPanel" className="committee-overview-panel">
            <span className="committee-label">ENGLISH DEPARTMENT</span>
            <h2>Overview</h2>
            <div className="committee-overview-stats overview-grid-2">
              <button className="overview-stat-card" type="button" data-dashboard-panel="pendingRequestsSection">
                <span>Requests to review</span>
                <strong data-overview-count="requests">—</strong>
                <small>Open English review queue</small>
              </button>
              <button className="overview-stat-card" type="button" id="overviewRestartsBtn">
                <span>Restart review</span>
                <strong data-overview-count="allRequests">—</strong>
                <small>Requests returned for review</small>
              </button>
            </div>
          </section>
          {' '}
          <section id="pendingRequestsSection" className="committee-requests-section" hidden>
            <h2>Pending requests</h2>
            <p id="hintText"></p>
            <div id="requestsList"></div>
          </section>
        </section>
      </main>
      {' '}
      <RequestDialog />
      {' '}
      <AttachmentPreviewDialog />
      {' '}
      <StatusOverviewDialog label="REQUEST TRACKING" title="All Requests" />
      <div data-react-root hidden></div>
      {' '}
      <div id="site-footer"></div>
      <ApprovalScripts />
    </>
  );
}

// Request review and attendance panels are React (client/components); the sidebar, overview and dialog
// frames stay server-rendered for the dashboard sidebar component and the page's other scripts.
export function App() {
  return <><CommitteeReview /></>;
}
