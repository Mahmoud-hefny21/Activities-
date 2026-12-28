// The page at /dashboards/dean-dashboard.html, served by Express (services/platform/react-pages.js) from this file.
import { AttendanceApprovals, AttendanceReviewDialog } from '../../components/attendance/attendance-approvals.jsx';
import { CommitteeAttendance, CommitteeAttendancePanel } from '../../components/attendance/committee-attendance.jsx';
import { AddClub, AddClubPanel } from '../../components/staff/add-club.jsx';
import { CommitteeReview } from '../../components/staff/committee-review.jsx';
import { AttachmentPreviewDialog, RequestDialog, StatusOverviewDialog } from '../../components/staff/committee-review-dialogs.jsx';
import { SpeakerInvitations, SpeakerLinkPanel } from '../../components/staff/speaker-invitations.jsx';
import { SpeakerReview } from '../../components/staff/speaker-review.jsx';
import { GraduatesPanel, StaffGraduates } from '../../components/graduates/staff-ui.jsx';
import { FeedbackReview } from '../../components/content/student-feedback.jsx';
import { createPortal } from 'react-dom';
import {
  ApprovalHead,
  approvalBodyProps,
  ApprovalPage,
  MenuItem,
  MenuStart,
  NumberCard,
  OverviewPanel,
  RequestsPanel,
  RestartCard,
  ReviewCard,
  StudentFeedbackPanel
} from '../../components/shared/staff-dashboard.jsx';
export const htmlProps = { lang: 'en' };
export const bodyProps = approvalBodyProps;

export const Head = () => (
  <ApprovalHead title="Dean of Student Life Dashboard" styles={['pages/speaker-requests']} scripts={['cloudinary-upload']} />
);

