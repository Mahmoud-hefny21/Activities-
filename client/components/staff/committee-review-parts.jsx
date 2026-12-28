// What an office sees of a club request: the cards, the details, the decisions and the review history (committee-review.jsx).
import ROLE_NAMES from '../../../services/staff/role-names.json';
import { confirmAction } from '../shared/site-dialog.jsx';
import { ReturnRequest } from './return-request.jsx';
import { CollaboratorStatuses } from '../content/collaboration.jsx';
import { useRef, useState } from 'react';
import { isEmpty, NotFilledIn, readableDate } from './request-facts.jsx';
import { activeComment, el, plainWords as plain, dateTime } from '../../lib/helpers.js';

const TYPE_LABELS = {
  event: 'Event',
  feed: 'Feed',
  sponsor: 'Sponsor',
  booth: 'Booth',
  entry_permit: 'Entry Permit',
  year_plan: 'Year plan'
};
const ITEM_LABELS = {
  event: 'event',
  feed: 'feed post',
  sponsor: 'sponsor request',
  booth: 'booth request',
  entry_permit: 'Entry Permit',
  year_plan: 'year plan'
};
const STAGE_OF = { pr: 'pending_pr', english: 'pending_english', security: 'pending_security', dean: 'pending_dean' };
export const FRESH_MS = 25_000;
const STATUS_LABELS = {
  draft: 'Draft',
  pending_supervisor: 'Waiting for Faculty Advisor',
  pending_pr: 'Waiting for Public Relations',
  pending_english: 'Waiting for English Department',
  pending_security: 'Waiting for Security Office',
  pending_dean: 'Waiting for Dean of Student Life',
  changes_requested: 'Changes requested',
  rejected: 'Rejected',
  published: 'Published · Dean of Student Life approved',
  scheduled: 'Approved & scheduled',
  approved: 'Approved · Internal',
  deleted: 'Deleted'
};
const TIMELINE_STATUS = {
  draft: 'Draft',
  pending_supervisor: 'Under Faculty Advisor review',
  pending_pr: 'Under Public Relations review',
  pending_english: 'Under English Department review',
  pending_security: 'Under Security Office review',
  pending_dean: 'Under Dean of Student Life review',
  changes_requested: 'Edits requested',
  rejected: 'Rejected',
  published: 'Approved / Published',
  scheduled: 'Approved & scheduled',
  approved: 'Approved · Internal only'
};
const ACTIONS = {
  submitted: 'Submitted the request',
  resubmitted: 'Resubmitted the request',
  approve: 'Approved the request',
  reject: 'Rejected the request',
  request_edit: 'Requested edits',
  restarted_review: 'Restarted review',
  returned_to_pr: 'Returned the request to Public Relations review',
  returned_to_english: 'Returned the request to English Department review',
  returned_to_security: 'Returned the permit to the Security Office',
  comment: 'Added a comment',
  comment_deleted: 'Deleted a comment',
  deleted: 'Deleted the request'
};
export const isPending = item => /^pending_/.test(item?.status || '');
export const typeLabel = type => TYPE_LABELS[type] || type || 'Content';
export const itemLabel = item => ITEM_LABELS[item?.type] || 'request';
const listDate = item => (item?.type === 'booth' ? item.boothOpenDate || item.date || '' : item?.date || '');
const formatStatus = status => plain(status || 'unknown');
export const keysOf = items => items.map(item => `${item.id}:${item.updatedAt || item.status || ''}`);
export const imageOf = item =>
  item.image || (item.type === 'sponsor' ? item.sponsorLogo : '') || (['entry_permit', 'booth'].includes(item.type) ? item.clubImage : '');
export const jsonResponse = items => new Response(JSON.stringify(items), { status: 200, headers: { 'Content-Type': 'application/json' } });
export const post = body => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

