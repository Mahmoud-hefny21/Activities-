// The page at /dashboards/pr-dashboard.html, served by Express (services/platform/react-pages.js) from this file.
import { AttendanceApprovals, AttendanceReviewDialog } from '../../components/attendance/attendance-approvals.jsx';
import { CommitteeAttendance, CommitteeAttendancePanel } from '../../components/attendance/committee-attendance.jsx';
import { AddClub, AddClubPanel } from '../../components/staff/add-club.jsx';
import { CommitteeReview } from '../../components/staff/committee-review.jsx';
import { AttachmentPreviewDialog, RequestDialog, StatusOverviewDialog } from '../../components/staff/committee-review-dialogs.jsx';
import { MemberDirectory } from '../../components/staff/member-directory.jsx';
import { PrStudentAttendance } from '../../components/attendance/student-attendance.jsx';
import { GraduatesPanel, StaffGraduates } from '../../components/graduates/staff-ui.jsx';
import { FeedbackReview } from '../../components/content/student-feedback.jsx';
import {
  ApprovalHead,
  approvalBodyProps,
  ApprovalPage,
  MenuItem,
  MenuStart,
  NumberCard,
  OverviewPanel,
  RequestsPanel,
  ReviewCard,
  StudentFeedbackPanel
} from '../../components/shared/staff-dashboard.jsx';
export const htmlProps = { lang: 'en' };
export const bodyProps = approvalBodyProps;

export const Head = () => <ApprovalHead title="Public Relations Dashboard" scripts={['cloudinary-upload']} />;

export function Body() {
  return (
    <ApprovalPage
      heading="Public Relations dashboard"
      scope="pr"
      label="Public Relations dashboard"
      brand="Public Relations"
      menu={
        <>
          <MenuStart requests="Pending requests" />
          <h3>CLUB OPERATIONS</h3>
          <MenuItem panel="addClubPanel">Add a club</MenuItem>
          <MenuItem id="prMemberDirectoryBtn" data-open-member-directory="pr" hidden panel="memberDirectoryDialog" badge="clubMembers">
            Club members
          </MenuItem>
          <MenuItem id="openCommitteeAttendanceBtn" panel="committeeAttendanceDialog" badge="eventAttendance">
            Event attendance
          </MenuItem>
          <MenuItem id="openAttendanceReviewBtn" panel="attendanceReviewDialog" badge="attendanceApprovals">
            Attendance approvals
          </MenuItem>
          <MenuItem id="studentAttendanceNav" panel="studentAttendancePanel">
            Student attendance
          </MenuItem>
          <MenuItem id="graduateStudentsNav" panel="graduateStudentsPanel">
            Graduate Students
          </MenuItem>
          <MenuItem id="studentFeedbackNav" data-unread-section="studentFeedback" panel="studentFeedbackPanel" badge="studentFeedback">
            Student feedback
          </MenuItem>
          <h3>REQUESTS</h3>
          <MenuItem
            id="openEntryPermitStatusBtn"
            data-status-mode="entry_permits"
            data-entry-permit-overview=""
            panel="statusOverviewDialog"
            badge="entryPermits"
          >
            Entry permits
          </MenuItem>
          <MenuItem id="openStatusOverviewBtn" panel="statusOverviewDialog" badge="allRequests">
            All requests
          </MenuItem>
          <MenuItem id="openRestartOverviewBtn" panel="statusOverviewDialog">
            Restart review
          </MenuItem>
          <MenuItem href="/pages/post-event-reports.html">Post-event reports</MenuItem>
        </>
      }
      dialogs={
        <>
          <RequestDialog restart="Restart Public Relations review" />
          <AttachmentPreviewDialog />
          <StatusOverviewDialog />
          <dialog id="memberDirectoryDialog" className="member-directory-dialog" aria-labelledby="memberDirectoryTitle">
            <div className="member-directory-inner">
              <header className="member-directory-header">
                <div className="member-directory-title">
                  <span className="admin-eyebrow">PUBLIC RELATIONS</span>
                  <h2 id="memberDirectoryTitle">Club member directory</h2>
                  <p id="memberDirectoryDescription"></p>
                </div>
                <button className="request-dialog-close" type="button" data-close-member-directory="" aria-label="Close member directory">
                  ×
                </button>
              </header>
              <label className="member-directory-filter">
                Choose a club
                <select id="memberDirectoryClubSelect">
                  <option value="">Choose a club</option>
                </select>
              </label>
              <a
                className="secondary-btn member-directory-download"
                href="/api/committee/club-members.xlsx"
                download=""
                title="One sheet per club, plus a summary and an all-members sheet"
              >
                {"Download all clubs' members (Excel)"}
              </a>
              <div id="memberDirectoryList" className="member-directory-list" aria-live="polite"></div>
            </div>
          </dialog>
          <AttendanceReviewDialog title="Attendance processing" note="After attendance ends" />
          <CommitteeAttendancePanel dialog note="After the event day" />
        </>
      }
    >
      <ReviewCard title="Public Relations" note="Requests and attendance">
        <OverviewPanel columns="4">
          <NumberCard label="Pending requests" note="Open review queue" count="requests" panel="pendingRequestsSection" />
          <NumberCard
            label="Entry permits"
            note="Permit reviews"
            count={{ 'data-entry-permit-count': '', 'data-attention': 'entryPermits' }}
            data-entry-permit-overview=""
          />
          <NumberCard label="Restart review" note="Requests you approved" count="restarts" id="overviewRestartsBtn" />
          <NumberCard label="Event attendance" note="Check-in records" count="eventAttendance" id="overviewAttendanceBtn" />
          <NumberCard label="Attendance reviews" note="Lists to approve" count="attendanceApprovals" id="overviewReviewsBtn" />
          <NumberCard
            label="Attendees"
            note="Events per student"
            count={{ 'data-sa-overview': 'students' }}
            panel="studentAttendancePanel"
          />
          <NumberCard
            label="Events attended"
            note="Confirmed check-ins"
            count={{ 'data-sa-overview': 'checkIns' }}
            panel="studentAttendancePanel"
          />
        </OverviewPanel>
        <RequestsPanel />
        <section id="studentAttendancePanel" className="committee-inline-panel" hidden aria-labelledby="studentAttendanceTitle">
          <header className="student-feedback-inline-header">
            <div>
              <span className="committee-label">STUDENT ATTENDANCE</span>
              <h2 id="studentAttendanceTitle">Events each student attended</h2>
              <p>Check-ins only</p>
            </div>
          </header>
          <div id="studentAttendanceHost"></div>
        </section>
        <StudentFeedbackPanel />
        <GraduatesPanel />
        <AddClubPanel />
      </ReviewCard>
    </ApprovalPage>
  );
}

// Request review and attendance panels are React (client/components); the sidebar, overview and dialog
// frames stay server-rendered for the dashboard sidebar component and the page's other scripts.
export function App() {
  return (
    <>
      <CommitteeReview />
      <AttendanceApprovals />
      <CommitteeAttendance />
      <PrStudentAttendance />
      <MemberDirectory />
      <FeedbackReview />
      <StaffGraduates />
      <AddClub />
    </>
  );
}
