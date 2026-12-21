// Request workflows: the approval board, a request's detail and review form, notifications,
// direct messages, blocked requests and the admin workflow editor.
// Used by /pages/workflow.html (client/views/pages/workflow.jsx) and, through window.MiuWorkflow
// (client/entries/workflow.jsx), by the admin dashboard and the custom-role dashboard.
import { CollaboratorStatuses } from './collaboration.jsx';
import { Fragment, useEffect, useRef, useState } from 'react';
import { toWebp } from '../lib/webp.js';

export async function request(url, options = {}) {
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', ...options, headers: { 'Content-Type': 'application/json', ...options.headers } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'The operation could not be confirmed. Refresh and try again.');
  // Responses name the custom roles they mention (a disabled one reads "Name (disabled)"), so no screen shows a raw key.
  if (data?.roleLabels && typeof data.roleLabels === 'object') Object.assign(roleLabels, data.roleLabels);
  return data;
}

const roleLabels = { admin: 'Admin', software_development: 'Developer', president: 'President', vice_president: 'Vice President', head: 'Committee Head', supervisor: 'Faculty Advisor', pr: 'PR', english: 'English', security: 'Security', sso: 'SSO', dean: 'Dean', miu_events: 'MIU Events' };
const roleName = role => roleLabels[role] || (String(role).startsWith('custom_') ? 'Custom role' : role);
const actionLabels = { approve: 'Approve', reject: 'Reject', request_changes: 'Request corrections', comment: 'Add comments', forward: 'Escalate', assign: 'Assign reviewers', history: 'View history', view_all: 'View all in scope' };
// Readable labels so people never see internal codes like "changes_requested" or "pr".
const stateLabels = { new: 'New', review: 'Awaiting review', changes_requested: 'Needs corrections', resubmitted: 'Resubmitted', approved: 'Approved', rejected: 'Rejected', published: 'Published' };
const plainWords = value => (window.MiuUI?.plainWords || (text => String(text || '').replaceAll('_', ' ')))(value);
const stateLabel = state => stateLabels[state] || plainWords(state);
const typeLabels = { event: 'Event', feed: 'Feed post', sponsor: 'Sponsor', booth: 'Booth', entry_permit: 'Entry permit', year_plan: 'Year plan', speaker: 'Club speaker', speaker_miu: 'MIU speaker', speaker_public: 'External speaker' };
const historyLabels = { remove_media: 'Photo or video removed', submitted: 'Submitted', approve: 'Approved', approved: 'Approved', reject: 'Rejected', request_changes: 'Corrections requested', resubmit: 'Corrections resubmitted', resubmitted: 'Corrections resubmitted', comment: 'Comment added', forward: 'Escalated', assign: 'Reviewers assigned', automatic_forward: 'Moved on automatically' };
const when = value => { const date = new Date(value); return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); };
const blockedReason = blocked => blocked.reason === 'no_reviewers' ? 'No eligible reviewers are available. An administrator can review on behalf of this role, or assign staff.' : blocked.assignedEmails?.length ? 'The assigned reviewers cannot complete this stage. An administrator can review on behalf of the role, or reassign reviewers.' : 'Not enough eligible reviewers for this request. An administrator can review on behalf of the required role, or repair staff assignments.';

const StateBadge = ({ state, extra = '' }) => <span className={`workflow-badge workflow-state-${state}`}>{stateLabel(state) + extra}</span>;
const Feedback = ({ value }) => <p data-workflow-feedback="" role="status" aria-live="polite" className={value.error ? 'workflow-error' : undefined}>{value.text}</p>;
const useFeedback = () => {
  const [value, set] = useState({ text: '', error: false });
  return [value, (text, error = false) => set({ text, error })];
};
const Options = ({ items }) => items.map(item => <option key={item.id ?? item} value={item.id ?? item}>{item.name ?? item}</option>);
function Checks({ items, selected, onChange, name }) {
  return (
    <div className="workflow-checks">
      {items.map(item => {
        const value = item.id ?? item;
        return (
          <label key={value}><input type="checkbox" name={name} value={value} checked={selected.includes(value)}
            onChange={event => onChange(event.target.checked ? [...selected, value] : selected.filter(entry => entry !== value))} />{item.label ?? item}</label>
        );
      })}
    </div>
  );
}

export function BlockedRequests({ onReady }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useFeedback();
  const busyRef = useRef(false);
  async function load(target = page, markSeen = false) {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true);
    setFeedback('Checking reviewer availability…');
    try {
      let result = await request('/api/admin/workflows/blocked?page=' + target);
      if (!result.items.length && target > 1) { target = Math.max(1, Math.ceil(result.total / 50)); result = await request('/api/admin/workflows/blocked?page=' + target); }
      setPage(target); setData(result);
      setFeedback(`${result.total} blocked requests · Page ${target}`);
      document.dispatchEvent(new CustomEvent('miu:blocked-inbox-loaded', { detail: { keys: result.keys || result.items.map(item => item.key), total: result.total, markSeen } }));
    } catch (error) { setFeedback(error.message, true); }
    finally { busyRef.current = false; setBusy(false); }
  }
  useEffect(() => { load(1).finally(() => onReady?.()); }, []);
  return (
    <section className="workflow-panel">
      <div className="workflow-section-heading"><h2>Blocked approval requests</h2><button type="button" className="secondary-btn" data-workflow-action="refresh-blocked" disabled={busy} onClick={() => void load(page, true)}>Refresh</button></div>
      <p className="workflow-note">Review on behalf of missing roles or update staff.</p>
      <div className="workflow-actions"><a className="secondary-btn" href="/admin/staff">Manage staff</a><a className="secondary-btn" href="/admin/custom-roles">Manage roles</a></div>
      <Feedback value={feedback} />
      <div data-blocked-results="">
        {data && (data.items.length ? data.items.map(item => (
          <article key={item.kind + item.id} className="workflow-row">
            <div>
              <strong>{item.title}</strong>
              <p>{`${item.clubName || 'MIU'} · ${item.type} · ${item.stage}`}</p>
              <span className="workflow-badge">Waiting for reviewers</span>
              <p>{blockedReason(item.blocked)}</p>
              {item.blocked.missingRoles?.length > 0 && <p className="workflow-note">{'Roles: ' + item.blocked.missingRoles.map(roleName).join(', ')}</p>}
              {item.blocked.assignedEmails?.length > 0 && <p className="workflow-note">{'Assigned: ' + item.blocked.assignedEmails.join(', ')}</p>}
            </div>
            <a className="primary-btn" href={`/pages/workflow.html?kind=${encodeURIComponent(item.kind)}&id=${encodeURIComponent(item.id)}`}>Open request</a>
          </article>
        )) : <p>No requests are waiting for reviewers.</p>)}
      </div>
      <div className="workflow-actions">
        <button type="button" className="secondary-btn" data-workflow-action="blocked-previous" disabled={busy || !data || page <= 1} onClick={() => void load(page - 1, true)}>Previous page</button>
        <button type="button" className="secondary-btn" data-workflow-action="blocked-next" disabled={busy || !data || page * 50 >= data.total} onClick={() => void load(page + 1, true)}>Next page</button>
      </div>
    </section>
  );
}

