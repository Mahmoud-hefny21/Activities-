// The page at /dashboards/sso-dashboard.html, served by Express (services/platform/react-pages.js) from this file.
import { AttendanceApprovals, AttendanceReviewDialog } from '../../components/attendance/attendance-approvals.jsx';
import { CommitteeAttendance, CommitteeAttendancePanel } from '../../components/attendance/committee-attendance.jsx';
import { ApprovalHead, approvalBodyProps, ApprovalPage, MenuItem, MenuStart, NumberCard, OverviewPanel, StaffBanner } from '../../components/shared/staff-dashboard.jsx';
export const htmlProps = { "lang": "en" };
export const bodyProps = approvalBodyProps;

export const Head = () => <ApprovalHead title="Student Support Office" meta={<meta name="robots" content="noindex, nofollow, noarchive" />} />;

export function Body() {
  return (
    <ApprovalPage heading="SSO dashboard" scope="sso" label="SSO dashboard" brand="SSO"
      menu={<>
        <MenuStart overview="ssoOverviewPanel" />
        <h3>ATTENDANCE</h3>
        <MenuItem id="openAttendanceReviewBtn" panel="attendanceReviewDialog" badge="attendanceApprovals">Attendance approvals</MenuItem>
        <MenuItem id="openCommitteeAttendanceBtn" panel="committeeAttendanceDialog" badge="eventAttendance">All attendance history</MenuItem>
      </>}
      dialogs={<>
        <AttendanceReviewDialog label="PR APPROVED" title="Pending SSO review" note="PR-approved lists · SSO approval is final." />
        <CommitteeAttendancePanel />
      </>}>
      <section className="committee-card sso-content">
        <StaffBanner title="Student Support Office" note="Final check of event attendance." />
        <OverviewPanel id="ssoOverviewPanel">
          <NumberCard label="Pending SSO reviews" note="Open attendance approval queue" count="attendanceApprovals" id="overviewReviewsBtn" />
          <NumberCard label="Attendance history" note="View check-in records" count="eventAttendance" id="overviewAttendanceBtn" />
        </OverviewPanel>
      </section>
    </ApprovalPage>
  );
}

// The attendance panels are React (client/components); the sidebar, overview and panel frames stay
// server-rendered for the dashboard sidebar component, the report dashboard panels component and the staff sidebar component.
export function App() {
  return <><AttendanceApprovals /><CommitteeAttendance /></>;
}