export function Body() {
  return (
    <ApprovalPage
      heading="Dean of Student Life dashboard"
      scope="dean"
      label="Dean of Student Life dashboard"
      brand="Dean of Student Life"
      brandNote="Final approval"
      menu={
        <>
          <MenuStart requests="Pending requests" />
          <h3>CLUB OPERATIONS</h3>
          <MenuItem panel="addClubPanel">Add a club</MenuItem>
          <MenuItem href="/pages/report-downloads.html?type=reports">Download all event reports</MenuItem>
          <MenuItem id="openCommitteeAttendanceBtn" panel="committeeAttendanceDialog" badge="eventAttendance">
            Event attendance
          </MenuItem>
          <MenuItem id="openAttendanceReviewBtn" panel="attendanceReviewDialog" badge="attendanceApprovals">
            Attendance lists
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
          >
            Entry permits
          </MenuItem>
          <MenuItem id="openStatusOverviewBtn" panel="statusOverviewDialog">
            All requests
          </MenuItem>
          <MenuItem id="openRestartOverviewBtn" panel="statusOverviewDialog">
            Restart review
          </MenuItem>
          <h3>SPEAKERS</h3>
          <MenuItem panel="speakerReviewPanel">External speaker requests</MenuItem>
          <MenuItem href="/pages/post-event-reports.html">Post-event reports</MenuItem>
        </>
      }
      dialogs={
        <>
          <RequestDialog>
            <button id="returnToPrBtn" className="return-review" type="button" hidden>
              Send back to Public Relations
            </button>
            <button id="returnToEnglishBtn" className="return-review" type="button" hidden>
              Send back to English
            </button>
            <button id="returnToSecurityBtn" className="return-review" type="button" hidden>
              Send back to Security Office
            </button>
            <button id="deleteRequestBtn" className="delete-request" type="button" hidden>
              Delete
            </button>
          </RequestDialog>
          <AttachmentPreviewDialog />
          <StatusOverviewDialog />
          <dialog id="reviewHistoryDialog" className="review-history-dialog" aria-labelledby="reviewHistoryTitle">
            <div className="review-history-inner">
              <div className="request-dialog-head review-history-head">
                <div>
                  <div className="committee-label">FULL REVIEW AUDIT</div>
                  <h2 id="reviewHistoryTitle">Review all edits</h2>
                </div>
                <button
                  type="button"
                  id="closeReviewHistoryXBtn"
                  className="request-dialog-close"
                  aria-label="Close review history"
                  data-close-dialog="reviewHistoryDialog"
                >
                  ×
                </button>
              </div>
              <div id="reviewHistoryList" className="review-history-list" aria-live="polite"></div>
              <section id="historyReturnPanel" className="history-return-panel" hidden>
                <h3 id="historyReturnTitle">Return event to committee</h3>
                <p id="historyReturnHelp">Why is it returned? The club is notified.</p>
                <textarea id="historyReturnComment" maxLength="2000" placeholder="Explain what needs to be reviewed" />
                <div className="dialog-actions">
                  <button type="button" id="cancelHistoryReturnBtn">
                    Cancel
                  </button>
                  <button type="button" id="submitHistoryReturnBtn" className="return-review">
                    Send back
                  </button>
                </div>
              </section>
            </div>
          </dialog>
          <AttendanceReviewDialog title="Attendance lists" note="Approval flow: Public Relations → Student Support Office (final)." />
          <CommitteeAttendancePanel />
        </>
      }
    >
      <ReviewCard title="Dean of Student Life" note="Final decision on club requests.">
        <OverviewPanel columns="4">
          <NumberCard label="Requests awaiting decision" note="Open final review queue" count="requests" panel="pendingRequestsSection" />
          <NumberCard label="Entry permits" note="View only" count={{ 'data-entry-permit-count': '' }} data-entry-permit-overview="" />
          <RestartCard />
          <NumberCard label="Event attendance" note="View check-in records" count="eventAttendance" id="overviewAttendanceBtn" />
          <NumberCard label="Attendance lists" note="Lists to approve" count="attendanceApprovals" id="overviewReviewsBtn" />
        </OverviewPanel>
        <RequestsPanel />
        <StudentFeedbackPanel />
        <GraduatesPanel />
        <AddClubPanel />
        <section
          id="speakerReviewPanel"
          className="committee-inline-panel speaker-dashboard-panel"
          hidden
          aria-labelledby="speakerReviewTitle"
        >
          <SpeakerLinkPanel id="deanSpeakerInviteSection">
            <div id="deanSpeakerInvitePanel" className="speaker-panel"></div>
          </SpeakerLinkPanel>
          <div className="speaker-panel">
            <span className="committee-label">FINAL REVIEW</span>
            <h2 id="speakerReviewTitle">External speaker requests</h2>
            <p id="speakerReviewMessage" className="speaker-message" role="status" aria-live="polite">
              Checking reviewer access…
            </p>
            <div id="speakerReviewTools" className="speaker-review-tools" hidden>
              <label>
                Search requests
                <input id="speakerReviewSearch" type="search" autoComplete="off" placeholder="Name, email, topic, or company" />
              </label>
              <label>
                Filter by status
                <select id="speakerReviewFilter">
                  <option value="all">All statuses</option>
                  <option value="pending_club">Pending club</option>
                  <option value="pending_dean">Pending Dean of Student Life</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                  <option value="changes_requested">Changes requested</option>
                </select>
              </label>
              <button id="speakerReviewExport" className="secondary-btn" type="button" disabled>
                Export Excel
              </button>
            </div>
            <div id="speakerReviewList" className="speaker-request-list" aria-live="polite"></div>
          </div>
        </section>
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
      <SpeakerReview />
      <FeedbackReview />
      <StaffGraduates />
      <AddClub />
      {createPortal(
        <SpeakerInvitations
          base="/api/dean/speaker-invites"
          setupClassName="speaker-form-actions speaker-invite-setup-actions"
          lazyPanel="speakerReviewPanel"
        />,
        document.getElementById('deanSpeakerInvitePanel')
      )}
    </>
  );
}