function MessageComposer({ onSent }) {
  const [recipients, setRecipients] = useState([]);
  const [channel, setChannel] = useState('email');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useFeedback();
  const requestId = useRef(crypto.randomUUID());
  useEffect(() => {
    request('/api/admin/workflows/message-recipients').then(data => setRecipients(data.recipients))
      .catch(() => { /* Email entry remains available when suggestions cannot load. */ });
  }, []);
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const payload = { ...Object.fromEntries(new FormData(form)), requestId: requestId.current };
    if (payload.channel !== 'email' && recipients.length && !recipients.some(item => item.email === payload.email.trim().toLowerCase() && item.canNotify)) {
      setFeedback('Choose Email for this address. In-app notifications require a registered staff account with notification access.', true); return;
    }
    setBusy(true); setFeedback('Submitting message…');
    try {
      const result = await request('/api/admin/workflows/messages', { method: 'POST', body: JSON.stringify(payload) });
      if (typeof result?.id !== 'string' || !result.id || result.channel !== payload.channel) {
        throw new Error('Could not confirm the message was saved for delivery.');
      }
      form.reset(); setChannel('email'); requestId.current = crypto.randomUUID();
      setFeedback(result.channel === 'notification' ? 'In-app notification saved for the recipient.' : result.emailStatus === 'unconfigured' ? `Message saved. Email delivery is waiting for email configuration.${result.channel === 'both' ? ' The in-app notification is available now.' : ''}` : `Email queued for delivery.${result.channel === 'both' ? ' The in-app notification is available now.' : ''}`);
      try { await onSent(); } catch { /* Preserve the successful send result if refreshing the delivery list fails. */ }
    } catch (error) { setFeedback(error.message, true); }
    finally { setBusy(false); }
  }
  return (
    <section className="workflow-panel workflow-message-composer">
      <div className="workflow-section-heading"><h2>Send a message</h2><span className="workflow-badge">Direct message</span></div>
      <p className="workflow-note">Email any address or notify registered staff.</p>
      <form data-workflow-message="" onSubmit={submit}>
        <div className="workflow-grid">
          <label>Recipient email<input name="email" type="email" required maxLength="254" list="workflow-message-recipients" placeholder="name@example.com" autoComplete="off" />
            <datalist id="workflow-message-recipients">{recipients.map(item => <option key={item.email} value={item.email}>{item.roles.map(roleName).join(', ')}</option>)}</datalist></label>
          <label>Send via<select name="channel" value={channel} onChange={event => setChannel(event.target.value)}><option value="email">Email</option><option value="notification">In-app notification</option><option value="both">Email and in-app notification</option></select></label>
        </div>
        <p className="workflow-note" data-message-channel-hint="">{channel === 'email' ? 'Emails can be sent to any valid address.' : 'In-app notifications require a registered staff account with notification access.'}</p>
        <label>Subject<input name="title" required maxLength="160" placeholder="Message subject" /></label>
        <label>Message<textarea name="message" required maxLength="5000" rows="5" placeholder="Write your message" /></label>
        <div className="workflow-actions"><button className="primary-btn" type="submit" disabled={busy}>Send message</button></div>
        <Feedback value={feedback} />
      </form>
    </section>
  );
}

// reload: a function the parent may call to refresh this list (the message composer does).
export function Notifications({ admin = false, reloadRef, onReady, wrap = true }) {
  const [items, setItems] = useState(null);
  const [failures, setFailures] = useState({});
  const [busy, setBusy] = useState('');
  const load = async () => setItems(await request(admin ? '/api/admin/workflows/notifications' : '/api/workflow/notifications'));
  if (reloadRef) reloadRef.current = load;
  useEffect(() => { load().catch(() => {}).finally(() => onReady?.()); }, []);
  async function act(action, id) {
    setBusy(action + id);
    try { await request(`/api/workflow/notifications/${id}/${action}`, { method: 'POST', body: '{}' }); await load(); setBusy(''); }
    catch (error) { setFailures(current => ({ ...current, [action + id]: error.message })); setBusy(''); }
  }
  const actionButton = (label, action, id) => <button type="button" className="secondary-btn" data-workflow-action={`${action}-${id}`} disabled={busy === action + id} onClick={() => act(action, id)}>{failures[action + id] || label}</button>;
  const unreadCount = Array.isArray(items) ? items.filter(item => !item.readAt).length : 0;
  const totalCount = Array.isArray(items) ? items.length : 0;
  const content = (
    <details className="workflow-notifications-collapse">
      <summary>
        <span className="workflow-collapse-title">
          <h2>Notifications and delivery</h2>
          {items && <span className="workflow-collapse-count">{unreadCount ? `${unreadCount} unread` : `${totalCount}`}</span>}
        </span>
      </summary>
      <div className="workflow-notifications-body">
        {items && (items.length ? items.map(item => (
          <article key={item._id} className="workflow-row">
            <div>
              <strong>{item.title}</strong>
              <p className="workflow-message-body">{item.message}</p>
              <small>{`${admin ? item.recipientEmail + ' · ' : ''}${item.delivery?.channel === 'notification' ? 'In-app notification' : 'Email: ' + item.emailStatus}${item.delivery?.channel === 'both' ? ' · In-app notification available' : ''} · ${new Date(item.createdAt).toLocaleString()}`}</small>
            </div>
            <div className="workflow-actions">
              {item.kind !== 'message' && <a className="primary-btn" href={item.link}>Open request</a>}
              {!item.readAt && !admin && actionButton('Mark read', 'read', item._id)}
              {item.delivery?.channel !== 'notification' && ['failed', 'unconfigured'].includes(item.emailStatus) && actionButton('Retry email', 'retry', item._id)}
            </div>
          </article>
        )) : <p className="workflow-empty">No notifications yet.</p>)}
      </div>
    </details>
  );
  return wrap ? <section className="workflow-panel" data-workflow-notifications="">{content}</section> : content;
}

