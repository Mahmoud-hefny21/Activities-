// The empty dialogs of a review dashboard, drawn by the server; committee-review.jsx fills them.
import ROLE_NAMES from '../../../services/staff/role-names.json';

// The frames this file fills, rendered on the server by the dashboards that share them.
export function RequestDialog({
  label = 'REQUEST DETAILS',
  imageAlt = 'Club request image',
  approve = 'Accept',
  restart = 'Restart review',
  children
}) {
  return (
    <dialog id="requestDialog" className="request-dialog" aria-labelledby="detailTitle">
      <div className="request-dialog-inner">
        <div className="request-dialog-close-rail">
          <button type="button" id="detailsCancelBtn" className="request-dialog-close" aria-label="Close request details">
            ×
          </button>
        </div>
        <div className="request-details-hero">
          <div id="requestDetailImageWrap" className="request-detail-image-wrap" hidden>
            <img id="requestDetailImage" className="request-detail-image" alt={imageAlt} />
          </div>
          <div className="request-dialog-head request-details-head">
            <div>
              <div className="committee-label">{label}</div>
              <h2 id="detailTitle"></h2>
            </div>
          </div>
        </div>
        <div id="requestDetails" className="detail-grid"></div>
        <div className="dialog-actions">
          <button id="dialogApproveBtn" className="approve" data-dialog-action="approve">
            {approve}
          </button>
          <button id="dialogRejectBtn" className="reject" data-dialog-action="reject">
            Reject
          </button>
          <button id="requestChangesBtn" className="changes" data-dialog-action="request_edit" hidden>
            Request edits
          </button>
          <button id="reopenRequestBtn" className="reopen-review" type="button" hidden>
            {restart}
          </button>
          {children}
        </div>
      </div>
    </dialog>
  );
}

export function AttachmentPreviewDialog({ alt = 'Request attachment' }) {
  return (
    <dialog id="attachmentPreviewDialog" className="attachment-preview-dialog" aria-label="Attachment preview">
      <div className="attachment-preview-panel">
        <button type="button" className="attachment-preview-close" aria-label="Close attachment preview" data-close-dialog="">
          ×
        </button>
        <img id="attachmentPreviewImage" alt={alt} />
      </div>
    </dialog>
  );
}

export function StatusOverviewDialog({ label = 'TRACKING', title = 'Request statuses' }) {
  return (
    <dialog id="statusOverviewDialog" className="status-overview-dialog" aria-labelledby="statusOverviewTitle">
      <div className="status-overview-inner">
        <div className="request-dialog-head">
          <div>
            <div className="committee-label">{label}</div>
            <h2 id="statusOverviewTitle">{title}</h2>
          </div>
          <button type="button" id="closeStatusOverviewBtn" className="request-dialog-close" aria-label="Close request status">
            ×
          </button>
        </div>
        <div id="statusOverviewList" className="status-overview-list" aria-live="polite"></div>
      </div>
    </dialog>
  );
}
