import { mountInHost } from '../../lib/mount.jsx';
import ROLE_NAMES from '../../../services/staff/role-names.json';

function ApprovalRequest({ request }) {
  const isEntryPermit = request.type === 'entry_permit';
  const labels = isEntryPermit
    ? [
        'Submitted',
        'Faculty Advisor review',
        'Public Relations review',
        'Security Office review',
        'Public Relations final approval',
        'Dean of Student Life view only'
      ]
    : [
        'Submitted',
        'Faculty Advisor review',
        'Public Relations review',
        'English Department review',
        'Dean of Student Life review',
        'Published'
      ];
  const compactLabels = isEntryPermit
    ? ['Submit', 'Advisor', 'PR', 'Security', 'PR final', 'Dean']
    : ['Submit', 'Advisor', 'PR', 'English', 'Dean', 'Live'];
  const stageByRole = { club: 0, supervisor: 1, pr: 2, english: 3, security: 3, dean: 4 };
  const statusIndex = isEntryPermit
    ? { draft: -1, pending_supervisor: 1, pending_security: 3, pending_dean: 4, approved: 5 }
    : { draft: -1, pending_supervisor: 1, pending_pr: 2, pending_english: 3, pending_dean: 4, published: 5, scheduled: 5 };
  const status = String(request.status || 'draft');
  const history = Array.isArray(request.workflowHistory) ? request.workflowHistory : [];
  const lastEvent = history[history.length - 1];
  const latestSecurityReview = [...history]
    .reverse()
    .find(event => event.role === 'security' && ['approve', 'request_edit', 'reject', 'restarted_review'].includes(event.action));
  const entryPermitFinalReview = isEntryPermit && latestSecurityReview?.action === 'approve';
  let currentIndex =
    status === 'pending_pr' && isEntryPermit
      ? entryPermitFinalReview
        ? 4
        : 2
      : (statusIndex[status] ?? (status === 'changes_requested' ? stageByRole[request.editRequestedBy] || 1 : 4));
  const terminalClass = ['rejected', 'deleted'].includes(status) ? 'is-failed' : '';
  if (terminalClass) currentIndex = stageByRole[lastEvent?.role] ?? 4;

  const stateClass = `approval-request-state${terminalClass ? ' is-failed' : ['approved', 'published', 'scheduled'].includes(status) ? ' is-approved' : status.startsWith('pending_') || status === 'changes_requested' ? ' is-pending' : ''}`;
  const stateText = isEntryPermit
    ? status === 'approved'
      ? 'Approved by Public Relations · Internal · Dean of Student Life view only'
      : status === 'pending_pr'
        ? entryPermitFinalReview
          ? 'Waiting for Public Relations final approval'
          : 'Waiting for Public Relations review'
        : status === 'pending_security'
          ? 'Waiting for Security Office'
          : status === 'rejected'
            ? `Rejected by ${ROLE_NAMES[lastEvent?.role] || 'review team'}`
            : status === 'changes_requested'
              ? `Changes requested by ${ROLE_NAMES[request.editRequestedBy] || 'review team'}`
              : (window.MiuUI?.plainWords || (value => String(value || '').replaceAll('_', ' ')))(status)
    : status === 'changes_requested'
      ? `Changes requested · ${ROLE_NAMES[request.editRequestedBy] || 'review team'}`
      : status === 'rejected'
        ? `Rejected by ${ROLE_NAMES[lastEvent?.role] || 'review team'}`
        : status === 'approved'
          ? 'Approved · Internal only'
          : status === 'scheduled'
            ? request.publishAt
              ? 'Approved & scheduled'
              : 'Approved · waiting for the previous event report'
            : (window.MiuUI?.plainWords || (value => String(value || '').replaceAll('_', ' ')))(status);
  const approved = ['approved', 'published', 'scheduled'].includes(status);
  return (
    <article
      className={`approval-request-checkpoint${isEntryPermit ? ' is-entry-permit' : ''}${approved ? ' is-approved' : ''}${terminalClass ? ' ' + terminalClass : ''}`}
    >
      <div className="approval-request-heading">
        <div className="approval-request-identity">
          <strong>{request.title || 'Untitled request'}</strong>
          {isEntryPermit ? <span className="approval-request-type">Entry Permit</span> : null}
        </div>
        <span className={stateClass}>{stateText}</span>
      </div>
      <ApprovalTrack labels={labels} compact={compactLabels} current={currentIndex} failed={terminalClass} />
    </article>
  );
}

