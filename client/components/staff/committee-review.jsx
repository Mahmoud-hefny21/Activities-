// Request review for the PR, English, Security Office and Dean dashboards (React port of committee-dashboard.js).
// The dialog frames, sidebar and hero stay server-rendered: the dashboard sidebar component moves the status panel into
// the dashboard content, and each page has its own dialog buttons (the Dean's return / delete buttons).
// React draws the request queue (#requestsList), the status list (#statusOverviewList), the request details
// (#requestDetails) and the review history (#reviewHistoryList); the frame buttons are set as before.
import { confirmAction } from '../shared/site-dialog.jsx';
import { deleteRequest } from './workflow.jsx';
import { CollaboratorStatuses } from '../content/collaboration.jsx';
import { useEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { whenReady } from '../../lib/when-ready.js';
import { el, plainWords as plain } from '../../lib/helpers.js';

const TYPE_LABELS = { event: 'Event', feed: 'Feed', sponsor: 'Sponsor', booth: 'Booth', entry_permit: 'Entry Permit', year_plan: 'Year Plan' };
const ITEM_LABELS = { event: 'event', feed: 'feed post', sponsor: 'sponsor request', booth: 'booth request', entry_permit: 'Entry Permit', year_plan: 'year plan' };
const CLOSED = new Set(['draft', 'approved', 'rejected', 'published', 'scheduled', 'deleted']);
const COMMITTEES = { pr: 'PR Department', english: 'English Department', security: 'Security Office', dean: 'Dean' };
const STAGE_OF = { pr: 'pending_pr', english: 'pending_english', security: 'pending_security', dean: 'pending_dean' };
const RESTART_NAME = { pr: 'PR ', english: 'English ', security: 'Security ' };
const FRESH_MS = 25_000;
const STATUS_LABELS = {
  draft: 'Draft', pending_supervisor: 'Waiting for Faculty Advisor', pending_pr: 'Waiting for PR', pending_english: 'Waiting for English',
  pending_security: 'Waiting for Security Office', pending_dean: 'Waiting for Dean', changes_requested: 'Changes requested', rejected: 'Rejected',
  published: 'Published · Dean approved', scheduled: 'Approved & Scheduled', approved: 'Approved · Internal', deleted: 'Deleted'
};
const TIMELINE_STATUS = {
  draft: 'Draft', pending_supervisor: 'Under Faculty Advisor review', pending_pr: 'Under PR Review', pending_english: 'Under English Review',
  pending_security: 'Under Security Office Review', pending_dean: 'Under Dean Review', changes_requested: 'Edit Requested', rejected: 'Rejected',
  published: 'Approved / Published', scheduled: 'Approved & Scheduled', approved: 'Approved · Internal only'
};
const ACTIONS = {
  submitted: 'Submitted the request', resubmitted: 'Resubmitted the request', approve: 'Approved the request', reject: 'Rejected the request',
  request_edit: 'Requested edits', restarted_review: 'Restarted review', returned_to_pr: 'Returned the request to PR review',
  returned_to_english: 'Returned the request to English review', returned_to_security: 'Returned the permit to the Security Office',
  comment: 'Added a comment', comment_deleted: 'Deleted a comment', deleted: 'Deleted the request'
};
const isActive = item => !CLOSED.has(item?.status);
const isPending = item => /^pending_/.test(item?.status || '');
const typeLabel = type => TYPE_LABELS[type] || type || 'Content';
const itemLabel = item => ITEM_LABELS[item?.type] || 'request';
const listDate = item => (item?.type === 'booth' ? item.boothOpenDate || item.date || '' : item?.date || '');
const formatStatus = status => plain(status || 'unknown');
const keysOf = items => items.map(item => `${item.id}:${item.updatedAt || item.status || ''}`);
const imageOf = item => item.image || (item.type === 'sponsor' ? item.sponsorLogo : '') || (['entry_permit', 'booth'].includes(item.type) ? item.clubImage : '');
const jsonResponse = items => new Response(JSON.stringify(items), { status: 200, headers: { 'Content-Type': 'application/json' } });
const post = body => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

function listMeta(item) {
  if (item?.type === 'sponsor') return [item.clubName, typeLabel(item.type), item.sponsorCompany, item.sponsorType, item.sponsorAmount].filter(Boolean).join(' · ');
  if (item?.type === 'booth') return [item.clubName, typeLabel(item.type), listDate(item), item.boothLocation].filter(Boolean).join(' · ');
  return [item.clubName, typeLabel(item.type), listDate(item) || 'no date', item.location].filter(Boolean).join(' · ');
}
export function hasCurrentApproval(item, role) {
  const history = Array.isArray(item.workflowHistory) ? [...item.workflowHistory].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)) : [];
  const approvalIndex = history.reduce((latest, event, index) => (event.role === role && event.action === 'approve' ? index : latest), -1);
  if (approvalIndex < 0) return false;
  return !history.slice(approvalIndex + 1).some(event => {
    if (event.role === 'dean' && event.action === 'returned_to_pr') return true;
    if (event.role === 'dean' && event.action === 'returned_to_english') return ['english', 'dean'].includes(role);
    if (event.role === 'dean' && event.action === 'returned_to_security') return ['security', 'dean'].includes(role);
    if (event.action === 'restarted_review' || event.action === 'request_edit') {
      return event.role === role || (role === 'dean' && ['pr', 'english', 'security'].includes(event.role)) || (role === 'english' && event.role === 'pr') || (role === 'security' && event.role === 'pr');
    }
    if (event.role === 'club' && event.action === 'resubmitted') {
      if (event.toStatus === 'pending_pr') return true;
      if (event.toStatus === 'pending_english') return ['english', 'dean'].includes(role);
      if (event.toStatus === 'pending_security') return ['security', 'dean'].includes(role);
    }
    return false;
  });
}
export function getActiveComment(item) {
  if (item.status !== 'changes_requested') return null;
  const role = item.editRequestedBy || (item.type === 'entry_permit' ? 'security' : 'english');
  const history = Array.isArray(item.commentHistory) ? item.commentHistory.filter(entry => entry.role === role) : [];
  if (history.length) {
    const latest = [...history].reverse().find(entry => !entry.deletedAt);
    return latest?.text ? { role, text: latest.text } : null;
  }
  if (item.hiddenCommentRoles?.includes(role)) return null;
  const legacy = String(item.comments?.[role] || '').split('\n').filter(Boolean).at(-1);
  return legacy ? { role, text: legacy, legacy: true } : null;
}
const canRestartFor = (item, role) => ['pr', 'english', 'security'].includes(role)
  && !['draft', 'changes_requested', ({ pr: 'pending_pr', english: 'pending_english', security: 'pending_security' })[role]].includes(item.status)
  && (role !== 'security' || item.type === 'entry_permit');

const EYE = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></svg>;

