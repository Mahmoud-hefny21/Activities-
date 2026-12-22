// The page at /dashboards/sso-dashboard.html, served by Express (services/platform/react-pages.js) from this file.
import { Slot } from '../../lib/slot.js';
import { AttendanceApprovals, AttendanceReviewDialog } from '../../components/attendance/attendance-approvals.jsx';
import { CommitteeAttendance, CommitteeAttendancePanel } from '../../components/attendance/committee-attendance.jsx';
import { asset, AppIcons, CoreScripts, CoreStyles, PageMeta } from '../../components/shared/page-head.jsx';
export const htmlProps = { "lang": "en" };
export const bodyProps = { "className": "staff-dashboard" };

export function Head() {
  return (
    <>
      <PageMeta />
      <CoreScripts />
      <meta name="robots" content="noindex, nofollow, noarchive" />
      <title>{"Student Support Office · MIU Activities"}</title>
      <CoreStyles />
      <AppIcons />
      <link rel="stylesheet" href={asset('/assets/css/pages/sso-dashboard.css')} />
      <script defer src={asset('/assets/js/pwa-register.js')}></script>
      <link rel="stylesheet" href={asset('/assets/css/modal-controls.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/event-reports.css')} />
      <link rel="stylesheet" href={asset('/assets/css/site-polish.css')} />
      <link rel="stylesheet" href={asset('/assets/css/redesign.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/club-dashboard-ref.css')} />
      <link rel="stylesheet" href={asset('/assets/css/sidebar-clean.css')} />
      <Slot name="BUNDLE:dashboard-sidebar" />
    </>
  );
}

export function Body() {
  return (
    <>
      <div id="site-header"></div>
      {' '}
      <main className="sso-page committee-dashboard-layout">
        <aside className="committee-sidebar" data-unread-scope="sso" aria-label="SSO dashboard navigation">
          <h2>DASHBOARD</h2>
          <a className="committee-sidebar-link is-active" href="#ssoOverviewPanel" data-dashboard-panel="ssoOverviewPanel">
            Overview
          </a>
          {' '}
          <h3>ATTENDANCE</h3>
          <button id="openAttendanceReviewBtn" className="committee-sidebar-link" data-dashboard-panel="attendanceReviewDialog" type="button">
            Attendance approvals
            {' '}
            <span className="sidebar-unread-badge" data-unread-badge="attendanceApprovals" hidden></span>
          </button>
          <button id="openCommitteeAttendanceBtn" className="committee-sidebar-link" data-dashboard-panel="committeeAttendanceDialog" type="button">
            All attendance history
            {' '}
            <span className="sidebar-unread-badge" data-unread-badge="eventAttendance" hidden></span>
          </button>
        </aside>
        {' '}
        <div className="sso-content">
          <section id="ssoOverviewPanel" className="sso-hero committee-overview-panel">
            <div>
              <span className="committee-label">STUDENT SUPPORT OFFICE</span>
              <h1>Overview</h1>
              <p>Complete event attendance lists approved by PR and waiting for SSO review.</p>
              <div className="committee-overview-stats overview-grid-1">
                <button className="overview-stat-card" type="button" id="overviewReviewsBtn">
                  <span>Pending SSO reviews</span>
                  <strong data-overview-count="attendanceApprovals">—</strong>
                  <small>Open attendance approval queue</small>
                </button>
              </div>
            </div>
            {' '}
            <div className="top-actions">
              <a className="secondary-btn" href="/?explore=clubs">Home</a>
              <a className="secondary-btn" href="/" data-history-back="">Back</a>
            </div>
          </section>
        </div>
      </main>
      {' '}
      <AttendanceReviewDialog label="PR APPROVED" title="Pending SSO review" note="PR-approved lists · SSO approval is final." />
      {' '}
      <CommitteeAttendancePanel />
      <div data-react-root hidden></div>
      {' '}
      <div id="site-footer"></div>
      <script src={asset('/assets/js/layout.js')} defer></script>
      <script src={asset('/assets/js/theme.js')} defer></script>
      <Slot name="BUNDLE:report-dashboard-panels" />
      <Slot name="BUNDLE:staff-overview-card" />
    </>
  );
}

// The attendance panels are React (client/components); the sidebar, overview and panel frames stay
// server-rendered for the dashboard sidebar component, the report dashboard panels component and the staff sidebar component.
export function App() {
  return <><AttendanceApprovals /><CommitteeAttendance /></>;
}