function ApprovalTrack({ labels, compact, current, failed, attendance = false }) {
  const className = 'approval-request-track' + (attendance ? ' is-attendance' : labels.length === 6 ? ' is-six-stage' : '');
  const style = {
    ...(attendance ? { gridTemplateColumns: `repeat(${labels.length}, minmax(0, 1fr))` } : {}),
    '--request-progress': `${current < 0 ? 0 : (current / (labels.length - 1)) * 100}%`
  };
  return (
    <div className={className} style={style}>
      {labels.map((label, index) => (
        <div
          key={label}
          className={
            'approval-request-step' +
            (index < current ? ' is-complete' : index === current ? ' is-current' + (failed ? ' ' + failed : '') : '')
          }
        >
          <span className="approval-request-marker" aria-hidden="true"></span>
          <span title={compact ? label : undefined} aria-label={compact ? label : undefined}>
            {compact?.[index] || label}
          </span>
        </div>
      ))}
    </div>
  );
}

function workflowDateHasPassed(value) {
  const dateKey = String(value || '')
    .trim()
    .slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return false;
  const now = new Date();
  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return dateKey < todayKey;
}

function clubRequestActivityEndDate(request) {
  if (request.type === 'booth') return request.boothCloseDate || request.boothOpenDate || request.date;
  if (['event', 'entry_permit'].includes(request.type)) return request.date;
  return '';
}

function isCompletedClubRequest(request) {
  const status = String(request.status || '').toLowerCase();
  if (['rejected', 'deleted'].includes(status)) return true;
  if (!['approved', 'published', 'scheduled'].includes(status)) return false;
  const endDate = clubRequestActivityEndDate(request);
  return !endDate || workflowDateHasPassed(endDate);
}

// Attendance approval: PR -> SSO; SSO's approval is final.
const ATTENDANCE_STAGES = ['pending_supervisor', 'pending_pr', 'pending_sso', 'approved'];

function groupAttendanceApprovalRecords(records) {
  const groups = new Map();
  records.forEach(record => {
    const key = `${record.itemType || 'event'}:${record.eventRequestId}`;
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        itemType: record.itemType === 'booth' ? 'Booth' : 'Event',
        title: record.eventTitle || 'Untitled activity',
        eventDate: record.eventDate || '',
        eventTime: record.eventTime || '',
        records: [],
        updatedAt: 0
      });
    }
    const group = groups.get(key);
    group.records.push(record);
    const approvalTime = (record.approvalHistory || []).reduce(
      (latest, event) => Math.max(latest, new Date(event.createdAt || 0).getTime() || 0),
      0
    );
    group.updatedAt = Math.max(group.updatedAt, approvalTime, new Date(record.attendedAt || 0).getTime() || 0);
  });

  return [...groups.values()].map(group => {
    group.stageCounts = group.records.reduce((counts, record) => {
      const status = ATTENDANCE_STAGES.includes(record.approvalStatus) ? record.approvalStatus : 'pending_pr';
      counts[status] = (counts[status] || 0) + 1;
      return counts;
    }, {});
    group.status = ATTENDANCE_STAGES.find(status => group.stageCounts[status]) || 'pending_pr';
    return group;
  });
}