function listMeta(item) {
  if (item?.type === 'sponsor')
    return [item.clubName, typeLabel(item.type), item.sponsorCompany, item.sponsorType, item.sponsorAmount].filter(Boolean).join(' · ');
  if (item?.type === 'booth') return [item.clubName, typeLabel(item.type), listDate(item), item.boothLocation].filter(Boolean).join(' · ');
  return [item.clubName, typeLabel(item.type), listDate(item) || 'no date', item.location].filter(Boolean).join(' · ');
}
function hasCurrentApproval(item, role) {
  const history = Array.isArray(item.workflowHistory)
    ? [...item.workflowHistory].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
    : [];
  const approvalIndex = history.reduce((latest, event, index) => (event.role === role && event.action === 'approve' ? index : latest), -1);
  if (approvalIndex < 0) return false;
  return !history.slice(approvalIndex + 1).some(event => {
    if (event.role === 'dean' && event.action === 'returned_to_pr') return true;
    if (event.role === 'dean' && event.action === 'returned_to_english') return ['english', 'dean'].includes(role);
    if (event.role === 'dean' && event.action === 'returned_to_security') return ['security', 'dean'].includes(role);
    if (event.action === 'restarted_review' || event.action === 'request_edit') {
      return (
        event.role === role ||
        (role === 'dean' && ['pr', 'english', 'security'].includes(event.role)) ||
        (role === 'english' && event.role === 'pr') ||
        (role === 'security' && event.role === 'pr')
      );
    }
    if (event.role === 'club' && event.action === 'resubmitted') {
      if (event.toStatus === 'pending_pr') return true;
      if (event.toStatus === 'pending_english') return ['english', 'dean'].includes(role);
      if (event.toStatus === 'pending_security') return ['security', 'dean'].includes(role);
    }
    return false;
  });
}
export const canRestartFor = (item, role) =>
  ['pr', 'english', 'security'].includes(role) &&
  !['draft', 'changes_requested', { pr: 'pending_pr', english: 'pending_english', security: 'pending_security' }[role]].includes(
    item.status
  ) &&
  (role !== 'security' || item.type === 'entry_permit');

// "Restart review" lists only what this office approved and has since moved past it (a permit goes from Security back to PR).
export const isRestartable = (item, role) =>
  item.workflow
    ? Boolean(item.returns?.restartAs) || (item.returns?.pending?.kind === 'restart' && item.returns.pending.by === role)
    : item.departmentApproved &&
      canRestartFor(item, role) &&
      item.status !== 'pending_supervisor' &&
      !(role === 'english' && item.status === 'pending_pr');

const EYE = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

// The comment box and buttons of a workflow-managed request (approve / reject / request changes as allowed).
function WorkflowActions({ item, source, busy, comment, r }) {
  const allowed = new Set(item.workflowActions || []);
  if (!allowed.size) return null;
  return (
    <>
      <input
        ref={comment}
        placeholder={allowed.has('reject') ? 'Comment (required for rejection)' : 'Comment (optional)'}
        data-comment={item.id}
        data-workflow-comment="true"
      />
      {[
        ['approve', 'Approve'],
        ['reject', 'Reject']
      ]
        .filter(([action]) => allowed.has(action))
        .map(([action, label]) => (
          <button
            key={action}
            type="button"
            className={action}
            disabled={busy}
            onClick={() => r.act(item, action, { source, comment: comment.current.value })}
          >
            {label}
          </button>
        ))}
      {allowed.has('request_changes') && (
        <button type="button" className="changes" disabled={busy} onClick={() => r.openDetails(item)}>
          Request edits
        </button>
      )}
    </>
  );
}

// Approve, reject and (for a committee) send back for an edit.
function Decisions({ role, busy, run }) {
  return (
    <>
      <button type="button" className="approve" disabled={busy} onClick={() => run('approve')}>
        Approve
      </button>
      <button type="button" className="reject" disabled={busy} onClick={() => run('reject')}>
        Reject
      </button>
      {['pr', 'english', 'security'].includes(role) && (
        <button type="button" className="changes" disabled={busy} onClick={() => run('request_edit')}>
          Request edits
        </button>
      )}
    </>
  );
}

const Returns = ({ item, r }) =>
  item.workflow ? <ReturnRequest id={item.id} revision={item.workflowRevision} returns={item.returns} onDone={r.reloadAll} /> : null;

