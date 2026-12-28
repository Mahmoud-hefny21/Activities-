// The page at /dashboards/security-dashboard.html, served by Express (services/platform/react-pages.js) from this file.
import { CommitteeReview } from '../../components/staff/committee-review.jsx';
import { AttachmentPreviewDialog, RequestDialog, StatusOverviewDialog } from '../../components/staff/committee-review-dialogs.jsx';
import {
  ApprovalHead,
  approvalBodyProps,
  ApprovalPage,
  MenuItem,
  MenuStart,
  NumberCard,
  OverviewPanel,
  RequestsPanel,
  ReviewCard
} from '../../components/shared/staff-dashboard.jsx';
export const htmlProps = { lang: 'en' };
export const bodyProps = approvalBodyProps;

export const Head = () => <ApprovalHead title="Security Office Dashboard" />;

export function Body() {
  return (
    <ApprovalPage
      heading="Security Office dashboard"
      scope="security"
      label="Security Office dashboard"
      brand="Security Office"
      menu={
        <>
          <MenuStart requests="Entry permits" />
          <h3>REVIEWS</h3>
          <MenuItem id="openStatusOverviewBtn" panel="statusOverviewDialog" badge="entryPermits">
            All requests
          </MenuItem>
          <MenuItem id="openRestartOverviewBtn" panel="statusOverviewDialog">
            Restart review
          </MenuItem>
        </>
      }
      dialogs={
        <>
          <RequestDialog
            label="ENTRY PERMIT DETAILS"
            imageAlt="Entry Permit request image"
            approve="Approve & send back to Public Relations"
            restart="Restart Security Office review"
          />
          <AttachmentPreviewDialog alt="Entry Permit attachment" />
          <StatusOverviewDialog label="ENTRY PERMIT TRACKING" title="All entry permits" />
        </>
      }
    >
      <ReviewCard title="Security Office" note="Entry permits">
        <OverviewPanel columns="1">
          <NumberCard
            label="Entry permits awaiting review"
            note="Open the security review queue"
            count="requests"
            panel="pendingRequestsSection"
          />
          <NumberCard label="Restart review" note="Permits you approved" count="restarts" id="overviewRestartsBtn" />
        </OverviewPanel>
        <RequestsPanel title="Entry permits" />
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
    </>
  );
}