function AttendanceApproval({ review }) {
  // PR -> SSO: SSO's approval is final.
  const labels = ['Club check-ins', 'Faculty Advisor review', 'Public Relations review', 'Student Support Office approval', 'Approved'];
  const roles = { pending_supervisor: ROLE_NAMES.supervisor, pending_pr: ROLE_NAMES.pr, pending_sso: ROLE_NAMES.sso };
  const index = { pending_supervisor: 1, pending_pr: 2, pending_sso: 3, approved: 4 }[review.status] ?? 1;
  const isApproved = review.status === 'approved';
  const waitingCount = review.stageCounts[review.status] || 0;
  const stateText = isApproved
    ? 'Approved by Student Support Office'
    : `Waiting for ${roles[review.status]} · ${waitingCount} check-in${waitingCount === 1 ? '' : 's'}`;
  const date = review.eventDate ? new Date(`${review.eventDate}T00:00:00`) : null;
  const dateLabel =
    date && !Number.isNaN(date.getTime()) ? new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' }).format(date) : review.eventDate;
  const stageNames = { ...roles, approved: 'approved' };
  const stageSummary = ATTENDANCE_STAGES.filter(status => review.stageCounts[status])
    .map(status => `${review.stageCounts[status]} ${stageNames[status]}`)
    .join(' · ');
  const meta = [
    review.itemType,
    dateLabel,
    window.formatSiteTime(review.eventTime),
    `${review.records.length} check-in${review.records.length === 1 ? '' : 's'}`,
    stageSummary
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <article className={'approval-request-checkpoint is-attendance' + (isApproved ? ' is-approved' : '')}>
      <div className="approval-request-heading">
        <div className="approval-request-identity">
          <strong>{review.title} attendance</strong>
          <span className="approval-request-type">Attendance</span>
        </div>
        <span className={'approval-request-state' + (isApproved ? ' is-approved' : ' is-pending')}>{stateText}</span>
      </div>
      <p className="approval-request-meta">{meta}</p>
      <ApprovalTrack labels={labels} current={index} attendance />
    </article>
  );
}

function Checkpoint({ request }) {
  return request.kind === 'attendance' ? <AttendanceApproval review={request.data} /> : <ApprovalRequest request={request.data} />;
}
function CheckpointGroup({ title, requests }) {
  if (!requests.length) return null;
  return (
    <>
      <h3 className="approval-checkpoint-history-heading">
        {title} {'·'} {requests.length}
      </h3>
      {requests.map((request, index) => (
        <Checkpoint key={index} request={request} />
      ))}
    </>
  );
}

function showCheckpointPanel(visible) {
  const owner = ['president', 'vice_president'].includes(state.clubAccount?.role);
  document.getElementById('approvalCheckpointPanel')?.classList.toggle('hidden', !owner || !visible);
}

// The strip's last height for this club. A refresh keeps that space, so the dashboard does not jump down when
// the requests arrive.
const stripHeightKey = () => `miu-club-workflows-height:${state.clubAccount?.id}`;
export function holdCheckpointSpace() {
  let height = 0;
  try {
    height = Number(localStorage.getItem(stripHeightKey())) || 0;
  } catch {
    /* Without storage the strip simply appears when loaded. */
  }
  const panel = document.getElementById('approvalCheckpointPanel');
  if (panel) panel.style.minHeight = height ? `${height}px` : '';
  showCheckpointPanel(height > 0);
}
function releaseCheckpointSpace() {
  const panel = document.getElementById('approvalCheckpointPanel');
  if (!panel) return;
  panel.style.minHeight = '';
  const hidden = panel.classList.contains('hidden');
  if (!hidden && !panel.offsetHeight) return;
  try {
    localStorage.setItem(stripHeightKey(), String(hidden ? 0 : panel.offsetHeight));
  } catch {
    /* See above. */
  }
}