export function QueueCard({ item, r }) {
  const [busy, setBusy] = useState(false);
  const comment = useRef(null);
  const role = r.role();
  const image = imageOf(item);
  const run = action => r.act(item, action, { comment: comment.current.value, setBusy });
  const returned = Array.isArray(item.workflowHistory)
    ? [...item.workflowHistory].reverse().find(event => event.role === 'dean' && event.action === `returned_to_${role}`)
    : null;
  return (
    <article className="req-card">
      {image && (
        <img
          src={window.FeedMedia.poster(image)}
          alt={`${item.clubName || 'Club'} ${item.image || item.sponsorLogo ? 'request image' : 'logo'}`}
          loading="lazy"
          decoding="async"
        />
      )}
      <div className="req-summary" style={{ flex: '1' }}>
        <strong>{item.title || 'Untitled request'}</strong>
        <div className="req-meta">{listMeta(item)}</div>
        {item.publishAt && <div className="req-meta content-publish-time">{`Requested publication: ${dateTime(item.publishAt)}`}</div>}
        <CollaboratorStatuses collaborators={item.collaborators} />
        {returned?.comment && (
          <div
            className="status-overview-meta"
            style={{ whiteSpace: 'pre-wrap', color: '#92400e' }}
          >{`Dean's note for ${{ pr: 'Public Relations', english: 'English Department', security: 'Security Office' }[role] || 'committee'}: ${returned.comment}`}</div>
        )}
      </div>
      {item.clubNotice && (
        <details className="content-review-update">
          <summary title="Open the full review update">Review update</summary>
          <p>{window.MiuUI.facultyAdvisorText(item.clubNotice)}</p>
        </details>
      )}
      <div className="req-actions">
        {item.workflow ? (
          <WorkflowActions
            item={item}
            source="queue"
            busy={busy}
            comment={comment}
            r={{ ...r, act: (it, action, options) => r.act(it, action, { ...options, setBusy }) }}
          />
        ) : (
          <>
            <input placeholder="Comment (optional)" data-comment={item.id} ref={comment} />
            <Decisions role={role} busy={busy} run={run} />
          </>
        )}
        <button
          type="button"
          className="view-details"
          aria-label={`View details for ${item.title || 'request'}`}
          disabled={busy}
          onClick={() => r.openDetails(item)}
        >
          {EYE}
          <span>View details</span>
        </button>
        <Returns item={item} r={r} />
        {!item.workflow && (role === 'dean' || role === 'pr') && (
          <button
            type="button"
            className="delete"
            disabled={busy}
            onClick={async () => {
              if (
                await confirmAction(
                  `Are you sure you want to delete this ${itemLabel(item)}? It will be removed from the published content.`
                )
              )
                run('delete');
            }}
          >
            Delete
          </button>
        )}
        {item.workflow && item.canDelete && (
          <button type="button" className="delete" disabled={busy} onClick={() => r.deleteForGood(item)}>
            Delete
          </button>
        )}
      </div>
    </article>
  );
}

export function StatusCard({ item, r }) {
  const [busy, setBusy] = useState(false);
  const comment = useRef(null);
  const role = r.role();
  const image = imageOf(item);
  const active = activeComment(item);
  const canReview = item.status === STAGE_OF[role];
  const canRestart = canRestartFor(item, role);
  const run = action => r.act(item, action, { source: 'status', comment: comment.current.value, setBusy });
  return (
    <article className={'req-card' + (image ? '' : ' no-image')}>
      {image && <img src={window.FeedMedia.poster(image)} alt="" loading="lazy" decoding="async" />}
      <div style={{ flex: '1' }}>
        <strong>{item.title || 'Untitled request'}</strong>
        <div className="status-overview-meta">{listMeta(item)}</div>
        <span className={`status-overview-pill ${item.status || ''}`}>{STATUS_LABELS[item.status] || formatStatus(item.status)}</span>
        {active && (
          <p
            className="status-overview-meta"
            style={{ margin: '7px 0 0', whiteSpace: 'pre-wrap' }}
          >{`${ROLE_NAMES[active.role] || 'Review team'}: ${active.text}`}</p>
        )}
      </div>
      <div className="req-actions">
        {item.workflow ? (
          <WorkflowActions
            item={item}
            source="status"
            busy={busy}
            comment={comment}
            r={{ ...r, act: (it, action, options) => r.act(it, action, { ...options, setBusy }) }}
          />
        ) : (
          canReview && (
            <>
              <input placeholder="Comment (optional)" data-comment={item.id} ref={comment} />
              <Decisions role={role} busy={busy} run={run} />
            </>
          )
        )}
        {item.workflow ? (
          <Returns item={item} r={r} />
        ) : (
          !canReview && canRestart && <ReturnRequest returns={{ restartAs: role }} restart={text => r.restartReview(item, text, false)} />
        )}
        <button
          type="button"
          className="view-details"
          disabled={busy}
          onClick={() => (item.workflow ? r.openDetails(item, 'status') : r.loadStatusDetails(item.id))}
        >
          {EYE}
          <span>View details</span>
        </button>
        {role === 'dean' && !item.workflow && (
          <button type="button" className="view-details" disabled={busy} onClick={() => r.loadReviewHistory(item.id)}>
            Review all edits
          </button>
        )}
        {(item.workflow ? item.canDelete : role === 'dean' || role === 'pr') && (
          <button
            type="button"
            className="delete"
            disabled={busy}
            onClick={() => (item.workflow ? r.deleteForGood(item) : r.deleteFromStatus(item))}
          >
            Delete
          </button>
        )}
      </div>
    </article>
  );
}