// The comment box and buttons of a workflow-managed request (approve / reject / request changes as allowed).
function WorkflowActions({ item, source, busy, comment, r }) {
  const allowed = new Set(item.workflowActions || []);
  if (!allowed.size) return null;
  return (
    <>
      <input ref={comment} placeholder={allowed.has('reject') ? 'Comment (required for rejection)' : 'Comment (optional)'} data-comment={item.id} data-workflow-comment="true" />
      {[['approve', 'Approve'], ['reject', 'Reject']].filter(([action]) => allowed.has(action)).map(([action, label]) => (
        <button key={action} type="button" className={action} disabled={busy} onClick={() => r.act(item, action, { source, comment: comment.current.value })}>{label}</button>
      ))}
      {allowed.has('request_changes') && <button type="button" className="changes" disabled={busy} onClick={() => r.openDetails(item)}>Request Edit</button>}
    </>
  );
}

function QueueCard({ item, r }) {
  const [busy, setBusy] = useState(false);
  const comment = useRef(null);
  const role = r.role();
  const image = imageOf(item);
  const run = action => r.act(item, action, { comment: comment.current.value, setBusy });
  const returned = Array.isArray(item.workflowHistory) ? [...item.workflowHistory].reverse().find(event => event.role === 'dean' && event.action === `returned_to_${role}`) : null;
  return (
    <article className="req-card">
      {image && <img src={window.FeedMedia.poster(image)} alt={`${item.clubName || 'Club'} ${item.image || item.sponsorLogo ? 'request image' : 'logo'}`} loading="lazy" decoding="async" />}
      <div className="req-summary" style={{ flex: '1' }}>
        <strong>{item.title || 'Untitled request'}</strong><div className="req-meta">{listMeta(item)}</div>
        {item.publishAt && <div className="req-meta content-publish-time">{`Requested publication: ${new Date(item.publishAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`}</div>}
        <CollaboratorStatuses collaborators={item.collaborators} />
        {returned?.comment && <div className="status-overview-meta" style={{ whiteSpace: 'pre-wrap', color: '#92400e' }}>{`Dean's note for ${{ pr: 'PR', english: 'English', security: 'Security Office' }[role] || 'committee'}: ${returned.comment}`}</div>}
      </div>
      {item.clubNotice && <details className="content-review-update"><summary title="Open the full review update">Review update</summary><p>{window.MiuUI.facultyAdvisorText(item.clubNotice)}</p></details>}
      <div className="req-actions">
        {item.workflow ? <WorkflowActions item={item} source="queue" busy={busy} comment={comment} r={{ ...r, act: (it, action, options) => r.act(it, action, { ...options, setBusy }) }} /> : (
          <>
            <input placeholder="Comment (optional)" data-comment={item.id} ref={comment} />
            <button type="button" className="approve" disabled={busy} onClick={() => run('approve')}>Approve</button>
            <button type="button" className="reject" disabled={busy} onClick={() => run('reject')}>Reject</button>
            {['pr', 'english', 'security'].includes(role) && <button type="button" className="changes" disabled={busy} onClick={() => run('request_edit')}>Request Edit</button>}
            {(role === 'dean' || role === 'pr') && <button type="button" className="delete" disabled={busy} onClick={async () => { if (await confirmAction(`Are you sure you want to delete this ${itemLabel(item)}? It will be removed from the published content.`)) run('delete'); }}>Delete</button>}
          </>
        )}
        <button type="button" className="view-details" aria-label={`View details for ${item.title || 'request'}`} disabled={busy} onClick={() => r.openDetails(item)}>{EYE}<span>View Details</span></button>
        {item.workflow && item.canDelete && <button type="button" className="delete" disabled={busy} onClick={() => r.deleteForGood(item)}>Delete</button>}
      </div>
    </article>
  );
}

function StatusCard({ item, r }) {
  const [busy, setBusy] = useState(false);
  const comment = useRef(null);
  const role = r.role();
  const image = imageOf(item);
  const active = getActiveComment(item);
  const canReview = item.status === STAGE_OF[role];
  const canRestart = canRestartFor(item, role);
  const run = action => r.act(item, action, { source: 'status', comment: comment.current.value, setBusy });
  return (
    <article className={'req-card' + (image ? '' : ' no-image')}>
      {image && <img src={window.FeedMedia.poster(image)} alt="" loading="lazy" decoding="async" />}
      <div style={{ flex: '1' }}>
        <strong>{item.title || 'Untitled request'}</strong><div className="status-overview-meta">{listMeta(item)}</div>
        <span className={`status-overview-pill ${item.status || ''}`}>{STATUS_LABELS[item.status] || formatStatus(item.status)}</span>
        {active && <p className="status-overview-meta" style={{ margin: '7px 0 0', whiteSpace: 'pre-wrap' }}>{`${COMMITTEES[active.role] || 'Review team'}: ${active.text}`}</p>}
      </div>
      <div className="req-actions">
        {item.workflow ? <WorkflowActions item={item} source="status" busy={busy} comment={comment} r={{ ...r, act: (it, action, options) => r.act(it, action, { ...options, setBusy }) }} /> : (canReview || canRestart) && (
          <>
            <input placeholder="Comment (optional)" data-comment={item.id} ref={comment} />
            {canReview ? (
              <>
                <button type="button" className="approve" disabled={busy} onClick={() => run('approve')}>Approve</button>
                <button type="button" className="reject" disabled={busy} onClick={() => run('reject')}>Reject</button>
                {['pr', 'english', 'security'].includes(role) && <button type="button" className="changes" disabled={busy} onClick={() => run('request_edit')}>Request Edit</button>}
              </>
            ) : <button type="button" className="reopen-review" onClick={event => r.restartReview(item, comment.current.value, false, event.currentTarget)}>{`Restart ${RESTART_NAME[role] || ''}Review`}</button>}
          </>
        )}
        <button type="button" className="view-details" disabled={busy} onClick={() => (item.workflow ? r.openDetails(item, 'status') : r.loadStatusDetails(item.id))}>{EYE}<span>View Details</span></button>
        {role === 'dean' && !item.workflow && <button type="button" className="view-details" disabled={busy} onClick={() => r.loadReviewHistory(item.id)}>Review All Edits</button>}
        {(item.workflow ? item.canDelete : role === 'dean' || role === 'pr') && <button type="button" className="delete" disabled={busy} onClick={() => (item.workflow ? r.deleteForGood(item) : r.deleteFromStatus(item))}>Delete</button>}
      </div>
    </article>
  );
}

