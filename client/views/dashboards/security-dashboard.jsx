// The page at /dashboards/security-dashboard.html, served by Express (services/platform/react-pages.js) from this file.
import { CommitteeReview, AttachmentPreviewDialog } from '../../components/staff/committee-review.jsx';
import { approvalBodyProps, ApprovalBrand, ApprovalHead, ApprovalHero, ApprovalScripts } from '../../components/staff/approval-page.jsx';
export const htmlProps = { "lang": "en" };
export const bodyProps = approvalBodyProps;

export function Head() {
  return <ApprovalHead title="Security Office Dashboard" />;
}

export function Body() {
  return (
    <>
      <div id="site-header"></div>
      {' '}
      <main className="app-container committee-dashboard-layout">
        <h1 className="visually-hidden">Security dashboard</h1>
        {' '}
        <aside className="committee-sidebar" data-unread-scope="security" aria-label="Security Office dashboard navigation">
          <ApprovalBrand name="Security Office" />
          <h2>DASHBOARD</h2>
          <a className="committee-sidebar-link is-active" href="#committeeOverviewPanel" data-dashboard-panel="committeeOverviewPanel">
            Overview
          </a>
          <a className="committee-sidebar-link" href="#pendingRequestsSection" data-dashboard-panel="pendingRequestsSection">
            Entry permits
            {' '}
            <span className="sidebar-unread-badge" data-unread-badge="requests" hidden></span>
          </a>
          {' '}
          <h3>REVIEWS</h3>
          <button id="openStatusOverviewBtn" className="committee-sidebar-link" data-dashboard-panel="statusOverviewDialog" type="button">
            All requests
            {' '}
            <span className="sidebar-unread-badge" data-unread-badge="entryPermits" hidden></span>
          </button>
        </aside>
        {' '}
        <section id="committee-overview" className="committee-card">
          <ApprovalHero title="Security Office — Entry Permits" note="Review PR-forwarded permits and return decisions to PR." />
          {' '}
          <p id="sessionMessage"></p>
          {' '}
          <section id="committeeOverviewPanel" className="committee-overview-panel">
            <span className="committee-label">SECURITY OFFICE</span>
            <h2>Overview</h2>
            <div className="committee-overview-stats overview-grid-1">
              <button className="overview-stat-card" type="button" data-dashboard-panel="pendingRequestsSection">
                <span>Entry permits awaiting review</span>
                <strong data-overview-count="requests">—</strong>
                <small>Open the security review queue</small>
              </button>
            </div>
          </section>
          {' '}
          <section id="pendingRequestsSection" className="committee-requests-section" hidden>
            <h2>Entry permits</h2>
            <p id="hintText"></p>
            <div id="requestsList"></div>
          </section>
        </section>
      </main>
      {' '}
      <dialog id="requestDialog" className="request-dialog" aria-labelledby="detailTitle">
        <div className="request-dialog-inner">
          <div className="request-dialog-close-rail">
            <button type="button" id="detailsCancelBtn" className="request-dialog-close" aria-label="Close request details">
              ×
            </button>
          </div>
          <div className="request-details-hero">
            <div id="requestDetailImageWrap" className="request-detail-image-wrap" hidden>
              <img id="requestDetailImage" className="request-detail-image" alt="Entry Permit request image" />
            </div>
            <div className="request-dialog-head request-details-head">
              <div>
                <div className="committee-label">ENTRY PERMIT DETAILS</div>
                <h2 id="detailTitle"></h2>
              </div>
            </div>
          </div>
          <div id="requestDetails" className="detail-grid"></div>
          <div className="dialog-actions">
            <button id="dialogApproveBtn" className="approve" data-dialog-action="approve">
              {"Approve & Send back to PR"}
            </button>
            <button id="dialogRejectBtn" className="reject" data-dialog-action="reject">Reject</button>
            <button id="requestChangesBtn" className="changes" data-dialog-action="request_edit" hidden>
              Request Edit
            </button>
            <button id="reopenRequestBtn" className="reopen-review" type="button" hidden>
              Restart Security Review
            </button>
          </div>
        </div>
      </dialog>
      {' '}
      <AttachmentPreviewDialog alt="Entry Permit attachment" />
      {' '}
      <dialog id="statusOverviewDialog" className="status-overview-dialog" aria-labelledby="statusOverviewTitle">
        <div className="status-overview-inner">
          <div className="request-dialog-head">
            <div>
              <div className="committee-label">ENTRY PERMIT TRACKING</div>
              <h2 id="statusOverviewTitle">All Entry Permits</h2>
            </div>
            <button type="button" id="closeStatusOverviewBtn" className="request-dialog-close" aria-label="Close request status">
              ×
            </button>
          </div>
          <div id="statusOverviewList" className="status-overview-list" aria-live="polite"></div>
        </div>
      </dialog>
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