function renderApprovalCheckpoints(items, attendanceRecords = []) {
  const track = document.getElementById('approvalCheckpointTrack');
  const requestLabel = document.getElementById('approvalCheckpointRequest');
  const statusLabel = document.getElementById('approvalCheckpointStatus');
  const moreButton = document.getElementById('approvalCheckpointMoreBtn');
  const moreList = document.getElementById('approvalCheckpointMoreList');
  if (!track || !statusLabel || !moreButton || !moreList) return;

  const latestActivity = item => {
    const history = Array.isArray(item.workflowHistory) ? item.workflowHistory : [];
    return new Date(item.updatedAt || history[history.length - 1]?.createdAt || item.createdAt || 0).getTime();
  };
  const requests = [
    ...items.filter(item => !isCompletedClubRequest(item)).map(data => ({ kind: 'content', data, activity: latestActivity(data) })),
    ...groupAttendanceApprovalRecords(attendanceRecords)
      .filter(review => review.status !== 'approved' || !workflowDateHasPassed(review.eventDate))
      .map(data => ({ kind: 'attendance', data, activity: data.updatedAt }))
  ].sort((a, b) => b.activity - a.activity);
  const allRequests = [
    ...items.map(data => ({ kind: 'content', data, activity: latestActivity(data) })),
    ...groupAttendanceApprovalRecords(attendanceRecords).map(data => ({ kind: 'attendance', data, activity: data.updatedAt }))
  ].sort((a, b) => b.activity - a.activity);
  showCheckpointPanel(allRequests.length > 0);
  if (requestLabel) {
    requestLabel.textContent = requests.length
      ? `Current workflows · ${requests.length} active · ${allRequests.length} total`
      : allRequests.length
        ? 'No active workflows · history is available'
        : 'Club workflows';
  }
  statusLabel.textContent = `Live · ${window.formatSiteTime(new Date())}`;
  statusLabel.removeAttribute('title');
  statusLabel.classList.add('is-live');
  moreButton.classList.toggle('hidden', allRequests.length === 0);
  moreButton.textContent = `All requests · ${allRequests.length}`;
  mountInHost(
    track,
    requests.length ? (
      <Checkpoint request={requests[0]} />
    ) : allRequests.length ? (
      <p className="approval-checkpoint-empty">No active requests.</p>
    ) : null
  );
  releaseCheckpointSpace();
  const historyRequests = allRequests.filter(request =>
    request.kind === 'attendance'
      ? request.data.status === 'approved' && workflowDateHasPassed(request.data.eventDate)
      : isCompletedClubRequest(request.data)
  );
  mountInHost(
    moreList,
    allRequests.length ? (
      <>
        <CheckpointGroup title="In progress" requests={requests} />
        <CheckpointGroup title="History" requests={historyRequests} />
      </>
    ) : (
      <p className="approval-checkpoint-empty">No requests yet.</p>
    )
  );
}

let approvalCheckpointRefreshTimer = null;
let approvalCheckpointRefreshInProgress = false;

async function refreshPresidentSidebarUnread({ onlyMembers = false } = {}) {
  if (!['president', 'vice_president'].includes(state.clubAccount?.role)) return;
  try {
    const endpoints = onlyMembers
      ? [['memberData', '/api/club/members']]
      : [
          ['applications', '/api/club/applications'],
          ['heads', '/api/club/heads'],
          ['memberData', '/api/club/members'],
          ['attendance', '/api/club/attendance-records']
        ];
    const results = await Promise.all(
      endpoints.map(async ([key, url]) => {
        const response = await fetch(url, { cache: 'no-store' });
        return [key, response.ok ? await response.json() : null];
      })
    );
    const data = Object.fromEntries(results);
    const { applications, heads, memberData, attendance } = data;
    if (Array.isArray(applications))
      window.dashboardUnread?.update(
        'applicants',
        applications.filter(item => item.status === 'pending').map(item => `${item.id}:${item.updatedAt || item.status || ''}`)
      );
    if (Array.isArray(heads))
      window.dashboardUnread?.update(
        'committeeHeads',
        heads.map(head => `${head.committee}:${head.email}`)
      );
    if (memberData && Array.isArray(memberData.members))
      window.dashboardUnread?.update(
        'clubMembers',
        memberData.members.map(member => `${member.createdAt || `${member.name}:${member.committee}:${member.position}`}`)
      );
    if (Array.isArray(attendance))
      window.dashboardUnread?.update(
        'eventAttendance',
        attendance.map(record => `${record.itemType}:${record.eventRequestId}:${record.email}:${record.attendedAt}`)
      );
  } catch {
    /* Keep the last known section counts until the database reconnects. */
  }
}