const STATE_FILTERS = [{ id: '', name: 'All statuses' }, { id: 'new', name: 'New requests' }, { id: 'review', name: 'Awaiting review' }, { id: 'changes_requested', name: 'Awaiting corrections' }, { id: 'resubmitted', name: 'Resubmitted' }, { id: 'approved', name: 'Approved' }, { id: 'rejected', name: 'Rejected' }];
const TYPE_FILTERS = [{ id: '', name: 'All types' }, { id: 'event', name: 'Events' }, { id: 'feed', name: 'Feed posts' }, { id: 'sponsor', name: 'Sponsors' }, { id: 'booth', name: 'Booths' }, { id: 'entry_permit', name: 'Entry permits' }, { id: 'speaker', name: 'Club speakers' }, { id: 'speaker_miu', name: 'MIU speakers' }, { id: 'speaker_public', name: 'External speakers' }];
// Club owners follow their own requests here; they do not filter by reviewer.
const CLUB_ROLES = ['president', 'vice_president', 'head'];
const QUICK_TABS = [['review', 'Waiting for review'], ['changes_requested', 'Needs corrections'], ['approved', 'Approved'], ['rejected', 'Rejected'], ['', 'All']];

// context: { admin, types, modules, embedNotifications } as the dashboards pass it.
export function Board({ context = {}, onReady }) {
  const [filters, setFilters] = useState({ state: '', type: '', clubId: '', stage: '', reviewer: '' });
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [choices, setChoices] = useState({ clubs: [], stages: [] });
  const [feedback, setFeedback] = useFeedback();
  const reloadNotifications = useRef(null);
  const showNotifications = context.embedNotifications !== false && (!context.modules || context.modules.includes('notifications'));
  const types = TYPE_FILTERS.filter(option => !option.id || !Array.isArray(context.types) || context.types.includes(option.id));

  async function load(nextFilters = filters, nextPage = page) {
    setFeedback('Loading requests…');
    try {
      const params = new URLSearchParams(nextFilters); params.set('page', nextPage);
      const result = await request('/api/workflow/requests?' + params);
      setChoices(current => ({ clubs: Array.isArray(result.filters?.clubs) ? result.filters.clubs : current.clubs, stages: Array.isArray(result.filters?.stages) ? result.filters.stages : current.stages }));
      setData(result);
      setFeedback(`${result.total} request${result.total === 1 ? '' : 's'}${result.total > 50 ? ` · Page ${nextPage}` : ''}`);
    } catch (error) { setFeedback(error.message, true); }
  }
  useEffect(() => { load().finally(() => onReady?.()); }, []);
  // Filters apply as soon as they change; quick tabs set the most common status views.
  // The reviewer filter applies when the field is left or Enter is pressed, as a change event does.
  const applied = useRef('');
  function change(patch) {
    const next = { ...filters, ...patch };
    applied.current = next.reviewer;
    setFilters(next); setPage(1); void load(next, 1);
  }
  const turn = nextPage => { setPage(nextPage); void load(filters, nextPage); };

  return (
    <>
      <section className="workflow-panel">
        <h2>Approval requests</h2>
        <div className="workflow-tabs" role="group" aria-label="Quick status filters">
          {QUICK_TABS.map(([value, label]) => (
            <button key={label} type="button" className={'workflow-tab' + (filters.state === value ? ' is-active' : '')} data-state={value} aria-pressed={String(filters.state === value)} onClick={() => change({ state: value })}>{label}</button>
          ))}
        </div>
        <form className="workflow-toolbar" onSubmit={event => { event.preventDefault(); change({}); }}>
          <label>Status<select name="state" value={filters.state} onChange={event => change({ state: event.target.value })}><Options items={STATE_FILTERS} /></select></label>
          <label>Type<select name="type" value={filters.type} onChange={event => change({ type: event.target.value })}><Options items={types} /></select></label>
          <label>Club<select name="clubId" value={filters.clubId} onChange={event => change({ clubId: event.target.value })}><Options items={[{ id: '', name: 'All clubs' }, ...choices.clubs]} /></select></label>
          <label>Review stage<select name="stage" value={filters.stage} onChange={event => change({ stage: event.target.value })}><Options items={[{ id: '', name: 'All stages' }, ...choices.stages]} /></select></label>
          {!CLUB_ROLES.includes(context.role) && <label>Assigned reviewer<input name="reviewer" type="email" value={filters.reviewer}
            onChange={event => setFilters(current => ({ ...current, reviewer: event.target.value }))}
            onBlur={event => { if (event.target.value !== applied.current) change({ reviewer: event.target.value }); }} /></label>}
          <button className="secondary-btn" hidden>Apply filters</button>
        </form>
        <Feedback value={feedback} />
        <div data-workflow-results="">
          {data && (data.items.length ? data.items.map(item => {
            const waiting = item.roles.length ? `Waiting for: ${item.roles.map(roleName).join(', ')}` : '';
            return (
              <article key={item.kind + item.id} className={`workflow-row workflow-row-${item.state}`}>
                <div className="workflow-row-main">
                  <div className="workflow-row-head"><strong>{item.title}</strong><StateBadge state={item.state} extra={item.resubmitted ? ' · Resubmitted' : ''} /></div>
                  <p>{`${item.clubName} · ${typeLabels[item.type] || item.type} · Stage: ${item.stage}`}</p>
                  {(waiting || item.assignedEmails.length > 0) && <p className="workflow-note">{waiting + (item.assignedEmails.length ? ' · ' + item.assignedEmails.join(', ') : '')}</p>}
                </div>
                <a className="primary-btn" href={`/pages/workflow.html?kind=${item.kind}&id=${encodeURIComponent(item.id)}`}>Open</a>
              </article>
            );
          }) : <p className="workflow-empty">No requests match these filters.</p>)}
        </div>
        <div className="workflow-actions" hidden={!data || data.total <= 50}>
          <button type="button" className="secondary-btn" data-workflow-action="previous" disabled={page <= 1} onClick={() => turn(page - 1)}>Previous page</button>
          <button type="button" className="secondary-btn" data-workflow-action="next" disabled={!data || page * 50 >= data.total} onClick={() => turn(page + 1)}>Next page</button>
        </div>
      </section>
      {context.admin && <MessageComposer onSent={() => showNotifications ? reloadNotifications.current?.() : Promise.resolve()} />}
      {showNotifications && <Notifications admin={Boolean(context.admin)} reloadRef={reloadNotifications} />}
    </>
  );
}

// ---- Admin: workflow configuration ----
const DEFAULT_PERMISSIONS = ['approve', 'reject', 'request_changes', 'comment', 'history', 'view_all'];