const Detail = ({ label, value, wide = false }) => (
  <section className={`detail-item${wide ? ' detail-wide' : ''}`}>
    <h3>{label}</h3>
    <p>{value}</p>
  </section>
);
export function RequestDetails({ open, r }) {
  const { item, context, canReturn, canRestart } = open;
  const role = r.role();
  const statusContext = context === 'status';
  const rows = [
    ['Club', item.clubName],
    ['Type', typeLabel(item.type)],
    ['Status', formatStatus(item.status)]
  ];
  if (item.type === 'sponsor')
    rows.push(
      ['Sponsor name', item.sponsorName || item.title],
      ['Company name', item.sponsorCompany],
      ['Contact person', item.sponsorContact],
      ['Email', item.sponsorEmail],
      ['Phone number', item.sponsorPhone],
      ['Sponsorship type', item.sponsorType],
      ['Sponsorship amount/value', item.sponsorAmount],
      ['Sponsorship benefits', item.sponsorBenefits, true],
      ['Description', item.sponsorDescription || item.description, true],
      ['Additional notes', item.sponsorNotes, true]
    );
  else if (item.type === 'booth')
    rows.push(
      ['Booth name', item.boothName || item.title],
      ['Booth purpose', item.boothPurpose, true],
      ['Description', item.boothDescription || item.description, true],
      ['Preferred location', item.boothLocation],
      ['Booth size', item.boothSize],
      ['Required equipment', item.boothEquipment, true],
      ['Setup date', readableDate(item.boothSetupDate)],
      ['Opening date', readableDate(item.boothOpenDate)],
      ['Closing date', readableDate(item.boothCloseDate)],
      ['Contact person', item.boothContact],
      ['Additional notes', item.boothNotes, true]
    );
  else
    rows.push(
      ['Date', readableDate(item.date)],
      ['Time', window.formatSiteTime(item.time)],
      ['Location', item.location],
      ['Budget', item.budget]
    );
  // Short facts first, then the long texts.
  const filled = rows.filter(([, value]) => !isEmpty(value) && value !== item.title).sort((a, b) => Boolean(a[2]) - Boolean(b[2]));
  const permits = item.type === 'entry_permit' && Array.isArray(item.permitItems) && item.permitItems.length > 0;
  const showDescription = item.type !== 'sponsor' && item.type !== 'booth' && (item.type !== 'entry_permit' || !item.permitItems?.length);
  const agreement =
    item.type === 'sponsor' &&
    item.sponsorAttachment &&
    /^(?:https:\/\/|data:application\/(?:pdf|msword|vnd\.ms-powerpoint|vnd\.openxmlformats-officedocument\.(?:wordprocessingml\.document|presentationml\.presentation));base64,)/i.test(
      item.sponsorAttachment
    );
  const sponsorLogo = item.type === 'sponsor' && item.sponsorLogo;
  const active = activeComment(item);
  const deanReturn = role === 'dean' && canReturn;
  const preview = (src, alt) => event => {
    event.preventDefault();
    r.openAttachmentPreview(src, alt);
  };
  const timeline = Array.isArray(item.workflowHistory)
    ? [...item.workflowHistory].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    : [];
  return (
    <>
      {filled.map(([label, value, wide], index) => (
        <Detail key={index} label={label} value={value} wide={wide} />
      ))}
      {permits && (
        <section className="detail-item detail-wide">
          <h3>People and items requested</h3>
          <div className="entry-permit-table-wrap">
            <table className="entry-permit-table">
              <thead>
                <tr>
                  <th scope="col">Quantity</th>
                  <th scope="col">Number / ID</th>
                  <th scope="col">Details</th>
                </tr>
              </thead>
              <tbody>
                {item.permitItems.map((permit, index) => (
                  <tr key={index}>
                    {[
                      ['Quantity', permit.quantity],
                      ['Number / ID', permit.number],
                      ['Details', permit.details]
                    ].map(([label, value]) => (
                      <td key={label} data-label={label}>
                        {value == null ? '' : String(value)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {showDescription && !isEmpty(item.description) && <Detail label="Description" value={item.description} wide />}
      <NotFilledIn labels={rows.filter(([, value]) => isEmpty(value)).map(([label]) => label)} />
      <section className="detail-item detail-wide">
        <h3>Attachments</h3>
        {item.image && (
          <a href={item.image} onClick={preview(item.image, `${item.clubName || 'Club'} request attachment`)}>
            Open attachment
          </a>
        )}
        {sponsorLogo && (
          <>
            <a href={item.sponsorLogo} onClick={preview(item.sponsorLogo, 'Company logo')}>
              Open company logo
            </a>
            <img src={item.sponsorLogo} alt="Company logo" className="detail-attachment" />
          </>
        )}
        {agreement && (
          <a href={item.sponsorAttachment} target="_blank" rel="noopener noreferrer">
            Open agreement / attachment
          </a>
        )}
        {!item.image && !sponsorLogo && !agreement && <p>No attachments</p>}
      </section>
      {active && (
        <section className="detail-item detail-wide comment-history">
          <h3>Active comment</h3>
          <p
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: '10px',
              marginBottom: '8px',
              whiteSpace: 'pre-wrap'
            }}
          >
            <strong>{`${ROLE_NAMES[active.role] || 'Committee'}: `}</strong>
            <span style={{ flex: '1' }}>{active.text}</span>
            {role === active.role && (
              <button
                type="button"
                className="mini-btn"
                style={{
                  flex: '0 0 auto',
                  padding: '5px 10px',
                  border: '1px solid #c9222a',
                  borderRadius: '999px',
                  background: '#fff',
                  color: '#a51c22',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
                onClick={() => r.deleteOwnComment(item)}
              >
                Delete
              </button>
            )}
          </p>
        </section>
      )}
      <section className="detail-item detail-wide add-comment" hidden={statusContext && !canRestart && role !== 'dean'}>
        <h3>{deanReturn ? 'Note for the committee receiving this request' : 'Add your comment'}</h3>
        <label htmlFor="dialogComment" style={{ display: 'block', marginTop: '12px', fontWeight: 700 }}>
          {deanReturn ? 'Required note' : 'Comment'}
        </label>
        <textarea
          id="dialogComment"
          rows={3}
          maxLength={2000}
          style={{
            width: '100%',
            marginTop: '6px',
            padding: '10px 12px',
            border: '1px solid #ddd',
            borderRadius: '12px',
            resize: 'vertical'
          }}
          placeholder={role === 'dean' ? 'What should they check? The club does not see this note.' : 'Write a comment for the club'}
          onInput={event => {
            if (canReturn)
              ['returnToPrBtn', 'returnToEnglishBtn', 'returnToSecurityBtn'].forEach(id => {
                if (el(id)) el(id).disabled = !event.currentTarget.value.trim();
              });
          }}
        ></textarea>
        <button
          id="sendCommentBtn"
          type="button"
          className="secondary-btn"
          style={{ marginTop: '8px' }}
          hidden={statusContext && role !== 'dean'}
          onClick={() => r.act(item, 'comment', { fromDialog: true })}
        >
          Send comment
        </button>
      </section>
      {role === 'dean' && (
        <section className="detail-item detail-wide">
          <h3>Committee approvals</h3>
          <div className="committee-approval-list">
            {(item.type === 'entry_permit' ? ['pr', 'security', 'dean'] : ['pr', 'english', 'dean']).map(committee => {
              const approved = hasCurrentApproval(item, committee);
              return (
                <div key={committee} className="committee-approval-row">
                  <span>{ROLE_NAMES[committee]}</span>
                  <strong className={approved ? 'is-approved' : 'is-pending'}>{approved ? 'Approved' : 'Not approved yet'}</strong>
                </div>
              );
            })}
          </div>
          <h3 className="committee-timeline-heading">Timeline</h3>
          <div className="committee-workflow-timeline">
            {!timeline.length && <p className="committee-timeline-empty">No history yet.</p>}
            {timeline.map((event, index) => {
              const actor = HISTORY_ROLES[event.role] || event.role;
              const stamp = event.createdAt ? new Date(event.createdAt) : null;
              const valid = stamp && !Number.isNaN(stamp.getTime());
              const action = plain(event.action || '');
              const label = action ? `${action[0].toUpperCase()}${action.slice(1)}` : '';
              return (
                <article key={index} className="committee-timeline-event">
                  <time className="committee-timeline-date" dateTime={valid ? stamp.toISOString() : undefined}>
                    {valid
                      ? stamp.toLocaleString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                          hour12: true
                        })
                      : 'Date unavailable'}
                  </time>
                  <p className="committee-timeline-description">{`${actor}${label ? ` ${label}` : ''}${event.comment ? `: ${event.comment}` : ''}`}</p>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}

const HISTORY_ROLES = { ...ROLE_NAMES, club: 'Club', system: 'Workflow' };
export function ReviewHistory({ item, focus, r }) {
  const events = Array.isArray(item.workflowHistory) ? [...item.workflowHistory] : [];
  if (!events.length && item.submittedAt) {
    events.push({
      role: 'club',
      actorRole: 'president',
      action: 'submitted',
      fromStatus: 'draft',
      toStatus: 'pending_pr',
      createdAt: item.submittedAt
    });
    for (const comment of item.commentHistory || [])
      events.push({
        role: comment.role,
        action: item.status === 'changes_requested' && comment.role === item.editRequestedBy ? 'request_edit' : 'comment',
        comment: comment.text,
        createdAt: comment.createdAt
      });
    events.push({
      role: 'system',
      action: `Current status: ${timelineStatus(item.status)}`,
      createdAt: item.updatedAt || item.submittedAt
    });
  }
  events.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  if (!events.length) return <p>No history yet.</p>;
  const returnable = ['pending_dean', 'published', 'approved'].includes(item.status);
  return events.map((event, index) => {
    const key = ['request_edit', 'returned_to_pr', 'returned_to_english', 'returned_to_security'].includes(event.action)
      ? 'request_edit'
      : event.action === 'reject' || event.action === 'deleted'
        ? 'reject'
        : event.action === 'resubmitted'
          ? 'resubmitted'
          : event.action === 'approve'
            ? 'approve'
            : 'comment';
    const role = HISTORY_ROLES[event.role] || event.role || 'Workflow';
    const moment = event.createdAt ? new Date(event.createdAt) : null;
    const valid = moment && !Number.isNaN(moment.getTime());
    const approve = event.action === 'approve';
    const badge =
      event.action === 'request_edit'
        ? 'Request edits'
        : event.action === 'returned_to_pr'
          ? 'Returned to Public Relations'
          : event.action === 'returned_to_english'
            ? 'Returned to English Department'
            : event.action === 'returned_to_security'
              ? 'Returned to Security Office'
              : event.action === 'reject'
                ? 'Rejected'
                : event.action === 'deleted'
                  ? 'Deleted'
                  : event.action === 'resubmitted'
                    ? 'Resubmitted'
                    : 'Comment';
    return (
      <article
        key={index}
        className={`review-history-entry ${key}${focus && event.role === focus ? ' focused-review' : ''}`}
        data-role={event.role || ''}
      >
        <h3>
          {`${role} ${displayAction(event.action)}`}
          {approve ? <span className="review-history-badge">Done</span> : <span className={`review-history-badge ${key}`}>{badge}</span>}
        </h3>
        <p>{`Status: ${timelineStatus(event.fromStatus)} → ${timelineStatus(event.toStatus)}`}</p>
        {event.comment && <p>{`Comment: ${event.comment}`}</p>}
        <p>{`User: ${event.actorEmail || (event.role === 'club' ? 'Club account (legacy record)' : `${role} (legacy record)`)}`}</p>
        <p>{`Date: ${valid ? moment.toLocaleDateString('en-GB') : 'Not recorded'}`}</p>
        <p>{`Time: ${valid ? window.formatSiteTime(moment) : 'Not recorded'}`}</p>
        {approve && (
          <div className="review-committee-links">
            {(item.type === 'entry_permit' ? [] : ['pr', 'english']).map(target => (
              <button
                key={target}
                type="button"
                disabled={!returnable}
                title={
                  returnable
                    ? `Return the request to ${ROLE_NAMES[target]} with a comment`
                    : 'Available after the request reaches Dean of Student Life review'
                }
                onClick={() => r.openHistoryReturn(target)}
              >{`Send back to ${ROLE_NAMES[target]}`}</button>
            ))}
          </div>
        )}
      </article>
    );
  });
}
const timelineStatus = status => TIMELINE_STATUS[status] || (status ? plain(status) : '—');
const displayAction = action => ACTIONS[action] || (action ? plain(action) : 'Updated the request');