export async function loadClubReviewNotifications() {
  if (!document.getElementById('approvalCheckpointPanel')) return;
  if (approvalCheckpointRefreshInProgress) return;
  approvalCheckpointRefreshInProgress = true;
  try {
    const [contentResponse, attendanceResponse] = await Promise.all([
      fetch('/api/club/content', { cache: 'no-store' }),
      fetch('/api/club/attendance-records', { cache: 'no-store' })
    ]);
    const [items, attendanceRecords] = await Promise.all([contentResponse.json(), attendanceResponse.json()]);
    if (!contentResponse.ok) throw new Error(items.message || 'Could not load club request statuses.');
    if (!attendanceResponse.ok) throw new Error(attendanceRecords.message || 'Could not load attendance request statuses.');
    if (!Array.isArray(items) || !Array.isArray(attendanceRecords))
      throw new Error('The database returned an unexpected workflow response.');
    renderApprovalCheckpoints(items, attendanceRecords);
    window.dashboardUnread?.update(
      'eventAttendance',
      attendanceRecords.map(record => `${record.itemType}:${record.eventRequestId}:${record.email}:${record.attendedAt}`)
    );
  } catch (error) {
    const track = document.getElementById('approvalCheckpointTrack');
    const moreList = document.getElementById('approvalCheckpointMoreList');
    const moreButton = document.getElementById('approvalCheckpointMoreBtn');
    showCheckpointPanel(true);
    if (track) mountInHost(track, null);
    if (moreList)
      mountInHost(
        moreList,
        document.getElementById('approvalCheckpointMoreDialog')?.open ? (
          <p className="approval-checkpoint-empty">Could not sync request history. Check your connection and try again.</p>
        ) : null
      );
    moreButton?.classList.add('hidden');
    const status = document.getElementById('approvalCheckpointStatus');
    if (status) {
      status.textContent = 'Database sync failed · retrying';
      status.title = error?.message || 'Could not load the latest request statuses.';
      status.classList.remove('is-live');
    }
  } finally {
    approvalCheckpointRefreshInProgress = false;
  }
}

export function startApprovalCheckpointLiveUpdates() {
  if (approvalCheckpointRefreshTimer) clearInterval(approvalCheckpointRefreshTimer);
  approvalCheckpointRefreshTimer = setInterval(() => {
    if (document.visibilityState === 'visible' && ['president', 'vice_president'].includes(state.clubAccount?.role)) {
      loadClubReviewNotifications();
      refreshPresidentSidebarUnread({ onlyMembers: true });
    }
  }, 20000);
}

export function initializeApprovalCheckpoints() {
  document.getElementById('approvalCheckpointMoreBtn')?.addEventListener('click', () => {
    document.getElementById('approvalCheckpointMoreDialog')?.showModal();
  });
  document.getElementById('closeApprovalCheckpointMoreBtn')?.addEventListener('click', () => {
    document.getElementById('approvalCheckpointMoreDialog')?.close();
  });

  window.addEventListener('club:entry-permit-submitted', () => {
    // Review decisions reach presidents as OneSignal app notifications; the dashboard only refreshes its status list.
    if (['president', 'vice_president'].includes(state.clubAccount?.role)) loadClubReviewNotifications();
  });

  document.getElementById('openClubRequestHistoryBtn')?.addEventListener('click', async () => {
    const dialog = document.getElementById('approvalCheckpointMoreDialog');
    const list = document.getElementById('approvalCheckpointMoreList');
    if (!dialog || !list) return;
    mountInHost(list, <p className="approval-checkpoint-empty">Loading all requests…</p>);
    dialog.showModal();
    await loadClubReviewNotifications();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && ['president', 'vice_president'].includes(state.clubAccount?.role)) {
      loadClubReviewNotifications();
      refreshPresidentSidebarUnread({ onlyMembers: true });
    }
  });
}