function StageEditor({ stage, index, config, data, type, saved, open, onToggle, onChange, onAction, count }) {
  // A role the stage already uses stays listed even when it can no longer be chosen (disabled or limited), so it can be removed.
  const roleIds = [...new Set([...data.roles, ...stage.roles])];
  const roles = roleIds.filter(id => stage.roles.includes(id) || !data.roleTypes?.[id] || data.roleTypes[id].includes(type)).map(id => ({ id, label: roleName(id) }));
  const permissions = data.actions.map(id => ({ id, label: actionLabels[id] || id }));
  const fields = data.fields[type];
  const nextName = config.stages.find(item => item.id === stage.next)?.name || 'Final approval';
  const reviewers = stage.roles.map(roleName).join(', ');
  const button = (text, action, disabled) => <button type="button" className="secondary-btn" data-workflow-action={`${action}-${index}`} disabled={disabled} onClick={() => onAction(action, index)}>{text}</button>;
  function setRoles(next) {
    const added = next.find(role => !stage.roles.includes(role));
    const patch = { roles: next };
    // A role newly added to this stage starts with that role's default permissions.
    if (added && data.rolePermissions?.[added] && !saved?.roles.includes(added)) {
      patch.permissions = { ...stage.permissions, [added]: permissions.filter(item => data.rolePermissions[added].includes(item.id)).map(item => item.id) };
    }
    onChange(patch);
  }
  return (
    <details className="workflow-stage" data-stage={stage.id} open={open} onToggle={event => onToggle(stage.id, event.currentTarget.open)}>
      <summary className="workflow-stage-summary"><span className="workflow-step">{index + 1}</span><span className="workflow-stage-copy"><strong data-stage-title="">{stage.name || 'Untitled stage'}</strong><small data-stage-route="">{`${reviewers} → ${nextName}`}</small></span><span className="workflow-badge" data-stage-state="">{stage.enabled ? 'Active' : 'Disabled'}</span></summary>
      <div className="workflow-stage-body">
        <div className="workflow-stage-tools">
          <label className="workflow-toggle"><input name="enabled" type="checkbox" checked={stage.enabled} onChange={event => onChange({ enabled: event.target.checked })} /> Stage enabled</label>
          <div className="workflow-stage-order">{button('Move up', 'up', index === 0)}{button('Move down', 'down', index === count - 1)}{button('Remove', 'remove', count === 1)}</div>
        </div>
        <div className="workflow-grid">
          <label>Stage name<input name="name" required maxLength="100" value={stage.name} onChange={event => onChange({ name: event.target.value })} /></label>
          <label>After approval<select name="next" value={stage.next} onChange={event => onChange({ next: event.target.value })}><option value="">Final approval</option><Options items={config.stages.filter(item => item.id !== stage.id)} /></select></label>
          <label>After corrections<select name="resubmit" value={stage.resubmit} onChange={event => onChange({ resubmit: event.target.value })}><Options items={config.stages} /></select></label>
          <label>Approvals needed<select name="approvalRule" value={stage.approvalRule} onChange={event => onChange({ approvalRule: event.target.value })}><Options items={[{ id: 'any', name: 'One reviewer' }, { id: 'all_roles', name: 'One reviewer from each role' }]} /></select></label>
        </div>
        <details className="workflow-settings" data-reviewer-settings=""><summary>Reviewers <span data-reviewer-summary="">{reviewers || 'Choose reviewers'}</span></summary><p className="workflow-note">Choose existing roles below. <a href="/admin/custom-roles">{'Create roles & assign staff'}</a>.</p><Checks items={roles} selected={stage.roles} name="roles" onChange={setRoles} /></details>
        <details className="workflow-settings" data-correction-settings=""><summary>Fields allowed for corrections <span data-correction-count="">{stage.editableFields.length + ' selected'}</span></summary><p className="workflow-note">Only selected fields can be sent back for edits.</p><Checks items={fields} selected={stage.editableFields} name="editableFields" onChange={editableFields => onChange({ editableFields })} /></details>
        <details className="workflow-settings" data-advanced-settings=""><summary>Advanced settings</summary>
          <div className="workflow-advanced-options">
            <label className="workflow-toggle"><input name="commentOnApprove" type="checkbox" checked={Boolean(stage.commentOnApprove)} onChange={event => onChange({ commentOnApprove: event.target.checked })} /> Require an approval comment</label>
            <label className="workflow-toggle"><input name="automatic" type="checkbox" checked={Boolean(stage.automatic)} onChange={event => onChange({ automatic: event.target.checked })} /> Forward automatically</label>
            <label className="workflow-toggle"><input name="requireAllRevisions" type="checkbox" checked={stage.requireAllRevisions !== false} onChange={event => onChange({ requireAllRevisions: event.target.checked })} /> Require every requested correction</label>
          </div>
          <h4>Role permissions</h4><p className="workflow-note">Configure the selected reviewers.</p>
          <div data-role-permissions="">
            {roleIds.map(role => (
              <details key={role} className="workflow-role-permissions" data-permission-role={role} hidden={!stage.roles.includes(role)}>
                <summary>{roleName(role)}</summary>
                <Checks items={permissions.filter(item => !data.rolePermissions?.[role] || data.rolePermissions[role].includes(item.id))} selected={stage.permissions[role] || []} name={'permissions-' + role}
                  onChange={next => onChange({ permissions: { ...stage.permissions, [role]: next } })} />
              </details>
            ))}
          </div>
          <fieldset className="workflow-fieldset"><legend>Visible fields</legend><Checks items={fields} selected={stage.reviewFields || fields.map(field => field.id)} name="reviewFields" onChange={reviewFields => onChange({ reviewFields })} /></fieldset>
          <fieldset className="workflow-fieldset"><legend>Escalation destinations</legend>{config.stages.length > 1
            ? <Checks items={config.stages.filter(item => item.id !== stage.id).map(item => ({ id: item.id, label: item.name }))} selected={stage.escalationTargets || []} name="escalationTargets" onChange={escalationTargets => onChange({ escalationTargets })} />
            : <p className="workflow-note">Add another stage to allow escalation.</p>}</fieldset>
          <small className="workflow-note">{'Stage reference: ' + stage.id}</small>
        </details>
      </div>
    </details>
  );
}

