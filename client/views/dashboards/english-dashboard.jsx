// The page at /dashboards/english-dashboard.html, served by Express (services/platform/react-pages.js) from this file.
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

export const Head = () => <ApprovalHead title="English Department Dashboard" />;

export function Body() {
  return (
    <ApprovalPage
      heading="English Department dashboard"
      scope="english"
      label="English Department dashboard"
      brand="English Department"
      menu={
        <>
          <MenuStart requests="Pending requests" />
          <h3>REVIEWS</h3>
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
          <RequestDialog />
          <AttachmentPreviewDialog />
          <StatusOverviewDialog label="REQUEST TRACKING" title="All requests" />
        </>
      }
    >
      <ReviewCard title="English Department" note="Language review">
        <OverviewPanel columns="2">
          <NumberCard label="Requests to review" note="Open English review queue" count="requests" panel="pendingRequestsSection" />
          <NumberCard label="Restart review" note="Requests returned for review" count="allRequests" id="overviewRestartsBtn" />
        </OverviewPanel>
        <RequestsPanel />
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
