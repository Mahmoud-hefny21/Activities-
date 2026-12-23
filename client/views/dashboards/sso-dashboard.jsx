// The page at /dashboards/sso-dashboard.html, served by Express (services/platform/react-pages.js) from this file.
import { AttendanceApprovals, AttendanceReviewDialog } from '../../components/attendance/attendance-approvals.jsx';
import { CommitteeAttendance, CommitteeAttendancePanel } from '../../components/attendance/committee-attendance.jsx';
import { approvalBodyProps, ApprovalBrand, ApprovalHead, ApprovalHero, ApprovalScripts } from '../../components/staff/approval-page.jsx';
export const htmlProps = { "lang": "en" };
export const bodyProps = approvalBodyProps;

export function Head() {
  return (
    <ApprovalHead title="Student Support Office">
      <meta name="robots" content="noindex, nofollow, noarchive" />
    </ApprovalHead>
  );
}

export function Body() {
  return (
    <>
      <div id="site-header"></div>
      {' '}
      <main className="app-container committee-dashboard-layout">
        <h1 className="visually-hidden">SSO dashboard</h1>
        {' '}
        <aside className="committee-sidebar" data-unread-scope="sso" aria-label="SSO dashboard navigation">
          <ApprovalBrand name="SSO" />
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
        <section className="committee-card sso-content">
          <ApprovalHero label="ATTENDANCE APPROVALS" title="Student Support Office" note="Complete event attendance lists approved by PR and waiting for SSO review." />
          {' '}
          <section id="ssoOverviewPanel" className="committee-overview-panel">
            <span className="committee-label">STUDENT SUPPORT OFFICE</span>
            <h2>Overview</h2>
            <div className="committee-overview-stats">
              <button className="overview-stat-card" type="button" id="overviewReviewsBtn">
                <span>Pending SSO reviews</span>
                <strong data-overview-count="attendanceApprovals">—</strong>
                <small>Open attendance approval queue</small>
              </button>
              <button className="overview-stat-card" type="button" id="overviewAttendanceBtn">
                <span>Attendance history</span>
                <strong data-overview-count="eventAttendance">—</strong>
                <small>View check-in records</small>
              </button>
            </div>
          </section>
        </section>
      </main>
      {' '}
      <AttendanceReviewDialog label="PR APPROVED" title="Pending SSO review" note="PR-approved lists · SSO approval is final." />
      {' '}
      <CommitteeAttendancePanel />
      <div data-react-root hidden></div>
      {' '}
      <div id="site-footer"></div>
      <ApprovalScripts />
    </>
  );
}

// The attendance panels are React (client/components); the sidebar, overview and panel frames stay
// server-rendered for the dashboard sidebar component, the report dashboard panels component and the staff sidebar component.
export function App() {
  return <><AttendanceApprovals /><CommitteeAttendance /></>;
}