export function AdminWorkflows({ onReady }) {
  const [data, setData] = useState(null);
  const [row, setRow] = useState(null);
  const [open, setOpen] = useState(() => new Set());
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useFeedback();
  const [error, setError] = useState('');
  useEffect(() => {
    request('/api/admin/workflows').then(result => {
      setData(result);
      choose(result.definitions[0]);
    }).catch(failure => { setError(failure.message); onReady?.(); });
  }, []);
  function choose(definition) {
    setRow(structuredClone(definition));
    setOpen(new Set([definition.config.stages[0]?.id]));
  }
  if (error) return <>{error}</>;
  if (!data || !row) return null;
  const { config } = row;
  const saved = data.definitions.find(item => item.type === row.type);
  const updateConfig = patch => setRow(current => ({ ...current, config: { ...current.config, ...patch } }));
  const updateStage = (index, patch) => setRow(current => ({ ...current, config: { ...current.config, stages: current.config.stages.map((stage, i) => i === index ? { ...stage, ...patch } : stage) } }));

  function stageAction(action, index) {
    const stages = structuredClone(config.stages);
    let start = config.start;
    if (action === 'add') {
      const id = 'stage_' + Date.now().toString(36); const last = stages[stages.length - 1]; if (last && !last.next) last.next = id;
      stages.push({ id, name: 'New review stage', roles: ['pr'], enabled: true, next: '', resubmit: id, approvalRule: 'any', permissions: { pr: [...DEFAULT_PERMISSIONS] }, editableFields: data.fields[row.type].map(field => field.id), escalationTargets: [] });
      setOpen(current => new Set(current).add(id));
    } else if (action === 'remove') {
      const removed = stages.splice(index, 1)[0];
      stages.forEach(stage => { if (stage.resubmit === removed.id) stage.resubmit = stage.id; stage.escalationTargets = stage.escalationTargets.filter(id => id !== removed.id); });
    } else if (action === 'up' && index > 0) [stages[index - 1], stages[index]] = [stages[index], stages[index - 1]];
    else if (action === 'down' && index < stages.length - 1) [stages[index + 1], stages[index]] = [stages[index], stages[index + 1]];
    if (['up', 'down', 'remove'].includes(action)) { stages.forEach((stage, i) => { stage.next = stages[i + 1]?.id || ''; }); start = stages[0]?.id || ''; }
    updateConfig({ stages, start });
  }

  async function save(event) {
    event.preventDefault();
    setSaving(true); setFeedback('Saving…');
    try {
      const next = await request('/api/admin/workflows/' + row.type, { method: 'PUT', body: JSON.stringify({ version: row.version, config: row.config }) });
      if (next?.type !== row.type || next.version !== row.version + 1 || !Array.isArray(next.config?.stages)) {
        throw new Error('Could not confirm the workflow configuration was saved.');
      }
      setData(current => ({ ...current, definitions: current.definitions.map(item => item.type === next.type ? next : item) }));
      setRow(structuredClone(next));
      setFeedback('Workflow saved. Existing requests retain their current workflow version.');
    } catch (failure) { setFeedback(failure.message, true); }
    finally { setSaving(false); }
  }

  return (
    <>
      <section className="workflow-panel">
        <h2>Workflow configuration</h2>
        <p className="workflow-note">Saved changes apply to new requests.</p>
        <label>Request type<select data-workflow-type="" value={row.type} onChange={event => choose(data.definitions.find(item => item.type === event.target.value))}>
          <Options items={data.definitions.map(item => ({ id: item.type, name: item.config.name }))} /></select></label>
        <div data-workflow-editor="">
          <form onSubmit={save}>
            <div className="workflow-grid">
              <label>Workflow name<input name="workflowName" required maxLength="120" value={config.name} onChange={event => updateConfig({ name: event.target.value })} /></label>
              <label>First stage<select name="start" value={config.start} onChange={event => updateConfig({ start: event.target.value })}><Options items={config.stages} /></select></label>
            </div>
            <label className="workflow-toggle"><input name="workflowEnabled" type="checkbox" checked={Boolean(config.enabled)} onChange={event => updateConfig({ enabled: event.target.checked })} /> Accept new requests</label>
            <div className="workflow-section-heading"><h3>Review stages</h3></div>
            <div data-workflow-stages="">
              {config.stages.map((stage, index) => (
                <StageEditor key={stage.id} stage={stage} index={index} count={config.stages.length} config={config} data={data} type={row.type}
                  saved={saved?.config.stages.find(item => item.id === stage.id)} open={open.has(stage.id)}
                  onToggle={(id, isOpen) => setOpen(current => { const next = new Set(current); if (isOpen) next.add(id); else next.delete(id); return next; })}
                  onChange={patch => updateStage(index, patch)} onAction={stageAction} />
              ))}
            </div>
            <div className="workflow-save-row"><button type="button" className="secondary-btn" data-workflow-action="add" onClick={() => stageAction('add')}>Add stage</button><button type="submit" className="primary-btn" disabled={saving}>Save workflow</button></div>
            <Feedback value={feedback} />
          </form>
        </div>
      </section>
      <div data-workflow-board=""><Board context={{ admin: true }} onReady={onReady} /></div>
    </>
  );
}

// ---- One request: details, corrections and the review decision ----
function readableValue(field, value) {
  if (field.kind === 'boolean') return value ? 'Yes' : 'No';
  if (field.kind === 'audience') return value === 'members' ? 'Club members only' : value === 'all_students' ? 'All students' : 'Not set';
  if (value === undefined || value === null || value === '') return 'Not provided';
  if (field.kind === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(value)) { const [y, m, d] = value.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); }
  if (field.kind === 'time' && /^\d{2}:\d{2}/.test(value)) { const [h, min] = value.split(':').map(Number); return new Date(2000, 0, 1, h, min).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); }
  return String(value);
}
const isVideoUrl = url => /\/video\/(upload|authenticated|private)\//i.test(String(url));
const safeMedia = url => typeof url === 'string' && /^(https:\/\/|\/(api\/public-club-media|assets)\/)/.test(url);
const fileData = async file => { const upload = await toWebp(file); return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(new Error('Could not read the attachment.')); reader.readAsDataURL(upload); }); };

// Feed post media: photos open full size, videos play inline. Reviewers who may approve can remove
// an item (two presses); a club fixing a correction can drop items and add new ones.
function MediaTile({ url, review, onReviewRemove, onDrop }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!confirming) return undefined; const timer = setTimeout(() => setConfirming(false), 4000); return () => clearTimeout(timer); }, [confirming]);
  if (!safeMedia(url)) return null;
  return (
    <figure className="workflow-media-tile" data-media-url={url}>
      {isVideoUrl(url) ? <video className="workflow-image" src={url} controls preload="metadata" playsInline></video>
        : <a className="workflow-image-link" href={url} target="_blank" rel="noopener" aria-label="Open photo full size"><img className="workflow-image" src={url} alt="" /></a>}
      {review && <button type="button" className="secondary-btn is-danger" data-review-remove={url} disabled={busy}
        onClick={async () => { if (!confirming) { setConfirming(true); return; } setBusy(true); if (!await onReviewRemove(url)) setBusy(false); }}>{confirming ? 'Press again to remove' : 'Remove'}</button>}
      {onDrop && <button type="button" className="secondary-btn" data-media-drop="" onClick={() => onDrop(url)}>Remove</button>}
    </figure>
  );
}