const Detail = ({ label, value, wide = false }) => <section className={`detail-item${wide ? ' detail-wide' : ''}`}><h3>{label}</h3><p>{value || 'Not provided'}</p></section>;
function RequestDetails({ open, r }) {
  const { item, context, canReturn, canRestart } = open;
  const role = r.role();
  const statusContext = context === 'status';
  const rows = [['Club', item.clubName], ['Type', typeLabel(item.type)]];
  if (item.type === 'sponsor') rows.push(['Sponsor Name', item.sponsorName || item.title], ['Company Name', item.sponsorCompany], ['Contact Person', item.sponsorContact], ['Email', item.sponsorEmail], ['Phone Number', item.sponsorPhone], ['Sponsorship Type', item.sponsorType], ['Sponsorship Amount/Value', item.sponsorAmount], ['Sponsorship Benefits', item.sponsorBenefits, true], ['Description', item.sponsorDescription || item.description, true], ['Additional Notes', item.sponsorNotes, true]);
  else if (item.type === 'booth') rows.push(['Booth Name', item.boothName || item.title], ['Booth Purpose', item.boothPurpose, true], ['Description', item.boothDescription || item.description, true], ['Preferred Location', item.boothLocation], ['Booth Size', item.boothSize], ['Required Equipment', item.boothEquipment, true], ['Setup Date', item.boothSetupDate], ['Opening Date', item.boothOpenDate], ['Closing Date', item.boothCloseDate], ['Contact Person', item.boothContact], ['Additional Notes', item.boothNotes, true]);
  else rows.push(['Date', item.date], ['Time', window.formatSiteTime(item.time)], ['Location', item.location], ['Budget', item.budget]);
  const permits = item.type === 'entry_permit' && Array.isArray(item.permitItems) && item.permitItems.length > 0;
  const showDescription = item.type !== 'sponsor' && item.type !== 'booth' && (item.type !== 'entry_permit' || !item.permitItems?.length);
  const agreement = item.type === 'sponsor' && item.sponsorAttachment && /^(?:https:\/\/|data:application\/(?:pdf|msword|vnd\.ms-powerpoint|vnd\.openxmlformats-officedocument\.(?:wordprocessingml\.document|presentationml\.presentation));base64,)/i.test(item.sponsorAttachment);
  const sponsorLogo = item.type === 'sponsor' && item.sponsorLogo;
  const active = getActiveComment(item);
  const deanReturn = role === 'dean' && canReturn;
  const preview = (src, alt) => event => { event.preventDefault(); r.openAttachmentPreview(src, alt); };
  const timeline = Array.isArray(item.workflowHistory) ? [...item.workflowHistory].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)) : [];
  return (
    <>
      {rows.map(([label, value, wide], index) => <Detail key={index} label={label} value={value} wide={wide} />)}
      {permits && (
        <section className="detail-item detail-wide">
          <h3>People and items requested</h3>
          <div className="entry-permit-table-wrap">
            <table className="entry-permit-table">
              <thead><tr><th scope="col">Quantity</th><th scope="col">Number / ID</th><th scope="col">Details</th></tr></thead>
              <tbody>{item.permitItems.map((permit, index) => <tr key={index}>{[['Quantity', permit.quantity], ['Number / ID', permit.number], ['Details', permit.details]].map(([label, value]) => <td key={label} data-label={label}>{value == null ? '' : String(value)}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </section>
      )}
      <Detail label="Status" value={formatStatus(item.status)} wide />
      {showDescription && <Detail label="Description" value={item.description} wide />}
      <section className="detail-item detail-wide">
        <h3>Attachments</h3>
        {item.image && <a href={item.image} onClick={preview(item.image, `${item.clubName || 'Club'} request attachment`)}>Open attachment</a>}
        {sponsorLogo && <><a href={item.sponsorLogo} onClick={preview(item.sponsorLogo, 'Company logo')}>Open company logo</a><img src={item.sponsorLogo} alt="Company logo" className="detail-attachment" /></>}
        {agreement && <a href={item.sponsorAttachment} target="_blank" rel="noopener noreferrer">Open agreement / attachment</a>}
        {!item.image && !sponsorLogo && !agreement && <p>No attachments</p>}
      </section>
      {active && (
        <section className="detail-item detail-wide comment-history">
          <h3>Active comment</h3>
          <p style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px', marginBottom: '8px', whiteSpace: 'pre-wrap' }}>
            <strong>{`${COMMITTEES[active.role] || 'Committee'}: `}</strong><span style={{ flex: '1' }}>{active.text}</span>
            {role === active.role && <button type="button" className="mini-btn" style={{ flex: '0 0 auto', padding: '5px 10px', border: '1px solid #c9222a', borderRadius: '999px', background: '#fff', color: '#a51c22', fontWeight: 700, cursor: 'pointer' }} onClick={() => r.deleteOwnComment(item)}>Delete</button>}
          </p>
        </section>
      )}
      <section className="detail-item detail-wide add-comment" hidden={statusContext && !canRestart && role !== 'dean'}>
        <h3>{deanReturn ? 'Note for the committee receiving this request' : 'Add your comment'}</h3>
        <label htmlFor="dialogComment" style={{ display: 'block', marginTop: '12px', fontWeight: 700 }}>{deanReturn ? 'Required note' : 'Comment'}</label>
        <textarea id="dialogComment" rows={3} maxLength={2000} style={{ width: '100%', marginTop: '6px', padding: '10px 12px', border: '1px solid #ddd', borderRadius: '12px', resize: 'vertical' }}
          placeholder={role === 'dean' ? 'Explain what the review team needs to check. This note goes to that committee; the club only sees a return notification.' : 'Write a comment for the club'}
          onInput={event => { if (canReturn) ['returnToPrBtn', 'returnToEnglishBtn', 'returnToSecurityBtn'].forEach(id => { if (el(id)) el(id).disabled = !event.currentTarget.value.trim(); }); }}></textarea>
        <button id="sendCommentBtn" type="button" className="secondary-btn" style={{ marginTop: '8px' }} hidden={statusContext && role !== 'dean'} onClick={() => r.act(item, 'comment', { fromDialog: true })}>Send Comment</button>
      </section>
      {role === 'dean' && (
        <section className="detail-item detail-wide">
          <h3>Committee approvals</h3>
          <div className="committee-approval-list">
            {(item.type === 'entry_permit' ? ['pr', 'security', 'dean'] : ['pr', 'english', 'dean']).map(committee => {
              const approved = hasCurrentApproval(item, committee);
              return <div key={committee} className="committee-approval-row"><span>{COMMITTEES[committee]}</span><strong className={approved ? 'is-approved' : 'is-pending'}>{approved ? 'Approved' : 'Not approved yet'}</strong></div>;
            })}
          </div>
          <h3 className="committee-timeline-heading">Timeline</h3>
          <div className="committee-workflow-timeline">
            {!timeline.length && <p className="committee-timeline-empty">No workflow history recorded yet.</p>}
            {timeline.map((event, index) => {
              const actor = ({ club: 'Club', ...COMMITTEES })[event.role] || event.role;
              const stamp = event.createdAt ? new Date(event.createdAt) : null;
              const valid = stamp && !Number.isNaN(stamp.getTime());
              const action = plain(event.action || '');
              const label = action ? `${action[0].toUpperCase()}${action.slice(1)}` : '';
              return (
                <article key={index} className="committee-timeline-event">
                  <time className="committee-timeline-date" dateTime={valid ? stamp.toISOString() : undefined}>{valid ? stamp.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }) : 'Date unavailable'}</time>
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

const HISTORY_ROLES = { supervisor: 'Faculty Advisor', club: 'Club', pr: 'PR Committee', english: 'English Committee', security: 'Security Office', dean: 'Religion Committee (Dean)', system: 'Workflow' };
function ReviewHistory({ item, focus, r }) {
  const events = Array.isArray(item.workflowHistory) ? [...item.workflowHistory] : [];
  if (!events.length && item.submittedAt) {
    events.push({ role: 'club', actorRole: 'president', action: 'submitted', fromStatus: 'draft', toStatus: 'pending_pr', createdAt: item.submittedAt });
    for (const comment of item.commentHistory || []) events.push({ role: comment.role, action: item.status === 'changes_requested' && comment.role === item.editRequestedBy ? 'request_edit' : 'comment', comment: comment.text, createdAt: comment.createdAt });
    events.push({ role: 'system', action: `Current status: ${timelineStatus(item.status)}`, createdAt: item.updatedAt || item.submittedAt });
  }
  events.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  if (!events.length) return <p>No review history is recorded for this request yet.</p>;
  const returnable = ['pending_dean', 'published', 'approved'].includes(item.status);
  return events.map((event, index) => {
    const key = ['request_edit', 'returned_to_pr', 'returned_to_english', 'returned_to_security'].includes(event.action) ? 'request_edit'
      : event.action === 'reject' || event.action === 'deleted' ? 'reject' : event.action === 'resubmitted' ? 'resubmitted' : event.action === 'approve' ? 'approve' : 'comment';
    const role = HISTORY_ROLES[event.role] || event.role || 'Workflow';
    const moment = event.createdAt ? new Date(event.createdAt) : null;
    const valid = moment && !Number.isNaN(moment.getTime());
    const approve = event.action === 'approve';
    const badge = event.action === 'request_edit' ? 'Request Edit' : event.action === 'returned_to_pr' ? 'Returned to PR' : event.action === 'returned_to_english' ? 'Returned to English' : event.action === 'returned_to_security' ? 'Returned to Security Office' : event.action === 'reject' ? 'Rejected' : event.action === 'deleted' ? 'Deleted' : event.action === 'resubmitted' ? 'Resubmitted' : 'Comment';
    return (
      <article key={index} className={`review-history-entry ${key}${focus && event.role === focus ? ' focused-review' : ''}`} data-role={event.role || ''}>
        <h3>{`${role} ${displayAction(event.action)}`}{approve ? <span className="review-history-badge">Done</span> : <span className={`review-history-badge ${key}`}>{badge}</span>}</h3>
        <p>{`Status: ${timelineStatus(event.fromStatus)} → ${timelineStatus(event.toStatus)}`}</p>
        {event.comment && <p>{`Comment: ${event.comment}`}</p>}
        <p>{`User: ${event.actorEmail || (event.role === 'club' ? 'Club account (legacy record)' : `${role} (legacy record)`)}`}</p>
        <p>{`Date: ${valid ? moment.toLocaleDateString('en-GB') : 'Not recorded'}`}</p>
        <p>{`Time: ${valid ? window.formatSiteTime(moment) : 'Not recorded'}`}</p>
        {approve && (
          <div className="review-committee-links">
            {(item.type === 'entry_permit' ? [] : [['pr', 'Review PR'], ['english', 'Review English']]).map(([target, label]) => (
              <button key={target} type="button" disabled={!returnable} title={returnable ? `Return the request to ${label.replace('Review ', '')} with a comment` : 'Available after the request reaches Dean review'} onClick={() => r.openHistoryReturn(target)}>{label}</button>
            ))}
          </div>
        )}
      </article>
    );
  });
}
const timelineStatus = status => TIMELINE_STATUS[status] || (status ? plain(status) : '—');
const displayAction = action => ACTIONS[action] || (action ? plain(action) : 'Updated the request');

export function CommitteeReview() {
  const [queue, setQueue] = useState(null); // { items, key } | { text }
  const [status, setStatus] = useState(null); // { items, key } | { text }
  const [sort, setSort] = useState('newest');
  const [sortHost, setSortHost] = useState(null);
  const [details, setDetails] = useState(null); // { item, context, canReturn, canRestart, key }
  const [history, setHistory] = useState(null); // { item, focus } | { text }
  const s = useRef(null);
  if (!s.current) s.current = {
    role: '', clubId: '', active: null, historyItem: null, historyTarget: '', context: 'pending', requests: [], requestsSnapshot: null,
    statusMode: 'all', statusCache: null, statusLoadedAt: 0, lastStatusItems: null, sort: 'newest', unreadRefresh: null, unreadAt: 0, keys: 0
  };
  const st = s.current;
  const statusDialog = () => el('statusOverviewDialog');
  const statusKey = () => `miu:committee-status:${st.clubId}:${st.role}`;
  const requestsKey = () => `miu:committee-requests:${st.clubId}:${st.role}`;
  const showQueue = value => setQueue(value);
  const showStatus = value => setStatus(value);

  function restoreCache() {
    try {
      const requests = JSON.parse(sessionStorage.getItem(requestsKey()) || 'null');
      if (Array.isArray(requests?.items)) st.requestsSnapshot = requests.items;
      const snapshot = JSON.parse(sessionStorage.getItem(statusKey()) || 'null');
      if (Array.isArray(snapshot?.items)) { st.statusCache = snapshot.items; st.statusLoadedAt = Number(snapshot.savedAt) || 0; }
    } catch { /* A missing or invalid snapshot falls back to the database. */ }
  }
  function clearStatusCache() { st.statusCache = null; st.statusLoadedAt = 0; try { sessionStorage.removeItem(statusKey()); } catch { /* optional */ } }
  function storeStatus(items) { st.statusCache = items; st.statusLoadedAt = Date.now(); try { sessionStorage.setItem(statusKey(), JSON.stringify({ savedAt: st.statusLoadedAt, items })); } catch { /* optional */ } }
  function storeRequests(items) { st.requestsSnapshot = items; try { sessionStorage.setItem(requestsKey(), JSON.stringify({ savedAt: Date.now(), items })); } catch { /* optional */ } }
  function clearRequests() { st.requestsSnapshot = null; try { sessionStorage.removeItem(requestsKey()); } catch { /* optional */ } }
  const sync = (section, state, detail) => window.dashboardSync?.report(section, state, detail);

  async function ensureSession() {
    const session = el('sessionMessage');
    const fail = (message, detail) => { session.textContent = message; sync('requests', 'error', detail); sync('allRequests', 'error', detail); return false; };
    try {
      const data = await (await fetch('/api/club-auth/session')).json();
      if (!data.authenticated || !data.club) return fail('Please sign in with a committee account.', 'Sign in required');
      if (!['pr', 'english', 'security', 'dean'].includes(data.club.role)) return fail('This dashboard is for PR, English Department, Security Office, or the Dean.', 'Access denied');
      st.role = data.club.role; st.clubId = String(data.club.id || '');
      restoreCache();
      const directory = el('prMemberDirectoryBtn');
      if (directory) directory.hidden = st.role !== 'pr';
      el('committeeTitle').textContent = { pr: 'PR Department', english: 'English Department', security: 'Security Office', dean: 'Dean' }[st.role];
      el('hintText').textContent = st.role === 'pr' ? 'Pending requests from clubs. Approve, reject, or comment.'
        : st.role === 'english' ? 'Requests approved by PR. Preview, approve, reject, or request changes.'
          : st.role === 'security' ? 'Entry Permits approved by PR. Approve or return them with requested edits.'
            : 'Requests approved by the previous review stage. Final approve or reject.';
      el('requestChangesBtn').hidden = !['pr', 'english', 'security'].includes(st.role);
      return true;
    } catch { return fail('Could not check your session.', 'Could not check session'); }
  }

  async function loadRequests(sharedResponse = null, invalidateStatus = true) {
    if (invalidateStatus) { clearStatusCache(); clearRequests(); }
    sync('requests', 'loading');
    try {
      let responsePromise = sharedResponse;
      if (Array.isArray(st.requestsSnapshot)) {
        const saved = st.requestsSnapshot;
        const live = Promise.resolve(sharedResponse || fetch('/api/committee/requests', { cache: 'no-store' }));
        responsePromise = Promise.resolve(jsonResponse(saved));
        void live.then(async liveResponse => {
          const latest = await liveResponse.clone().json();
          if (liveResponse.ok && Array.isArray(latest) && JSON.stringify(latest) !== JSON.stringify(saved)) { storeRequests(latest); await loadRequests(liveResponse, false); }
        }).catch(() => {});
      }
      const response = await (responsePromise || fetch('/api/committee/requests', { cache: 'no-store' }));
      const items = await response.clone().json();
      if (!response.ok) throw new Error(items.message || 'Could not load requests.');
      if (!Array.isArray(items)) throw new Error('Unexpected pending requests response.');
      st.requests = items;
      storeRequests(items);
      sync('requests', 'success');
      window.dashboardUnread?.update('requests', keysOf(items));
      window.dashboardUnread?.setOverview('requests', items.length);
      showQueue(items.length ? { items, key: ++st.keys } : { text: 'No pending requests for your stage.' });
    } catch (error) {
      sync('requests', 'error', error.message);
      showQueue({ text: error.message });
    }
  }
  function refreshBadges(sharedPending = null) {
    if (!st.unreadRefresh) st.unreadRefresh = syncBadges(sharedPending).finally(() => { st.unreadRefresh = null; });
    return st.unreadRefresh;
  }
  async function syncBadges(sharedPending) {
    sync('requests', 'loading'); sync('allRequests', 'loading');
    try {
      const [pendingResponse, statusResponse] = await Promise.all([
        sharedPending || fetch('/api/committee/requests', { cache: 'no-store', siteStartupNonBlocking: true }),
        fetch('/api/committee/status', { cache: 'no-store', siteStartupNonBlocking: true })
      ]);
      const [pending, statuses] = await Promise.all([pendingResponse.clone().json(), statusResponse.json()]);
      if (!pendingResponse.ok) throw new Error(pending.message || 'Could not sync pending requests.');
      if (!statusResponse.ok) throw new Error(statuses.message || 'Could not sync request status.');
      if (!Array.isArray(pending)) throw new Error('Unexpected pending requests response.');
      if (!Array.isArray(statuses)) throw new Error('Unexpected request status response.');
      const requestsChanged = JSON.stringify(st.requestsSnapshot) !== JSON.stringify(pending);
      storeRequests(pending);
      if (requestsChanged) await loadRequests(Promise.resolve(jsonResponse(pending)), false);
      const statusesChanged = JSON.stringify(st.statusCache) !== JSON.stringify(statuses);
      storeStatus(statuses);
      if (statusesChanged && statusDialog()?.open) await loadStatusOverview(statuses);
      document.querySelectorAll('[data-entry-permit-count]').forEach(node => {
        node.textContent = String(statuses.filter(item => item.type === 'entry_permit' && (st.role !== 'pr' || isPending(item))).length);
      });
      sync('requests', 'success');
      window.dashboardUnread?.update('requests', keysOf(pending));
      window.dashboardUnread?.setOverview('requests', pending.length);
      sync('allRequests', 'success');
      if (['pr', 'security'].includes(st.role)) window.dashboardUnread?.update('entryPermits', keysOf(statuses.filter(item => item.type === 'entry_permit' && isPending(item))));
      const relevant = ['pr', 'security'].includes(st.role) ? statuses.filter(isActive)
        : st.role === 'english' ? statuses.filter(item => !['draft', 'changes_requested', 'pending_english'].includes(item.status)) : statuses;
      window.dashboardUnread?.update('allRequests', keysOf(relevant));
      st.unreadAt = Date.now();
    } catch (error) { sync('requests', 'error', error.message); sync('allRequests', 'error', error.message); }
  }

  async function openOverview(mode, title, loadingText) {
    st.statusMode = mode;
    el('statusOverviewTitle').textContent = title;
    window.dashboardPanels?.show('statusOverviewDialog');
    if (Array.isArray(st.statusCache)) { await loadStatusOverview(st.statusCache); void refreshStatusInBackground(); }
    else { showStatus({ text: loadingText }); await loadStatusOverview(); }
  }
  async function fetchStatusItems(force = false) {
    if (!force && Array.isArray(st.statusCache) && Date.now() - st.statusLoadedAt < FRESH_MS) return st.statusCache;
    const response = await fetch('/api/committee/status', { cache: 'no-store' });
    const items = await response.json();
    if (!response.ok) throw new Error(items.message || 'Could not load request statuses.');
    if (!Array.isArray(items)) throw new Error('Unexpected request status response.');
    storeStatus(items);
    return st.statusCache;
  }
  async function refreshStatusInBackground() {
    if (Array.isArray(st.statusCache) && Date.now() - st.statusLoadedAt < FRESH_MS) return;
    try {
      const previous = JSON.stringify(st.statusCache);
      const items = await fetchStatusItems(true);
      if (previous !== JSON.stringify(items) && statusDialog()?.open) await loadStatusOverview(items);
    } catch { /* Keep showing the last saved status list when refresh is unavailable. */ }
  }
  async function loadStatusOverview(snapshot = null) {
    const list = el('statusOverviewList');
    if (!list) return;
    try {
      // "Sort by" pill above the list, the same control as the All Events list.
      if (!sortHost && !document.getElementById('statusOverviewSort') && !st.sortLabel) {
        st.sortLabel = document.createElement('label');
        st.sortLabel.className = 'miu-events-sort status-overview-sort';
        list.before(st.sortLabel);
        setSortHost(st.sortLabel);
      }
      const loaded = [...(snapshot || await fetchStatusItems())];
      st.lastStatusItems = loaded;
      const time = item => Date.parse(item.updatedAt || item.createdAt || item.date || '') || 0;
      const waiting = item => (String(item.status || '').startsWith('pending_') ? 0 : 1);
      let items = [...loaded].sort((a, b) => (st.sort === 'oldest' ? time(a) - time(b) : st.sort === 'status' ? waiting(a) - waiting(b) || time(b) - time(a) : time(b) - time(a)));
      const mode = st.statusMode, role = st.role;
      if (mode === 'restartable') items = items.filter(item => !['draft', 'changes_requested', 'pending_english', 'pending_security'].includes(item.status) && (role !== 'security' || item.type === 'entry_permit'));
      if (mode === 'entry_permits') items = items.filter(item => item.type === 'entry_permit' && (!['pr', 'security'].includes(role) || isPending(item)));
      if (mode === 'all') window.dashboardUnread?.update('allRequests', keysOf(['pr', 'security'].includes(role) ? items.filter(isActive) : items));
      if (mode === 'entry_permits' || (role === 'security' && mode === 'all')) window.dashboardUnread?.update('entryPermits', keysOf(items.filter(item => item.type === 'entry_permit' && isPending(item))));
      showStatus(items.length ? { items, key: ++st.keys }
        : { text: mode === 'restartable' ? 'No requests are available to restart right now.' : mode === 'entry_permits' && ['pr', 'security'].includes(role) ? 'No new or pending entry permits right now.' : 'No requests yet.' });
    } catch (error) { showStatus({ text: error.message }); }
  }

  function openAttachmentPreview(src, alt) {
    const dialog = el('attachmentPreviewDialog'), picture = el('attachmentPreviewImage');
    if (!dialog || !picture || !src) return;
    dialog.querySelector('[data-video-attachment]')?.remove();
    picture.hidden = window.FeedMedia.isVideo(src);
    if (window.FeedMedia.isVideo(src)) {
      const container = document.createElement('div');
      container.dataset.videoAttachment = 'true';
      container.innerHTML = window.FeedMedia.render(src, alt, 'feed-attachment-media');
      picture.after(container);
    } else { picture.src = src; picture.alt = alt || 'Request attachment'; }
    dialog.showModal();
  }

  // The request dialog: its frame buttons are set here as before; React draws the details grid.
  function openDetails(item, context = 'pending') {
    if (!item) return;
    if (item.workflow) { window.location.assign(`/pages/workflow.html?kind=content&id=${Number(item.id)}`); return; }
    const role = st.role, image = imageOf(item), statusContext = context === 'status';
    st.active = item; st.context = context;
    const canRestart = statusContext && canRestartFor(item, role);
    const canReturn = role === 'dean' && item.type !== 'entry_permit' && ['pending_dean', 'published'].includes(item.status);
    const approve = el('dialogApproveBtn');
    approve.hidden = statusContext;
    if (item.type === 'entry_permit' && role === 'security') approve.textContent = 'Approve & Send back to PR';
    else if (item.type === 'entry_permit' && role === 'pr') {
      const security = [...(item.workflowHistory || [])].reverse().find(event => event.role === 'security' && ['approve', 'request_edit', 'reject', 'restarted_review'].includes(event.action));
      approve.textContent = security?.action === 'approve' ? 'Final approve · Send to Dean view' : 'Approve & Send to Security';
    } else approve.textContent = 'Accept';
    el('dialogRejectBtn').hidden = statusContext;
    const changes = el('requestChangesBtn');
    changes.hidden = statusContext || !['pr', 'english', 'security'].includes(role);
    changes.textContent = 'Request Edit'; changes.dataset.dialogAction = 'request_edit';
    el('reopenRequestBtn').hidden = !canRestart;
    el('reopenRequestBtn').textContent = `Restart ${RESTART_NAME[role] || ''}Review`;
    const remove = el('deleteRequestBtn');
    if (remove) { remove.hidden = role !== 'dean' || item.type === 'entry_permit' || item.status === 'deleted'; remove.textContent = `Delete ${typeLabel(item.type)}`; }
    const toPr = el('returnToPrBtn'), toEnglish = el('returnToEnglishBtn'), toSecurity = el('returnToSecurityBtn');
    if (toPr) { toPr.hidden = !canReturn; toPr.disabled = canReturn; }
    if (toEnglish) { toEnglish.hidden = !canReturn || item.type === 'entry_permit'; toEnglish.disabled = canReturn; }
    if (toSecurity) { toSecurity.hidden = role !== 'dean' || !canReturn || item.type !== 'entry_permit'; toSecurity.disabled = canReturn; }
    el('detailTitle').textContent = item.title || 'Untitled request';
    el('requestDialog').querySelector('.request-details-hero')?.classList.toggle('no-image', !image);
    const wrap = el('requestDetailImageWrap'), picture = el('requestDetailImage');
    if (wrap && picture) {
      wrap.hidden = !image;
      picture.alt = `${item.clubName || 'Club'} ${item.image || item.sponsorLogo ? 'request image' : 'logo'}`;
      if (image) picture.src = window.FeedMedia.poster(image);
    }
    flushSync(() => setDetails({ item, context, canReturn, canRestart, key: ++st.keys }));
    el('requestDialog').showModal();
  }
  async function deleteOwnComment(item) {
    if (!await confirmAction('Delete your comment from this request?')) return;
    try {
      const response = await fetch(`/api/committee/requests/${item.id}/comment`, { method: 'DELETE' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not delete comment.');
      el('requestDialog').close();
      if (st.context === 'status') { await loadStatusOverview(); await loadStatusDetails(item.id); return; }
      await loadRequests();
      const refreshed = st.requests.find(request => Number(request.id) === Number(item.id));
      if (refreshed) openDetails(refreshed);
    } catch (error) { alert(error.message); }
  }
  async function loadStatusDetails(id) {
    try {
      const response = await fetch(`/api/committee/status/${id}`, { cache: 'no-store' });
      const item = await response.json();
      if (!response.ok) throw new Error(item.message || 'Could not load request details.');
      openDetails(item, 'status');
    } catch (error) { alert(error.message); }
  }
  async function act(item, action, { fromDialog = false, source = 'queue', comment: typed = '', setBusy } = {}) {
    const comment = fromDialog ? (el('dialogComment')?.value || '') : typed;
    if (item.workflow && action === 'request_edit') { openDetails(item); return; }
    if (action === 'request_edit' && !comment.trim()) { alert('Add a comment explaining the edits required.'); return; }
    if (item.workflow && !new Set(item.workflowActions || []).has(action)) { alert('This action is not enabled for your current review stage.'); return; }
    if (item.workflow && action === 'reject' && !comment.trim()) { alert('Add a comment explaining why you are rejecting this request.'); return; }
    const dialogButtons = fromDialog ? [...el('requestDialog').querySelectorAll('[data-dialog-action], #sendCommentBtn')] : [];
    const busy = value => { setBusy?.(value); dialogButtons.forEach(button => { button.disabled = value; }); };
    busy(true);
    try {
      const response = await fetch(item.workflow ? `/api/workflow/requests/content/${encodeURIComponent(item.id)}/decision` : `/api/committee/requests/${item.id}/action`,
        post(item.workflow ? { action, comment, revision: item.workflowRevision } : { action, comment }));
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Action failed.');
      if (fromDialog && action === 'comment') {
        el('requestDialog').close();
        if (source === 'status') { await loadStatusDetails(item.id); return; }
        await loadRequests();
        const refreshed = st.requests.find(request => Number(request.id) === Number(item.id));
        if (refreshed) openDetails(refreshed);
      } else if (fromDialog) {
        el('requestDialog').close(); st.active = null;
        await loadRequests();
      } else {
        await loadRequests();
        if (source === 'status') await loadStatusOverview();
      }
      await refreshBadges();
    } catch (error) { alert(error.message); }
    finally { busy(false); }
  }
  async function restartReview(item = st.active, typed = '', fromDialog = true, button = el('reopenRequestBtn')) {
    if (!item) return;
    const comment = fromDialog ? el('dialogComment')?.value.trim() : typed.trim();
    if (!comment) { alert('Add a comment before restarting review.'); return; }
    button.disabled = true;
    try {
      const response = await fetch(`/api/committee/requests/${item.id}/reopen`, post({ comment }));
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not restart review.');
      if (fromDialog) { el('requestDialog').close(); st.active = null; }
      await loadRequests();
      await loadStatusOverview();
    } catch (error) { alert(error.message); }
    finally { button.disabled = false; }
  }
  // Delete from the status list. (The old code reloaded the list with the text 'all', which drew junk rows.)
  async function deleteFromStatus(item) {
    if (!await confirmAction(`Are you sure you want to delete this ${itemLabel(item)}? It will be removed from the published content.`)) return;
    fetch(`/api/committee/requests/${item.id}/action`, post({ action: 'delete', comment: '' })).then(async response => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Action failed');
      await loadRequests();
      if (['all', 'restartable'].includes(st.statusMode)) await loadStatusOverview();
    }).catch(error => alert(error.message));
  }
  async function deleteForGood(item) {
    try {
      if (!await deleteRequest({ kind: 'content', id: item.id, title: item.title, type: item.type, revision: item.workflowRevision })) return;
      await loadRequests();
      if (statusDialog()?.open) await loadStatusOverview();
      await refreshBadges();
    } catch (error) { alert(error.message); }
  }
  async function returnToCommittee(target, button) {
    if (!st.active) return;
    const comment = el('dialogComment')?.value.trim() || '';
    if (!comment) { alert('Add a comment explaining why the request is being returned.'); return; }
    button.disabled = true;
    try {
      const response = await fetch(`/api/committee/requests/${st.active.id}/return-to-committee`, post({ target, comment }));
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not return the request.');
      el('requestDialog').close(); st.active = null;
      await loadRequests();
      if (statusDialog()?.open) await loadStatusOverview();
    } catch (error) { alert(error.message); }
    finally { button.disabled = false; }
  }
  async function deleteDeanContent() {
    if (!st.active) return;
    const item = st.active, label = itemLabel(item);
    if (!await confirmAction(item.type === 'entry_permit' ? `Delete this ${label}? Its review history will be kept.` : `Delete this ${label}? It will be removed from the published content, and its review history will be kept.`)) return;
    const button = el('deleteRequestBtn');
    button.disabled = true;
    try {
      const response = await fetch(`/api/committee/requests/${item.id}`, { method: 'DELETE' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not delete this content.');
      el('requestDialog').close(); st.active = null;
      await loadRequests();
      if (statusDialog()?.open) await loadStatusOverview();
    } catch (error) { alert(error.message); }
    finally { button.disabled = false; }
  }

  // Review history (Dean): "Review All Edits" and sending an approved request back to a committee.
  async function loadReviewHistory(id) {
    const dialog = el('reviewHistoryDialog');
    if (!dialog || !el('reviewHistoryList')) return;
    setHistory({ text: 'Loading review history…' });
    el('reviewHistoryTitle').textContent = 'Review All Edits';
    dialog.showModal();
    try {
      const response = await fetch(`/api/committee/status/${id}`, { cache: 'no-store' });
      const item = await response.json();
      if (!response.ok) throw new Error(item.message || 'Could not load review history.');
      st.historyItem = item;
      el('historyReturnPanel').hidden = true;
      el('reviewHistoryTitle').textContent = `Review All Edits · ${item.title || 'Untitled request'}`;
      setHistory({ item, focus: '' });
    } catch (error) { setHistory({ text: error.message }); }
  }
  function openHistoryReturn(target) {
    st.historyTarget = target;
    flushSync(() => setHistory(current => (current?.item ? { ...current, focus: target } : current)));
    el('reviewHistoryList').querySelector(`.review-history-entry[data-role="${target}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const name = target === 'pr' ? 'PR' : target === 'security' ? 'Security Office' : 'English';
    const available = ['pending_dean', 'published', 'approved'].includes(st.historyItem?.status);
    el('historyReturnTitle').textContent = `Return request to ${name}`;
    el('historyReturnHelp').textContent = available ? `Write the required note for ${name}. The committee will see it; the club will only be notified that the request was returned.` : 'The request can be returned after it reaches Dean review.';
    el('historyReturnComment').value = '';
    el('submitHistoryReturnBtn').textContent = `Send back to ${name}`;
    el('submitHistoryReturnBtn').disabled = true;
    const panel = el('historyReturnPanel');
    panel.hidden = false;
    panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  async function submitHistoryReturn() {
    const item = st.historyItem, comment = el('historyReturnComment')?.value.trim() || '';
    if (!item || !st.historyTarget) return;
    if (!comment) { alert('Write why the request is being returned to the department.'); return; }
    const button = el('submitHistoryReturnBtn');
    button.disabled = true;
    try {
      const response = await fetch(`/api/committee/requests/${item.id}/return-to-committee`, post({ target: st.historyTarget, comment }));
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not return the request.');
      el('reviewHistoryDialog').close();
      st.historyItem = null; st.historyTarget = '';
      await loadRequests();
      if (statusDialog()?.open) await loadStatusOverview();
    } catch (error) { alert(error.message); }
    finally { button.disabled = false; }
  }

  const r = { role: () => st.role, act, openDetails, restartReview, loadStatusDetails, loadReviewHistory, deleteFromStatus, deleteForGood, deleteOwnComment, openAttachmentPreview, openHistoryReturn };

  useEffect(() => {
    const listeners = [];
    const on = (target, type, handler) => { if (!target) return; target.addEventListener(type, handler); listeners.push(() => target.removeEventListener(type, handler)); };
    const dialog = el('requestDialog'), preview = el('attachmentPreviewDialog');
    on(el('detailsCancelBtn'), 'click', () => dialog.close());
    on(preview, 'click', event => { if (event.target === preview) preview.close(); });
    on(preview, 'close', () => preview.querySelectorAll('video').forEach(video => { video.pause(); video.removeAttribute('src'); video.load(); }));
    dialog.querySelectorAll('[data-dialog-action]').forEach(button => on(button, 'click', () => { if (st.active) act(st.active, button.dataset.dialogAction, { fromDialog: true }); }));
    on(el('reopenRequestBtn'), 'click', () => restartReview(st.active));
    on(el('returnToPrBtn'), 'click', event => returnToCommittee('pr', event.currentTarget));
    on(el('returnToEnglishBtn'), 'click', event => returnToCommittee('english', event.currentTarget));
    on(el('returnToSecurityBtn'), 'click', event => returnToCommittee('security', event.currentTarget));
    on(el('deleteRequestBtn'), 'click', deleteDeanContent);
    on(el('openStatusOverviewBtn'), 'click', () => {
      if (st.role === 'security') window.dashboardUnread?.activate('entryPermits');
      return openOverview('all', 'All Requests', 'Loading request statuses…');
    });
    on(el('openRestartOverviewBtn'), 'click', () => openOverview('restartable', 'Restart Review', 'Loading requests…'));
    document.querySelectorAll('[data-entry-permit-overview]').forEach(button => on(button, 'click', () => {
      const nav = document.querySelector('.committee-sidebar [data-entry-permit-overview]');
      if (nav && nav !== button) { nav.click(); return undefined; } // the overview card opens the sidebar's own entry
      window.dashboardUnread?.activate('entryPermits');
      return openOverview('entry_permits', 'Entry Permits', 'Loading Entry Permits…');
    }));
    on(el('overviewRestartsBtn'), 'click', () => el('openRestartOverviewBtn')?.click());
    on(el('closeStatusOverviewBtn'), 'click', () => window.dashboardPanels?.showOverview());
    on(el('closeReviewHistoryXBtn'), 'click', () => el('reviewHistoryDialog')?.close());
    on(el('cancelHistoryReturnBtn'), 'click', () => { el('historyReturnPanel').hidden = true; st.historyTarget = ''; });
    on(el('submitHistoryReturnBtn'), 'click', submitHistoryReturn);
    on(el('historyReturnComment'), 'input', event => {
      el('submitHistoryReturnBtn').disabled = !['pending_dean', 'published', 'approved'].includes(st.historyItem?.status) || !event.currentTarget.value.trim();
    });
    on(document, 'visibilitychange', () => { if (document.visibilityState === 'visible' && st.role && Date.now() - st.unreadAt >= FRESH_MS) refreshBadges(); });
    on(window, 'dashboard:refresh', () => { if (st.role) refreshBadges(); });
    let timer = 0, stopped = false;
    whenReady(async () => {
      if (stopped || !await ensureSession()) return;
      const pending = fetch('/api/committee/requests', { cache: 'no-store' });
      await Promise.all([loadRequests(pending, false), refreshBadges(pending)]);
      if (!stopped) timer = window.setInterval(() => { if (document.visibilityState === 'visible') refreshBadges(); }, 30000);
    });
    return () => { stopped = true; window.clearInterval(timer); listeners.forEach(off => off()); };
  }, []);

  const changeSort = event => { st.sort = event.target.value; setSort(st.sort); void loadStatusOverview(st.lastStatusItems); };
  const target = id => el(id);
  return (
    <>
      {queue && target('requestsList') && createPortal(queue.items ? queue.items.map(item => <QueueCard key={`${queue.key}:${item.id}`} item={item} r={r} />) : queue.text, target('requestsList'))}
      {sortHost && createPortal(<><span>Sort by:</span><select id="statusOverviewSort" aria-label="Sort requests" value={sort} onChange={changeSort}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="status">Status</option></select></>, sortHost)}
      {status && target('statusOverviewList') && createPortal(status.items ? status.items.map(item => <StatusCard key={`${status.key}:${item.id}`} item={item} r={r} />) : status.text, target('statusOverviewList'))}
      {details && target('requestDetails') && createPortal(<RequestDetails key={details.key} open={details} r={r} />, target('requestDetails'))}
      {history && target('reviewHistoryList') && createPortal(history.item ? <ReviewHistory item={history.item} focus={history.focus} r={r} /> : history.text, target('reviewHistoryList'))}
    </>
  );
}

// The frames this file fills, rendered on the server by the dashboards that share them.
export function RequestDialog({ label = 'REQUEST DETAILS', imageAlt = 'Club request image', approve = 'Accept', restart = 'Restart Review', children }) {
  return (
    <dialog id="requestDialog" className="request-dialog" aria-labelledby="detailTitle">
      <div className="request-dialog-inner">
        <div className="request-dialog-close-rail">
          <button type="button" id="detailsCancelBtn" className="request-dialog-close" aria-label="Close request details">
            ×
          </button>
        </div>
        {' '}
        <div className="request-details-hero">
          <div id="requestDetailImageWrap" className="request-detail-image-wrap" hidden>
            <img id="requestDetailImage" className="request-detail-image" alt={imageAlt} />
          </div>
          {' '}
          <div className="request-dialog-head request-details-head">
            <div>
              <div className="committee-label">{label}</div>
              <h2 id="detailTitle"></h2>
            </div>
          </div>
        </div>
        {' '}
        <div id="requestDetails" className="detail-grid"></div>
        {' '}
        <div className="dialog-actions">
          <button id="dialogApproveBtn" className="approve" data-dialog-action="approve">{approve}</button>
          <button id="dialogRejectBtn" className="reject" data-dialog-action="reject">Reject</button>
          <button id="requestChangesBtn" className="changes" data-dialog-action="request_edit" hidden>
            Request Edit
          </button>
          <button id="reopenRequestBtn" className="reopen-review" type="button" hidden>{restart}</button>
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

export function StatusOverviewDialog({ label = 'TRACKING', title = 'All Requests Status' }) {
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
        {' '}
        <div id="statusOverviewList" className="status-overview-list" aria-live="polite"></div>
      </div>
    </dialog>
  );
}