function PermitRow({ row = {}, editable, onRemove }) {
  return (
    <div className="workflow-permit-row">
      <input type="number" min="1" data-permit-quantity="" aria-label="Quantity" defaultValue={row.quantity || 1} required={editable} readOnly={!editable} />
      <input data-permit-number="" aria-label="Number or ID" maxLength="80" defaultValue={row.number || ''} required={editable} readOnly={!editable} />
      <input data-permit-details="" aria-label="Item details" maxLength="1000" defaultValue={row.details || ''} required={editable} readOnly={!editable} />
      {editable && <button type="button" className="secondary-btn" data-permit-remove="" onClick={onRemove}>Remove</button>}
    </div>
  );
}

let permitKey = 1;
function FieldControl({ field, value, editable, reviewRemove, media, setMedia, permits, setPermits, onDownload }) {
  if (field.kind === 'media') {
    const items = editable ? media : Array.isArray(value) ? value : [];
    return (
      <>
        <div className="workflow-media" data-field={field.id}>
          {items.map(url => <MediaTile key={url} url={url} review={reviewRemove && !editable} onReviewRemove={reviewRemove}
            onDrop={editable ? drop => setMedia(current => current.filter(item => item !== drop)) : null} />)}
        </div>
        {editable && <input type="file" data-media-add="" multiple accept="image/png,image/jpeg,image/webp,video/mp4,video/webm" aria-label="Add photos or videos" />}
        <p className="workflow-note">{items.length ? `${items.length} more ${items.length === 1 ? 'item' : 'items'} after the cover.` : 'No other photos or videos.'}</p>
      </>
    );
  }
  if (field.kind === 'image' && field.id === 'image' && isVideoUrl(value) || field.kind === 'image' && reviewRemove && !editable && safeMedia(value)) {
    return (
      <>
        <div className="workflow-media"><MediaTile url={value} review={Boolean(reviewRemove) && !editable} onReviewRemove={reviewRemove} /></div>
        {editable && <input type="file" data-field={field.id} accept="image/png,image/jpeg,image/webp" />}
      </>
    );
  }
  if (!editable && ['text', 'textarea', 'date', 'time', 'boolean', 'audience'].includes(field.kind)) {
    return <p className={'workflow-value' + (field.kind === 'textarea' ? ' is-long' : '')} data-field={field.id}>{readableValue(field, value)}</p>;
  }
  const attributes = { 'data-field': field.id, ...(editable ? { required: Boolean(field.required) } : { readOnly: true, 'aria-readonly': 'true' }), ...(field.maxLength ? { maxLength: field.maxLength } : {}) };
  if (field.kind === 'boolean') return <input type="checkbox" data-field={field.id} defaultChecked={Boolean(value)} disabled={!editable} />;
  if (field.kind === 'audience') return <select data-field={field.id} defaultValue={value} disabled={!editable}><Options items={[{ id: 'members', name: 'Club members' }, { id: 'all_students', name: 'All students' }]} /></select>;
  if (['image', 'file', 'speaker_files'].includes(field.kind)) {
    const preview = field.kind === 'image' && typeof value === 'string' && /^(data:image\/(png|jpeg|jpg|webp|gif|avif);base64,|https:\/\/|\/(api\/public-club-media|assets)\/)/.test(value);
    return (
      <>
        {preview && <a className="workflow-image-link" href={value} target="_blank" rel="noopener" aria-label={`Open ${field.label} full size`}><img className="workflow-image" src={value} alt={field.label} /></a>}
        {field.kind === 'speaker_files' && Array.isArray(value) && value.map((item, index) => <button key={index} type="button" className="secondary-btn" data-workflow-download={index} onClick={event => onDownload(index, event.currentTarget)}>{item.name || 'Download attachment'}</button>)}
        {field.kind === 'file' && typeof value === 'string' && /^data:application\//.test(value) && <a className="secondary-btn" href={value} download="supporting-document">Download supporting document</a>}
        {editable && <input type="file" data-field={field.id} multiple={field.kind === 'speaker_files'} accept={field.kind === 'image' ? 'image/png,image/jpeg,image/webp' : '.pdf,.doc,.docx,.ppt,.pptx'} />}
        <p className="workflow-note">{Array.isArray(value) ? value.map(item => item.name).join(', ') : value ? 'An attachment is saved with this request.' : 'No attachment.'}</p>
      </>
    );
  }
  if (field.kind === 'permit') {
    const rows = editable ? permits : (Array.isArray(value) ? value : []).map(row => ({ key: permitKey++, row }));
    return (
      <div className="workflow-permit" data-field={field.id}>
        {rows.map(item => <PermitRow key={item.key} row={item.row} editable={editable} onRemove={() => setPermits(current => current.filter(entry => entry !== item))} />)}
        {editable && <button className="secondary-btn" type="button" data-permit-add="" onClick={() => setPermits(current => [...current, { key: permitKey++, row: {} }])}>Add item</button>}
      </div>
    );
  }
  if (field.kind === 'textarea') return <textarea {...attributes} defaultValue={value ?? ''} />;
  return <input {...attributes} type={['date', 'time'].includes(field.kind) ? field.kind : 'text'} defaultValue={value ?? ''} />;
}

// Approval chain at a glance: done, current and upcoming stages.
function StageTracker({ flow }) {
  const stages = (flow.definition?.stages || []).filter(item => item.enabled !== false);
  if (stages.length < 2) return null;
  const currentIndex = stages.findIndex(item => item.id === flow.stageId);
  const finished = ['approved', 'published'].includes(flow.state);
  return (
    <ol className="workflow-stages" aria-label="Approval progress">
      {stages.map((item, index) => {
        const state = finished || (currentIndex > -1 && index < currentIndex) ? 'is-done' : index === currentIndex ? (flow.state === 'changes_requested' ? 'is-waiting' : 'is-current') : '';
        const hint = state === 'is-done' ? 'done' : state === 'is-current' ? 'reviewing now' : state === 'is-waiting' ? 'waiting for corrections' : 'next';
        return <li key={item.id} className={state}><span className="workflow-stage-dot" aria-hidden="true"></span><span>{item.name}</span><span className="visually-hidden">{` (${hint})`}</span></li>;
      })}
    </ol>
  );
}

// Earlier values shown as a readable list with the same labels as the request.
function HistoryValues({ values, fields = [] }) {
  return (
    <dl className="workflow-history-values">
      {Object.entries(values || {}).map(([key, value]) => {
        const field = fields.find(item => item.id === key) || { id: key, label: plainWords(key), kind: typeof value === 'boolean' ? 'boolean' : 'text' };
        let shown;
        if (typeof value === 'string' && (value.startsWith('data:') || /^https?:\/\//.test(value) && ['image', 'file'].includes(field.kind))) shown = 'Attachment saved';
        else if (Array.isArray(value)) shown = value.length ? value.map(item => typeof item === 'object' && item ? [item.quantity, item.number, item.details, item.name].filter(Boolean).join(' · ') : String(item)).join('; ') : 'None';
        else if (value && typeof value === 'object') shown = Object.values(value).filter(item => ['string', 'number'].includes(typeof item)).join(' · ') || '—';
        else shown = readableValue(field, value);
        return <Fragment key={key}><dt>{field.label}</dt><dd>{shown}</dd></Fragment>;
      })}
    </dl>
  );
}

async function saveRequestAction(url, data, payload) {
  const result = await request(url, { method: 'POST', body: JSON.stringify(payload) });
  if (result?.id !== data.id || result.workflow?.revision !== data.workflow.revision + 1) {
    throw new Error('Could not confirm the action was saved. Refresh before retrying.');
  }
}

function Decision({ data, flow, stage, base, reload }) {
  const [comment, setComment] = useState('');
  const [revisionFields, setRevisionFields] = useState([]);
  const [fieldComments, setFieldComments] = useState({});
  const [reviewers, setReviewers] = useState(flow.assignedEmails || []);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useFeedback();
  const editable = data.fields.filter(field => stage.editableFields.includes(field.id));
  const targets = flow.definition.stages.filter(item => stage.escalationTargets.includes(item.id));
  const [target, setTarget] = useState(targets[0]?.id ?? '');
  const adminRoles = data.adminReviewRoles || [];
  const [reviewRole, setReviewRole] = useState(() => adminRoles.find(role => !flow.approvals?.some(approval => approval.role === role.id))?.id || adminRoles[0]?.id);
  const roleActions = adminRoles.length ? adminRoles.find(role => role.id === reviewRole)?.actions || [] : null;
  const firstFieldRef = useRef(null);

  async function decide(action) {
    if (action === 'request_changes' && !revisionFields.length) {
      setFeedback('Select at least one field to correct before requesting changes.', true);
      firstFieldRef.current?.querySelector('input[name="revisionFields"]')?.focus();
      return;
    }
    setBusy(true);
    try {
      const payload = { revision: flow.revision, action, reviewRole: adminRoles.length ? reviewRole : undefined, comment,
        fields: revisionFields, fieldComments: Object.fromEntries(editable.map(field => [field.id, fieldComments[field.id] || ''])),
        emails: data.actions.includes('assign') ? reviewers : [], target: data.actions.includes('forward') ? target : undefined };
      await saveRequestAction(`${base}/decision`, data, payload);
      await reload();
    } catch (error) { setFeedback(error.message, true); setBusy(false); }
  }

  return (
    <section className="workflow-panel" data-workflow-decision="">
      <h2>Review decision</h2>
      {adminRoles.length > 0 && <>
        <label>Review on behalf of role<select name="reviewRole" value={reviewRole} onChange={event => setReviewRole(event.target.value)}>
          <Options items={adminRoles.map(role => ({ id: role.id, name: roleName(role.id) }))} /></select></label>
        <p className="workflow-note">Your decision is recorded as Administrator, on behalf of the selected role.</p>
      </>}
      <label>Comment and instructions<textarea name="comment" maxLength="2000" value={comment} onChange={event => setComment(event.target.value)} /></label>
      {data.actions.includes('request_changes') && <>
        <h3>Select fields to correct</h3>
        <div ref={firstFieldRef}><Checks items={editable} selected={revisionFields} name="revisionFields" onChange={setRevisionFields} /></div>
        <div>
          {editable.map(field => (
            // Show an instructions box only for the fields the reviewer ticked.
            <label key={field.id} hidden={!revisionFields.includes(field.id)}>{field.label + ' instructions'}
              <input data-field-comment={field.id} maxLength="2000" value={fieldComments[field.id] || ''} onChange={event => setFieldComments(current => ({ ...current, [field.id]: event.target.value }))} /></label>
          ))}
        </div>
      </>}
      {data.actions.includes('forward') && <label>Forward to<select name="target" value={target} onChange={event => setTarget(event.target.value)}><Options items={targets} /></select></label>}
      {data.actions.includes('assign') && <><h3>Assign reviewers</h3><Checks items={data.eligibleReviewers} selected={reviewers} name="reviewerEmails" onChange={setReviewers} /></>}
      <div className="workflow-actions">
        {[['approve', 'Approve'], ['request_changes', 'Request changes'], ['reject', 'Reject'], ['comment', 'Add comment'], ['forward', 'Forward'], ['assign', 'Assign reviewers']]
          .filter(([action]) => data.actions.includes(action))
          .map(([action, label]) => <button key={action} type="button" className={action === 'approve' ? 'primary-btn' : 'secondary-btn'} data-workflow-action={action}
            hidden={roleActions ? !roleActions.includes(action) : false} disabled={busy} onClick={() => decide(action)}>{label}</button>)}
      </div>
      <Feedback value={feedback} />
    </section>
  );
}

function RequestView({ data, kind, id, reload }) {
  const flow = data.workflow;
  const stage = flow.definition.stages.find(item => item.id === flow.stageId);
  const editable = data.canResubmit ? flow.revisionFields : [];
  const base = `/api/workflow/requests/${kind}/${encodeURIComponent(id)}`;
  const [feedback, setFeedback] = useFeedback();
  const [busy, setBusy] = useState(false);
  const mediaField = data.fields.find(field => field.kind === 'media' && editable.includes(field.id));
  const [media, setMedia] = useState(() => mediaField && Array.isArray(data.values[mediaField.id]) ? data.values[mediaField.id] : []);
  const [permits, setPermits] = useState(() => {
    const field = data.fields.find(item => item.kind === 'permit' && editable.includes(item.id));
    return (field && Array.isArray(data.values[field.id]) ? data.values[field.id] : []).map(row => ({ key: permitKey++, row }));
  });
  const formRef = useRef(null);
  const reviewRemove = data.actions.includes('remove_media') ? async url => {
    try {
      await saveRequestAction(`${base}/decision`, data, { revision: flow.revision, action: 'remove_media', mediaUrl: url,
        reviewRole: document.querySelector('[data-workflow-decision] [name=reviewRole]')?.value, comment: '' });
      await reload();
      return true;
    } catch (error) { setFeedback(error.message, true); return false; }
  } : null;

  async function download(index, button) {
    button.disabled = true;
    try { const result = await request(`/api/workflow/requests/${kind}/${id}/attachments/${index}`); window.location.assign(result.url); }
    catch (error) { setFeedback(error.message, true); }
    finally { button.disabled = false; }
  }

  async function resubmit(event) {
    event.preventDefault();
    const form = formRef.current;
    setBusy(true); setFeedback('Saving corrections…');
    try {
      const changes = {};
      for (const field of data.fields.filter(item => editable.includes(item.id))) {
        const control = form.querySelector(`[data-field="${field.id}"]`); let value;
        if (field.kind === 'media') {
          value = [...media];
          for (const file of form.querySelector('[data-media-add]')?.files || []) {
            const video = ['video/mp4', 'video/webm'].includes(file.type);
            const uploaded = video ? await window.uploadFeedVideo(file) : await window.uploadImageToCloudinary(file, 'feed');
            value.push(video ? { url: uploaded.url, publicId: uploaded.publicId } : uploaded.url);
          }
        } else if (['image', 'file', 'speaker_files'].includes(field.kind)) {
          if (!control?.files?.length) continue;
          if (field.kind === 'speaker_files') {
            value = [];
            for (const file of control.files) { const upload = await request(`/api/workflow/requests/${kind}/${id}/upload`, { method: 'POST', body: JSON.stringify({ fileData: await fileData(file) }) }); value.push({ uploadId: upload.uploadId, name: file.name }); }
          } else if (field.kind === 'image' && window.uploadImageToCloudinary) value = (await window.uploadImageToCloudinary(control.files[0], 'feed')).url;
          else value = await fileData(control.files[0]);
        } else value = field.kind === 'boolean' ? control.checked : field.kind === 'permit'
          ? [...control.querySelectorAll('.workflow-permit-row')].map(row => ({ quantity: Number(row.querySelector('[data-permit-quantity]').value), number: row.querySelector('[data-permit-number]').value, details: row.querySelector('[data-permit-details]').value }))
          : control.value;
        if (JSON.stringify(value) !== JSON.stringify(data.values[field.id])) changes[field.id] = value;
      }
      await saveRequestAction(`${base}/resubmit`, data, { revision: flow.revision, changes });
      await reload();
    } catch (error) { setFeedback(error.message, true); setBusy(false); }
  }

  // Tell the club plainly whether anything can be changed.
  const lock = data.canResubmit ? ['is-open', 'The approval team asked for corrections. Only the highlighted fields can be changed; then press Resubmit corrections.']
    : ['approved', 'published'].includes(flow.state) ? ['is-done', 'Approved — this request can no longer be changed.']
      : flow.state === 'rejected' ? ['', 'Rejected — this request is closed and cannot be changed.']
        : ['', 'Locked while under review. You can edit it only if the approval team requests corrections.'];
  const reviewing = data.actions.some(action => ['approve', 'reject', 'request_changes', 'comment', 'forward', 'assign'].includes(action));

  return (
    <>
      <section className="workflow-panel">
        <h2>{data.title}</h2>
        <p className="workflow-detail-meta">{data.clubName + ' · '}<StateBadge state={flow.state} />{' · ' + (stage ? 'Now with: ' + stage.name : 'Completed')}</p>
        <StageTracker flow={flow} />
        {data.status === 'scheduled' && !data.publishAt && <p className="workflow-note workflow-publish-time">Approved · goes live after the report of the club’s previous event is approved.</p>}
        {data.publishAt && <p className="workflow-note workflow-publish-time">{`${data.status === 'scheduled' ? 'Approved & Scheduled · goes live' : data.status === 'published' ? 'Requested publication time' : 'Requested publication'}: ${new Date(data.publishAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`}</p>}
        <CollaboratorStatuses collaborators={data.collaborators} />
        <p className="workflow-note">{`Workflow version ${flow.definitionVersion} · Request revision ${flow.revision}`}</p>
        <p className={'workflow-lock' + (lock[0] ? ' ' + lock[0] : '')} role="status">{lock[1]}</p>
        {flow.blocked && <p className="workflow-instruction" role="status">{blockedReason(flow.blocked)}</p>}
        <form data-workflow-revision="" ref={formRef} onSubmit={resubmit}>
          <div className="workflow-grid">
            {data.fields.map(field => {
              const canEdit = editable.includes(field.id);
              return (
                <label key={field.id} className={canEdit ? 'workflow-editable' : ''}>
                  {field.label} <span className="workflow-locked">{canEdit ? 'Correction requested' : 'Read-only'}</span>
                  {flow.fieldComments?.[field.id] && <span className="workflow-instruction">{flow.fieldComments[field.id]}</span>}
                  <FieldControl field={field} value={data.values[field.id]} editable={canEdit} reviewRemove={reviewRemove}
                    media={media} setMedia={setMedia} permits={permits} setPermits={setPermits} onDownload={download} />
                </label>
              );
            })}
          </div>
          {data.canResubmit && <button className="primary-btn" type="submit" disabled={busy}>Resubmit corrections</button>}
          <Feedback value={feedback} />
        </form>
      </section>
      {reviewing && <Decision data={data} flow={flow} stage={stage} base={base} reload={reload} />}
      <section className="workflow-panel">
        <h2>Approval and revision history</h2>
        <ol className="workflow-history">
          {flow.history.map((event, index) => (
            <li key={index} className={`workflow-history-${event.action}`}>
              <strong>{historyLabels[event.action] || plainWords(event.action)}</strong>{' · ' + (event.actorEmail || roleName(event.actorRole || 'admin'))}
              {event.comment && <p>{event.comment}</p>}
              <small>{(flow.definition.stages.find(item => item.id === event.stageId)?.name || event.stageId || '') + (event.stageId ? ' · ' : '') + when(event.at)}</small>
              {event.fields && <p>{'Fields: ' + event.fields.join(', ')}</p>}
              {(event.before || event.values) && <details><summary>{event.before ? 'Values before the change' : 'Submitted details'}</summary><HistoryValues values={event.before || event.values} fields={data.fields} /></details>}
              {event.after && <details><summary>Values after the change</summary><HistoryValues values={event.after} fields={data.fields} /></details>}
              {event.onBehalfOfRole && <p className="workflow-note">{'Administrator on behalf of ' + roleName(event.onBehalfOfRole)}</p>}
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

export function Detail({ kind, id, onReady, onError }) {
  const [state, setState] = useState({ data: null, version: 0, error: '' });
  async function load() {
    const data = await request(`/api/workflow/requests/${kind}/${encodeURIComponent(id)}`);
    setState(current => ({ data, version: current.version + 1, error: '' }));
  }
  useEffect(() => {
    load().catch(error => { if (onError) onError(error); else setState(current => ({ ...current, error: error.message })); }).finally(() => onReady?.());
  }, [kind, id]);
  if (state.error) return <>{state.error}</>;
  if (!state.data) return null;
  return <RequestView key={state.version} data={state.data} kind={kind} id={id} reload={load} />;
}
