// The page at /dashboards/supervisor-dashboard.html, served by Express (services/platform/react-pages.js) from this file.
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FeedMedia } from '../../components/content/public-content.jsx';
import { CollaboratorStatuses } from '../../components/content/collaboration.jsx';
import { hasReturns, ReturnRequest } from '../../components/staff/return-request.jsx';
import { DetailsPrompt } from '../../components/student/details-prompt.jsx';
import { AttentionList } from '../../components/staff/staff-attention.jsx';
import { SpeakerInvitations, SpeakerLinkPanel } from '../../components/staff/speaker-invitations.jsx';
import { ClubMembers } from '../../components/staff/advisor-members.jsx';
import { RegistrationCards } from '../../components/content/registration-sheet-list.jsx';
import {
  ApprovalHead,
  approvalBodyProps,
  ApprovalPage,
  ChatsCard,
  MenuItem,
  StaffBanner
} from '../../components/shared/staff-dashboard.jsx';
import { MIU_SEAL } from '../../lib/brand.js';
import ROLE_NAMES from '../../../services/staff/role-names.json';
import { el, plainWords as plain, dateTime } from '../../lib/helpers.js';
import { isEmpty, NotFilledIn, readableDate } from '../../components/staff/request-facts.jsx';
export const htmlProps = { lang: 'en' };
export const bodyProps = approvalBodyProps;

export const Head = () => (
  <ApprovalHead title="Faculty Advisor Dashboard" styles={['pages/supervisor-dashboard', 'pages/speaker-requests']} />
);

export function Body() {
  return (
    <ApprovalPage
      heading="Faculty Advisor dashboard"
      scope="supervisor"
      label="Faculty Advisor Dashboard"
      brand="Faculty Advisor"
      menu={
        <>
          <h2>DASHBOARD</h2>
          <MenuItem active data-panel="overview" aria-current="page">
            Overview
          </MenuItem>
          <MenuItem href="/pages/report-downloads.html?type=reports">Download all event reports</MenuItem>
          <h3>CLUB</h3>
          <MenuItem data-panel="events">Events</MenuItem>
          <MenuItem data-panel="registrations">Registrations</MenuItem>
          <MenuItem data-panel="members">Club members</MenuItem>
          <h3>REQUESTS</h3>
          <MenuItem data-panel="requests" data-unread-section="requests" badge="requests">
            Club requests
          </MenuItem>
          <MenuItem data-panel="restarts">Restart review</MenuItem>
          <h3>SPEAKERS</h3>
          <MenuItem data-panel="speakers" data-unread-section="speakerRequests" badge="speakerRequests">
            External speaker requests
          </MenuItem>
          <h3>REPORTS</h3>
          <MenuItem data-panel="reports" badge="addedPeople">
            Attendance approvals
          </MenuItem>
          <MenuItem href="/pages/report-downloads.html?type=attendance">Download attendance</MenuItem>
          <MenuItem data-panel="miuAttendance" data-unread-section="miuAttendance" badge="miuAttendance">
            MIU event attendance
          </MenuItem>
          <MenuItem href="/pages/post-event-reports.html">Post-event reports</MenuItem>
        </>
      }
      dialogs={
        <>
          <dialog
            id="supervisorRequestDialog"
            className="request-dialog supervisor-request-dialog"
            aria-labelledby="supervisorRequestDetailTitle"
          ></dialog>
        </>
      }
    >
      <section className="committee-card supervisor-main" aria-labelledby="committeeTitle">
        <StaffBanner
          title="Faculty Advisor"
          note={
            <>
              Requests and events of <strong id="supervisorTitle">your club</strong>.
            </>
          }
        />
        <p id="supervisorFeedback" role="status" aria-live="polite">
          Loading assigned clubs…
        </p>
        <SpeakerLinkPanel id="deanSpeakerInvitePanel" hidden>
          <div id="supervisorSpeakerLinkContent" className="speaker-panel"></div>
        </SpeakerLinkPanel>
        <div id="supervisorContent" aria-busy="true"></div>
      </section>
    </ApprovalPage>
  );
}

// ---- React App (port of supervisor-dashboard.js + supervisor-speaker-invitations.js) ----
// "Island" page: the sidebar, hero, feedback line and #supervisorContent stay server-rendered, so
// the dashboard sidebar component, the report dashboard panels component and the staff sidebar component keep working; React
// draws the panel content, the speaker-invitation panel and the request dialog through portals.
// Each time the old script re-rendered (content.innerHTML = …) the panel remounts (`shown.key`),
// so inputs and status lines reset exactly as before.
const FRESH_MS = 25_000;
const TYPES = { event: 'Event', booth: 'Booth', feed: 'Feed post', entry_permit: 'Entry permit', year_plan: 'Year plan' };
const str = value => String(value ?? '');
const json = body => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const workflowOf = item =>
  item.workflowRevision
    ? { revision: item.workflowRevision, actions: item.workflowActions, editableFields: item.workflowEditableFields }
    : null;
const submitter = event => event.nativeEvent.submitter?.value;
const checkedFields = form => [...form.querySelectorAll('input[name="fields"]:checked')].map(input => input.value);
const Empty = ({ children }) => <p className="supervisor-muted">{children}</p>;

function WorkflowFields({ workflow }) {
  if (!workflow?.revision || !workflow.actions?.includes('request_changes') || !workflow.editableFields?.length) return null;
  return (
    <fieldset className="supervisor-workflow-fields">
      <legend>Fields to correct</legend>
      {workflow.editableFields.map(field => (
        <label key={field.id}>
          <input type="checkbox" name="fields" value={field.id} />
          {' ' + str(field.label)}
        </label>
      ))}
    </fieldset>
  );
}
const DECISIONS = ['approve', 'reject', 'request_changes', 'request_edit']; // the order on every dashboard
function DecisionButtons({ workflow, disabled }) {
  const actions = workflow?.revision ? workflow.actions : ['approve', 'request_edit', 'reject'];
  return DECISIONS.filter(action => actions.includes(action)).map(action => {
    const value = action === 'request_changes' ? 'request_edit' : action;
    const label = action === 'approve' ? 'Approve and forward' : action === 'reject' ? 'Reject' : 'Request changes';
    return (
      <button
        key={action}
        className={action === 'approve' ? 'approve' : action === 'reject' ? 'reject' : 'changes'}
        name="action"
        value={value}
        disabled={disabled}
      >
        {label}
      </button>
    );
  });
}

function ReviewForm({ type, id, ctl }) {
  const previous = ctl.data().reviews.find(item => item.targetType === type && item.targetId === String(id));
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  async function save(event) {
    event.preventDefault();
    const clubId = ctl.data().club.id,
      form = event.currentTarget;
    setBusy(true);
    setStatus('Saving…');
    try {
      const saved = await ctl.api(`/api/supervisor/clubs/${clubId}/reviews/${type}/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note: form.elements.note.value })
      });
      const current = ctl.data();
      if (current?.club.id === clubId) {
        current.reviews = current.reviews.filter(item => !(item.targetType === saved.targetType && item.targetId === saved.targetId));
        current.reviews.push(saved);
      }
      setStatus('Supervision note saved.');
    } catch (error) {
      setStatus(error.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form data-review-type={type} data-review-id={str(id)} onSubmit={save}>
      <label>
        My review note <textarea required maxLength="2000" name="note" defaultValue={previous?.note || ''}></textarea>
      </label>{' '}
      <button className="primary-btn" type="submit" disabled={busy}>
        Save supervision note
      </button>
      <span role="status" aria-live="polite">
        {status}
      </span>
    </form>
  );
}

const DetailsButton = ({ id, ctl }) => (
  <button
    className="view-details"
    type="button"
    data-request-details={str(id)}
    onClick={() => ctl.openDetails(ctl.data()?.requests.find(request => String(request.id) === String(id)))}
  >
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
    <span>View details</span>
  </button>
);

function DecisionForm({ type, id, status: itemStatus, workflow, ctl }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  if (itemStatus !== 'pending_supervisor')
    return (
      <div className="req-actions supervisor-request-actions">
        <DetailsButton id={id} ctl={ctl} />
      </div>
    );
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget,
      action = submitter(event),
      comment = form.elements.comment.value.trim();
    // A club request's card has no field list: "Request changes" continues in its details dialog.
    // (Speaker cards list their fields inline, so they submit here; the old code looked speakers up
    // among club requests and could open the wrong request.)
    if (action === 'request_edit' && workflow?.revision && type === 'content') {
      if (!comment) {
        setStatus('Provide feedback before requesting changes.');
        form.elements.comment.focus();
        return;
      }
      const item = ctl.data()?.requests.find(request => String(request.id) === String(id));
      if (!item) {
        setStatus('This request is no longer available. Refresh and try again.');
        return;
      }
      ctl.openDetails(item, comment);
      return;
    }
    const fields = checkedFields(form);
    if (action !== 'approve' && !comment) {
      setStatus('Provide feedback before rejecting or requesting changes.');
      form.elements.comment.focus();
      return;
    }
    if (action === 'request_edit' && workflow?.revision && !fields.length) {
      setStatus('Select at least one field to correct.');
      return;
    }
    setBusy(true);
    const clubId = ctl.data().club.id,
      managed = Boolean(workflow?.revision);
    const path = managed
      ? `/api/workflow/requests/${type}/${encodeURIComponent(id)}/decision`
      : `/api/supervisor/clubs/${clubId}/decisions/${type}/${id}`;
    try {
      await ctl.api(
        path,
        json({
          action: managed && action === 'request_edit' ? 'request_changes' : action,
          comment,
          ...(managed ? { revision: Number(workflow.revision), fields } : {})
        })
      );
      if (ctl.data()?.club.id === clubId) await ctl.loadClub();
    } catch (error) {
      setStatus(error.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="req-actions supervisor-request-actions"
      data-decision-type={type}
      data-decision-id={str(id)}
      data-workflow-revision={workflow?.revision ? str(workflow.revision) : undefined}
      onSubmit={submit}
    >
      <input type="text" name="comment" maxLength="2000" aria-label="Review feedback" placeholder="Comment for changes or rejection" />
      {type === 'speaker' && <WorkflowFields workflow={workflow} />}
      <DecisionButtons workflow={workflow} disabled={busy} />
      <DetailsButton id={id} ctl={ctl} />
      <span role="status" aria-live="polite">
        {status}
      </span>
    </form>
  );
}

// People added after the event, without a check-in. The advisor answers for each one; then the sheet can be approved.
const peopleOf = item => item.records || item.people || [];
const addedTo = item => peopleOf(item).filter(person => person.addedBy);
const waitingIn = item => addedTo(item).filter(person => !person.decision).length;
function AddedPeople({ item, reload, ctl }) {
  const [busy, setBusy] = useState(''),
    [error, setError] = useState('');
  const people = addedTo(item);
  if (!people.length) return null;
  async function decide(person, action) {
    setBusy(person.id);
    setError('');
    try {
      await ctl.api(`/api/supervisor/attendance-added/${person.id}`, json({ action }));
      await reload();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy('');
    }
  }
  return (
    <section className="supervisor-added">
      <h4>Added without a check-in</h4>
      {people.map(person => (
        <div key={person.id} className="supervisor-added-person">
          <div>
            <strong>{str(person.name)}</strong>
            <small>{str(person.email)}</small>
            <small>{str(person.note)}</small>
          </div>
          {person.decision ? (
            <span className="supervisor-status">{person.decision === 'declined' ? 'Declined' : 'Accepted'}</span>
          ) : (
            <div className="supervisor-added-actions">
              <button
                type="button"
                className="primary-btn"
                disabled={busy === person.id}
                aria-label={`Accept ${str(person.name)}`}
                onClick={() => decide(person, 'accept')}
              >
                Accept
              </button>
              <button
                type="button"
                className="secondary-btn"
                disabled={busy === person.id}
                aria-label={`Decline ${str(person.name)}`}
                onClick={() => decide(person, 'decline')}
              >
                Decline
              </button>
            </div>
          )}
        </div>
      ))}
      <p role="alert" className="supervisor-added-error">
        {error}
      </p>
    </section>
  );
}

// Approve / reject one attendance sheet: a club's (Attendance approvals) or an MIU event's.
function AttendanceDecision({ path, waiting = 0, miu = false, audience, dataProps, label, placeholder, ctl }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget,
      action = submitter(event),
      comment = form.elements.comment.value.trim();
    if (miu ? action === 'reject' && !comment : action !== 'approve' && !comment) {
      setStatus(miu ? 'Add a reason before rejecting.' : 'Provide feedback before rejecting or requesting changes.');
      form.elements.comment.focus();
      return;
    }
    setBusy(true);
    if (miu) {
      try {
        await ctl.api(path(), json({ action, comment, attendanceAudience: audience }));
        await ctl.reloadMiuAttendance();
      } catch (error) {
        setStatus(error.message);
        setBusy(false);
      }
      return;
    }
    const clubId = ctl.data().club.id;
    try {
      await ctl.api(path(clubId), json({ action, comment }));
      if (ctl.data()?.club.id === clubId) await ctl.loadClub();
    } catch (error) {
      setStatus(error.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form {...dataProps} onSubmit={submit}>
      <label>
        {label}
        <textarea name="comment" maxLength="500" placeholder={placeholder}></textarea>
      </label>
      <div className="supervisor-decision-actions">
        <button className="primary-btn" name="action" value="approve" disabled={busy || waiting > 0}>
          Approve and send to Public Relations
        </button>
        <button className="secondary-btn" name="action" value="reject" disabled={busy}>
          Reject
        </button>
      </div>
      <span role="status" aria-live="polite">
        {status || (waiting > 0 ? 'Accept or decline the added people first.' : '')}
      </span>
    </form>
  );
}

const SheetButton = ({ index, onClick }) => (
  <button type="button" className="attendance-review-sheet" data-supervisor-sheet={index} aria-haspopup="dialog" onClick={onClick}>
    View attendance sheet
  </button>
);
function openSheet(item, miu) {
  const escape = window.MiuUI.escapeHtml;
  const people = [...addedTo(item), ...peopleOf(item).filter(person => !person.addedBy)];
  const list = document.createElement('div');
  list.className = 'attendance-review-people';
  list.innerHTML =
    people
      .map(person => {
        // "Member · clubs" (the old script showed a broken character here instead of the dot).
        const membership =
          person.membershipStatus === 'member'
            ? 'Member · ' + (person.memberClubNames || []).join(', ')
            : person.membershipStatus === 'non_member' || miu
              ? 'Non-member'
              : 'Club member';
        return `<div class="attendance-review-person"><strong>${escape(person.name)}</strong><small>${escape(person.email)}</small><small>${escape(window.MiuUI.attendanceEventRoleLabel(person))}</small><small>${escape(membership)}</small>${person.note ? `<small>${escape(person.note)}</small>` : ''}</div>`;
      })
      .join('') || '<p class="supervisor-muted">No attendees recorded.</p>';
  window.MiuUI.openListDialog('Attendance sheet', item.eventTitle || item.title || '', list);
}

function Registrations({ club, ctl }) {
  const [state, setState] = useState({ message: 'Loading registrations…', error: false, events: null });
  useEffect(() => {
    let live = true;
    ctl.api(`/api/supervisor/clubs/${encodeURIComponent(String(club.id))}/registrations`).then(
      result => {
        if (!live) return;
        const events = Array.isArray(result.events) ? result.events : [];
        const total = events.reduce((sum, event) => sum + (event.registrations?.length || 0), 0);
        setState({
          message: `${events.length} event${events.length === 1 ? '' : 's'} · ${total} registration${total === 1 ? '' : 's'}.`,
          error: false,
          events
        });
        ctl.feedback('');
      },
      error => {
        if (live) setState({ message: error.message || 'Could not load event registrations.', error: true, events: null });
      }
    );
    return () => {
      live = false;
    };
  }, []);
  return (
    <>
      <h2>Event registrations</h2>
      <p className="supervisor-muted">{`Select an event to view ${str(club.name)} registrations and download sheets.`}</p>
      <p className={'supervisor-muted' + (state.error ? ' is-error' : '')} data-registration-message="" role="status" aria-live="polite">
        {state.message}
      </p>
      <div className="club-registrations-list" data-registration-list="">
        {state.events && (
          <RegistrationCards
            events={state.events}
            emptyText="No club events are available yet."
            cardClass="club-registration-event"
            headingTag="h4"
            emptyClass="club-registration-empty"
          />
        )}
      </div>
    </>
  );
}

function ClubRequest({ item, ctl, isRestart = false }) {
  const type = TYPES[item.type] || plain(item.type);
  return (
    <article className="supervisor-record req-card supervisor-request-card">
      <img src={item.clubImage || MIU_SEAL} alt={`${item.clubName || 'Club'} logo`} loading="lazy" />
      <div className="req-summary supervisor-request-heading">
        <strong>{item.title || 'Untitled request'}</strong>
        <div className="req-meta">{[item.clubName, type, item.date].filter(Boolean).map(str).join(' · ')}</div>
        <span className="badge-status">{plain(item.status)}</span>
      </div>
      {item.publishAt && <p className="req-meta content-publish-time">{'Requested publication: ' + dateTime(item.publishAt)}</p>}
      <CollaboratorStatuses collaborators={item.collaborators} />
      {item.clubNotice && (
        <details className="supervisor-request-notice">
          <summary title="Open the full review update">Review update</summary>
          <p>{window.MiuUI.facultyAdvisorText(item.clubNotice)}</p>
        </details>
      )}
      {!isRestart && !item.returns?.pending?.canAnswer && (
        <DecisionForm type="content" id={item.id} status={item.status} workflow={workflowOf(item)} ctl={ctl} />
      )}
      {hasReturns(item.returns) && (
        <div className="req-actions">
          <ReturnRequest id={item.id} revision={item.workflowRevision} returns={item.returns} onDone={ctl.loadClub} />
        </div>
      )}
    </article>
  );
}

function Speaker({ item, ctl }) {
  const [downloading, setDownloading] = useState(-1);
  async function download(index) {
    setDownloading(index);
    try {
      const result = await ctl.api(`/api/speaker-requests/${item.id}/cv?attachmentIndex=${index}`);
      const url = new URL(result.url);
      if (url.protocol !== 'https:') throw new Error('Invalid attachment URL.');
      window.location.assign(url.href);
    } catch (error) {
      ctl.feedback(error.message);
    } finally {
      setDownloading(-1);
    }
  }
  const line = (label, value) => (
    <p>
      <strong>{label}</strong>
      {' ' + str(value)}
    </p>
  );
  return (
    <article className="supervisor-record">
      <h3>{str(item.speakerName)}</h3>
      <span className="supervisor-status">{plain(item.status)}</span>
      <p>{str(item.jobTitleCompany || item.professionalDetails)}</p>
      {line('Talk topic:', item.proposedTopic)}
      {line('Selection reason:', item.speakerSelectionReason || item.eventPurpose)}
      {line('Student benefit:', item.expectedStudentBenefit)}
      {item.speakerEmail && line('Email:', item.speakerEmail)}
      {line('LinkedIn:', item.linkedinProfile)}
      {line('Session format:', item.sessionFormat)}
      {line('Availability:', item.availability)}
      {line('Short bio:', item.shortBio)}
      {line('Special requirements:', item.specialRequirements)}
      {line('Club feedback:', item.clubReviewerComment)}
      {line('Reviewer feedback:', item.reviewerComment)}
      {(item.attachments || []).map((file, index) => (
        <button
          key={index}
          className="secondary-btn"
          type="button"
          data-attachment={str(item.id)}
          data-index={index}
          disabled={downloading === index}
          onClick={() => download(index)}
        >{`Download ${str(file.name)}`}</button>
      ))}
      <DecisionForm type="speaker" id={item.id} status={item.status} workflow={workflowOf(item)} ctl={ctl} />
      <ReviewForm type="speaker" id={item.id} ctl={ctl} />
    </article>
  );
}

function PanelContent({ panel, ctl }) {
  // The cards are drawn after their numbers were reported: colour them now.
  useLayoutEffect(() => {
    ['requests', 'speakerRequests'].forEach(section => window.dashboardUnread?.setOverview(section));
  });
  if (panel === 'miuAttendance') {
    const reviews = ctl.miuReviews();
    return (
      <>
        <h2>MIU event attendance</h2>
        {reviews.length ? (
          reviews.map((review, index) => {
            const audience = review.attendanceAudience === 'members' ? 'members' : 'all_students';
            return (
              <article key={index} className="supervisor-record">
                <h3>{str(review.eventTitle)}</h3>
                <p>{`${str(review.eventDate)} · ${review.records.length} verified check-ins`}</p>
                <SheetButton index={index} onClick={() => openSheet(review, true)} />
                <AddedPeople item={review} reload={ctl.reloadMiuAttendance} ctl={ctl} />
                <AttendanceDecision
                  miu
                  waiting={waitingIn(review)}
                  audience={audience}
                  label="Review note"
                  placeholder="Required if rejecting"
                  ctl={ctl}
                  dataProps={{ 'data-miu-attendance-id': review.eventRequestId, 'data-miu-attendance-audience': audience }}
                  path={() => `/api/supervisor/miu-attendance/${encodeURIComponent(review.eventRequestId)}/decision`}
                />
              </article>
            );
          })
        ) : (
          <Empty>Nothing waiting.</Empty>
        )}
      </>
    );
  }
  const data = ctl.data();
  if (!data) return null;
  const { club, requests, restarts = [], speakers, attendance } = data;
  if (panel === 'members') return <ClubMembers clubId={club.id} api={ctl.api} />;
  if (panel === 'overview') {
    const open = id => {
      ctl.selectPanel(id);
      if (id === 'requests') void ctl.loadClub(true);
    };
    const isWaiting = item => item.status === 'pending_supervisor';
    const pendingRequests = requests.filter(isWaiting).length,
      pendingSpeakers = speakers.filter(isWaiting).length;
    const pendingLists = attendance.filter(item => item._id.approvalStatus === 'pending_supervisor');
    const count = lists => lists.reduce((sum, item) => sum + waitingIn(item), 0);
    const waiting = [
      ['reports', count(pendingLists), 'Added without a check-in', 'Accept or decline'],
      ['miuAttendance', count(ctl.miuReviews()), 'Added without a check-in to MIU events', 'Accept or decline'],
      ['requests', pendingRequests, 'Pending club requests', 'Review club submissions'],
      ['speakers', pendingSpeakers, 'Speaker requests', 'Review speaker proposals'],
      ['reports', pendingLists.length, 'Attendance approvals', 'Approve club attendance'],
      ['miuAttendance', ctl.miuReviews().length, 'MIU event attendance', 'Approve check-ins']
    ];
    const stat = (id, label, count, note) => (
      <button className="overview-stat-card" type="button" data-panel={id} onClick={() => open(id)}>
        <span>{label}</span>
        <strong data-attention={{ requests: 'requests', speakers: 'speakerRequests' }[id]}>{count}</strong>
        <small>{note}</small>
      </button>
    );
    return (
      <>
        <h2>Overview</h2>
        <div className="supervisor-summary number-cards">
          {stat('events', 'Events', club.events.length, 'Open club events')}
          {stat('requests', 'Pending club requests', pendingRequests, 'Review club submissions')}
          {stat('restarts', 'Restart review', restarts.length, 'Requests you approved')}
          {stat('speakers', 'Speaker requests', pendingSpeakers, 'Review speaker proposals')}
          {stat(
            'reports',
            'Check-ins',
            attendance.reduce((sum, item) => sum + item.count, 0),
            'Open club attendance'
          )}
          <ChatsCard />
        </div>
        <section className="president-todo staff-todo" aria-labelledby="staffTodoTitle">
          <AttentionList
            loaded
            waiting={waiting
              .filter(([, count]) => count > 0)
              .map(([id, count, label, note]) => ({ label, value: String(count), note, open: () => open(id) }))}
          />
        </section>
      </>
    );
  }
  if (panel === 'events') {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const groups = { Upcoming: [], Past: [], 'Date not confirmed': [] };
    club.events.forEach(event => {
      const date = event.date ? new Date(event.date) : new Date(NaN);
      groups[Number.isNaN(date.getTime()) ? 'Date not confirmed' : date >= today ? 'Upcoming' : 'Past'].push(event);
    });
    return Object.entries(groups).map(([title, events]) => (
      <Fragment key={title}>
        <h2>{`${title} events`}</h2>
        {events.length ? (
          events.map((event, index) => (
            <article key={index} className="supervisor-record">
              <h3>{str(event.title)}</h3>
              <small>{`${str(event.date)} ${str(window.formatSiteTime?.(event.time) || event.time)} · ${str(event.location)}`}</small>
              <p>{str(event.description)}</p>
              <a className="secondary-btn" href={`/pages/event.html?club=${club.id}&event=${event.index}`}>
                View event
              </a>
            </article>
          ))
        ) : (
          <Empty>No events in this category.</Empty>
        )}
      </Fragment>
    ));
  }
  if (panel === 'registrations') return <Registrations club={club} ctl={ctl} />;
  if (panel === 'requests') {
    const pending = requests.filter(item => item.status === 'pending_supervisor');
    return (
      <>
        <h2>{`Club requests awaiting review (${pending.length})`}</h2>
        {pending.length ? pending.map(item => <ClubRequest key={item.id} item={item} ctl={ctl} />) : <Empty>Nothing waiting.</Empty>}
      </>
    );
  }
  if (panel === 'restarts')
    return (
      <>
        <h2>Restart review</h2>
        {restarts.length ? (
          restarts.map(item => <ClubRequest key={item.id} item={item} ctl={ctl} isRestart />)
        ) : (
          <Empty>No requests to restart.</Empty>
        )}
      </>
    );
  if (panel === 'speakers')
    return (
      <>
        <h2>External speaker requests</h2>
        {speakers.length ? speakers.map(item => <Speaker key={item.id} item={item} ctl={ctl} />) : <Empty>No speaker requests.</Empty>}
      </>
    );
  return (
    <>
      <h2>Attendance approvals</h2>
      {attendance.length ? (
        attendance.map((item, index) => {
          const { approvalStatus, itemType, attendanceAudience, eventRequestId } = item._id;
          const audience = attendanceAudience === 'all_students' ? 'all_students' : 'members';
          return (
            <article key={index} className="supervisor-record">
              <h3>{str(item.title)}</h3>
              <span className="supervisor-status">{plain(approvalStatus)}</span>
              <p>{`${str(item.date)} · ${plain(itemType)} · ${attendanceAudience === 'all_students' ? 'Open student attendance' : 'Club member attendance'} · ${item.count} check-ins`}</p>
              <SheetButton index={index} onClick={() => openSheet(item, false)} />
              <AddedPeople item={item} reload={ctl.loadClub} ctl={ctl} />
              {approvalStatus === 'pending_supervisor' && (
                <AttendanceDecision
                  waiting={waitingIn(item)}
                  label="Review feedback"
                  ctl={ctl}
                  dataProps={{
                    'data-attendance-type': itemType,
                    'data-attendance-id': eventRequestId,
                    'data-attendance-audience': audience
                  }}
                  path={clubId =>
                    `/api/supervisor/clubs/${clubId}/attendance/${itemType}/${eventRequestId}/decision?audience=${encodeURIComponent(audience)}`
                  }
                />
              )}
            </article>
          );
        })
      ) : (
        <Empty>No attendance reports.</Empty>
      )}
    </>
  );
}

function Detail({ label, value, wide = false }) {
  return (
    <section className={`detail-item supervisor-request-detail-item${wide ? ' detail-wide' : ''}`}>
      <h3>{label}</h3>
      <p>{value}</p>
    </section>
  );
}
// [label, value, wide]: the short facts, then the long texts, then what is empty in one line.
function RequestDetails({ item }) {
  const rows = [
    ['Club', item.clubName],
    ['Type', TYPES[item.type] || item.type],
    ['Status', plain(item.status)]
  ];
  if (item.type === 'booth')
    rows.push(
      ['Booth name', item.boothName || item.title],
      ['Purpose', item.boothPurpose, true],
      ['Description', item.boothDescription || item.description, true],
      ['Preferred location', item.boothLocation || item.location],
      ['Size', item.boothSize],
      ['Required equipment', item.boothEquipment, true],
      ['Setup date', readableDate(item.boothSetupDate)],
      ['Opening date', readableDate(item.boothOpenDate || item.date)],
      ['Closing date', readableDate(item.boothCloseDate)],
      ['Contact person', item.boothContact],
      ['Additional notes', item.boothNotes, true]
    );
  else if (item.type === 'sponsor')
    rows.push(
      ['Sponsor name', item.sponsorName || item.title],
      ['Company', item.sponsorCompany],
      ['Contact person', item.sponsorContact],
      ['Email', item.sponsorEmail],
      ['Phone', item.sponsorPhone],
      ['Sponsorship type', item.sponsorType],
      ['Amount / value', item.sponsorAmount],
      ['Benefits', item.sponsorBenefits, true],
      ['Description', item.sponsorDescription || item.description, true],
      ['Additional notes', item.sponsorNotes, true]
    );
  else
    rows.push(
      ['Date', readableDate(item.date)],
      ['Time', window.formatSiteTime?.(item.time) || item.time],
      ['Location', item.location],
      ['Budget', item.budget],
      ['Description', item.description, true]
    );
  const other = item.type !== 'booth' && item.type !== 'sponsor';
  const permits = other && item.type === 'entry_permit' && Array.isArray(item.permitItems) && item.permitItems.length > 0;
  const after = [];
  if (other && item.type === 'event') {
    after.push(
      [
        'Student registration',
        item.registrationEnabled === true ? 'Open' : item.registrationEnabled === false ? 'Not enabled' : 'Not specified'
      ],
      ['Attendance tracking', item.attendanceEnabled === true ? 'Enabled' : 'Not enabled']
    );
    if (item.registrationEnabled || item.attendanceEnabled)
      after.push([
        'Attendance audience',
        item.attendanceAudience === 'members'
          ? 'Club members only'
          : item.attendanceAudience === 'all_students'
            ? 'All university students'
            : 'Not specified'
      ]);
  }
  if (other && item.type === 'feed') after.push(['Post title', item.title]);
  if (item.clubNotice) after.push(['Latest club update', window.MiuUI.facultyAdvisorText(item.clubNotice), true]);
  const facts = [...rows, ...after],
    filled = facts.filter(([, value]) => !isEmpty(value) && value !== item.title).sort((a, b) => Boolean(a[2]) - Boolean(b[2]));
  return (
    <>
      {filled.map(([label, value, wide]) => (
        <Detail key={label} label={label} value={value} wide={wide} />
      ))}
      {permits && (
        <section className="detail-item detail-wide supervisor-request-detail-item">
          <h3>People and items requested</h3>
          <ul>
            {item.permitItems.map((permit, index) => (
              <li key={index}>{`${permit.quantity || ''} · ${permit.number || ''} · ${permit.details || ''}`}</li>
            ))}
          </ul>
        </section>
      )}
      <NotFilledIn labels={facts.filter(([, value]) => isEmpty(value)).map(([label]) => label)} />
      {item.image && (
        <section className="detail-item detail-wide supervisor-request-detail-item">
          <h3>Attachment</h3>
          <FeedMedia source={item.image} title={item.title} className="feed-review-media" />
        </section>
      )}
    </>
  );
}

const HISTORY_ROLES = { ...ROLE_NAMES, club: 'Club', system: 'Workflow' };
const HISTORY_ACTIONS = {
  submitted: 'Submitted',
  resubmitted: 'Resubmitted',
  restarted_review: 'Restarted review',
  sent_back: 'Sent back',
  return_asked: 'Asked to return the request',
  return_declined: 'Return declined',
  approve: 'Approved',
  reject: 'Rejected',
  request_edit: 'Requested changes',
  comment: 'Comment',
  deleted: 'Deleted',
  returned_to_pr: 'Returned to Public Relations',
  returned_to_english: 'Returned to English Department',
  returned_to_security: 'Returned to Security Office'
};
function RequestHistory({ item }) {
  const events = Array.isArray(item.workflowHistory) ? [...item.workflowHistory] : [];
  if (!events.length && item.submittedAt) {
    events.push({ role: 'club', action: 'submitted', fromStatus: 'draft', toStatus: item.status, createdAt: item.submittedAt });
    for (const comment of item.commentHistory || [])
      events.push({ role: comment.role, action: 'comment', comment: comment.text, createdAt: comment.createdAt });
    if (item.updatedAt && item.updatedAt !== item.submittedAt)
      events.push({ role: 'system', action: `Current status: ${item.status}`, toStatus: item.status, createdAt: item.updatedAt });
  }
  events.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  if (!events.length) return <p className="supervisor-history-empty">No history yet.</p>;
  return (
    <div className="supervisor-history-timeline">
      {events.map((entry, index) => {
        const role = HISTORY_ROLES[entry.role] || entry.role || 'Workflow';
        const action = HISTORY_ACTIONS[entry.action] || plain(entry.action || 'Workflow');
        const moment = entry.createdAt ? new Date(entry.createdAt) : null;
        const valid = moment && !Number.isNaN(moment.getTime());
        const actor = entry.actorEmail || (entry.role === 'club' ? 'Club account (legacy record)' : `${role} (legacy record)`);
        return (
          <article key={index} className="supervisor-history-entry">
            <h4>{`${role} · ${action}`}</h4>
            {(entry.fromStatus || entry.toStatus) && (
              <p>
                <strong>Status:</strong>
                {` ${entry.fromStatus ? plain(entry.fromStatus) : '—'} → ${entry.toStatus ? plain(entry.toStatus) : '—'}`}
              </p>
            )}
            {entry.comment && (
              <p>
                <strong>Comment:</strong>
                {' ' + entry.comment}
              </p>
            )}
            <p>
              <strong>User:</strong>
              {' ' + actor}
            </p>
            <p>
              <strong>Date:</strong>
              {` ${valid ? moment.toLocaleDateString('en-GB') : 'Not recorded'} · `}
              <strong>Time:</strong>
              {' ' + (valid ? window.formatSiteTime?.(moment) || moment.toLocaleTimeString() : 'Not recorded')}
            </p>
          </article>
        );
      })}
    </div>
  );
}

function DialogActions({ item, comment, ctl }) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const formRef = useRef(null);
  const workflow = workflowOf(item);
  useEffect(() => {
    // "Request changes" from a card: carry its comment over and go to the field list.
    if (comment === null || !formRef.current) return;
    formRef.current.elements.comment.value = comment;
    formRef.current.querySelector('input[name="fields"]')?.focus();
  }, []);
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget,
      action = submitter(event),
      text = form.elements.comment.value.trim(),
      fields = checkedFields(form);
    if (action !== 'approve' && !text) {
      setStatus('Provide feedback before rejecting or requesting changes.');
      form.elements.comment.focus();
      return;
    }
    if (action === 'request_edit' && workflow && !fields.length) {
      setStatus('Select at least one field to correct.');
      return;
    }
    setBusy(true);
    const clubId = ctl.data().club.id,
      managed = Boolean(workflow);
    try {
      await ctl.api(
        managed
          ? `/api/workflow/requests/content/${encodeURIComponent(item.id)}/decision`
          : `/api/supervisor/clubs/${clubId}/decisions/content/${encodeURIComponent(item.id)}`,
        json({
          action: managed && action === 'request_edit' ? 'request_changes' : action,
          comment: text,
          ...(managed ? { revision: Number(workflow.revision), fields } : {})
        })
      );
      el('supervisorRequestDialog').close();
      if (ctl.data()?.club.id === clubId) await ctl.loadClub();
    } catch (error) {
      setStatus(error.message);
      setBusy(false);
    }
  }
  return (
    <>
      <section className="supervisor-details-review">
        <button
          className="secondary-btn"
          type="button"
          data-toggle-review-history=""
          aria-expanded={String(historyOpen)}
          onClick={() => setHistoryOpen(open => !open)}
        >
          {historyOpen ? 'Hide review history' : 'Review all edits'}
        </button>
        <div className="detail-grid supervisor-history-panel" data-review-history-panel="" hidden={!historyOpen}>
          <section className="detail-item detail-wide">
            <h3>Review history</h3>
            <RequestHistory item={item} />
          </section>
          <section className="detail-item detail-wide">
            <h3>My review note</h3>
            <ReviewForm type="content" id={item.id} ctl={ctl} />
          </section>
        </div>
      </section>
      {item.status === 'pending_supervisor' && (
        <form
          ref={formRef}
          className="supervisor-dialog-review"
          data-modal-decision-id={str(item.id)}
          data-workflow-revision={workflow ? str(workflow.revision) : undefined}
          onSubmit={submit}
        >
          <section className="detail-item detail-wide">
            <h3>Review comment</h3>
            <textarea name="comment" maxLength="2000" placeholder="Required for changes or rejection"></textarea>
          </section>
          <WorkflowFields workflow={workflow} />
          <div className="dialog-actions">
            <DecisionButtons workflow={workflow} disabled={busy} />
          </div>
          <span role="status" aria-live="polite">
            {status}
          </span>
        </form>
      )}
    </>
  );
}

function RequestDialog({ open, ctl }) {
  useEffect(() => {
    const dialog = el('supervisorRequestDialog');
    if (open && !dialog.open) dialog.showModal();
  }, [open]);
  const item = open?.item;
  return (
    <div className="request-dialog-inner">
      <div className="request-dialog-close-rail">
        <button
          type="button"
          className="request-dialog-close"
          data-close-supervisor-request=""
          aria-label="Close request details"
          onClick={() => el('supervisorRequestDialog').close()}
        >
          ×
        </button>
      </div>
      <div className="request-details-hero">
        <div className="request-detail-image-wrap">
          <img
            id="supervisorRequestDetailImage"
            className="request-detail-image"
            alt={item ? `${item.clubName || 'Club'} logo` : 'Club logo'}
            src={item ? item.clubImage || MIU_SEAL : undefined}
          />
        </div>
        <div className="request-dialog-head request-details-head">
          <div>
            <div className="committee-label">REQUEST DETAILS</div>
            <h2 id="supervisorRequestDetailTitle">{item ? item.title || 'Untitled request' : ''}</h2>
          </div>
        </div>
      </div>
      <div className="request-dialog-scroll">
        <div id="supervisorRequestDetails" className="detail-grid supervisor-request-detail-grid">
          {item && <RequestDetails key={open.key} item={item} />}
        </div>
        <div id="supervisorRequestDialogActions">
          {item && <DialogActions key={open.key} item={item} comment={open.comment} ctl={ctl} />}
        </div>
      </div>
    </div>
  );
}

export function App() {
  const [shown, setShown] = useState(null); // { panel, key }: what #supervisorContent shows (null = empty)
  const [dialog, setDialog] = useState(null); // { item, comment, key }
  const s = useRef(null);
  if (!s.current)
    s.current = {
      api: window.MiuUI.createJsonClient({
        defaults: { credentials: 'same-origin', cache: 'no-store' },
        fallbackMessage: 'Could not load Faculty Advisor data.',
        tolerateInvalidJson: false,
        includeStatus: false
      }),
      url: new URL(window.location.href),
      clubId: null,
      data: null,
      miuReviews: [],
      panel: 'overview',
      revision: 0,
      clubLoadedAt: 0,
      miuLoadedAt: 0,
      key: 0,
      dialogs: 0
    };
  const st = s.current;
  const content = () => el('supervisorContent');
  const feedback = text => {
    el('supervisorFeedback').textContent = text;
  };
  const busy = value => content().setAttribute('aria-busy', String(value));
  // The members list refreshes itself, so it stays as it is (search, open form) when the club's data loads again.
  const show = panel => setShown({ panel, key: panel === 'members' ? panel : ++st.key });
  const panelsVisible = () => {
    el('deanSpeakerInvitePanel').hidden = st.panel !== 'speakers';
    content().hidden = false;
  };

  function render() {
    panelsVisible();
    // MIU attendance has its own data (the old code drew the club's attendance here when a club load finished).
    if (st.panel === 'miuAttendance') {
      show('miuAttendance');
      return;
    }
    const data = st.data;
    if (!data) return;
    const waiting = list =>
      list.filter(item => item.status === 'pending_supervisor').map(item => `${data.club.id}:${item.id}:${item.updatedAt || item.status}`);
    window.dashboardUnread?.update('requests', waiting(data.requests));
    window.dashboardUnread?.update('speakerRequests', waiting(data.speakers));
    window.dashboardUnread?.update(
      'addedPeople',
      data.attendance
        .filter(item => item._id.approvalStatus === 'pending_supervisor')
        .flatMap(item =>
          addedTo(item)
            .filter(person => !person.decision)
            .map(person => person.id)
        )
    );
    el('supervisorTitle').textContent = data.club.name;
    show(st.panel);
  }
  async function loadMiuAttendance(force = false, quiet = false) {
    if (!force && st.miuLoadedAt && Date.now() - st.miuLoadedAt < FRESH_MS) {
      if (st.panel === 'miuAttendance') show('miuAttendance');
      if (!quiet) {
        busy(false);
        feedback('');
      }
      return;
    }
    const hadData = st.miuLoadedAt > 0;
    if (!quiet) {
      busy(true);
      feedback(hadData ? 'Refreshing attendance in the background…' : 'Loading MIU event attendance…');
    }
    try {
      const result = await st.api('/api/supervisor/miu-attendance');
      st.miuReviews = result.reviews || [];
      st.miuLoadedAt = Date.now();
      window.dashboardUnread?.update(
        'miuAttendance',
        st.miuReviews.map(item => `${item.eventRequestId}:${item.attendanceAudience}:${item.eventDate}`)
      );
      if (st.panel === 'miuAttendance') show('miuAttendance');
      else if (st.panel === 'overview' && st.data) show('overview'); // its "Needs your attention" list counts these
      if (!quiet) feedback('');
    } catch (error) {
      if (!quiet) feedback(hadData ? `Showing the last loaded attendance. ${error.message}` : error.message);
    } finally {
      if (!quiet) busy(false);
    }
  }
  async function loadClub(force = true) {
    const sameClub = st.data && st.data.club.id === st.clubId;
    if (!force && sameClub && st.clubLoadedAt && Date.now() - st.clubLoadedAt < FRESH_MS) {
      render();
      return;
    }
    const current = ++st.revision;
    const hadData = Boolean(sameClub);
    if (!hadData) {
      st.data = null;
      st.clubLoadedAt = 0;
      setShown(null);
    }
    busy(true);
    feedback(hadData ? 'Refreshing club information in the background…' : 'Loading club information…');
    try {
      const result = await st.api(`/api/supervisor/clubs/${encodeURIComponent(st.clubId)}`);
      if (current !== st.revision) return;
      st.data = result;
      st.clubLoadedAt = Date.now();
      render();
      feedback('');
    } catch (error) {
      if (current === st.revision) feedback(hadData ? `Showing the last loaded club information. ${error.message}` : error.message);
    } finally {
      if (current === st.revision) busy(false);
    }
  }
  async function initialize() {
    try {
      const requestedClub = st.url.searchParams.get('club');
      const result = await st.api(
        '/api/supervisor/clubs' + (requestedClub === null ? '' : '?' + new URLSearchParams({ club: requestedClub }))
      );
      if (!result.clubs.length) {
        feedback('No club dashboard is available for this account.');
        busy(false);
        return;
      }
      st.clubId = result.clubs[0].id;
      st.url.searchParams.set('club', st.clubId);
      if (window.location.href !== st.url.href) {
        window.history.replaceState(window.history.state, '', st.url);
        void window.refreshHeaderAccountState?.();
      }
      await loadClub();
      void loadMiuAttendance(false, true);
    } catch (error) {
      feedback(error.message);
      busy(false);
    }
  }
  function selectPanel(next) {
    st.panel = next;
    try {
      localStorage.setItem('miu-dashboard-panel:supervisor', next);
    } catch {}
    panelsVisible();
    document.querySelectorAll('[data-panel]').forEach(item => {
      const active = item.dataset.panel === next;
      item.classList.toggle('is-active', active);
      if (active) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    });
    const unreadSection = { requests: 'requests', speakers: 'speakerRequests', miuAttendance: 'miuAttendance', reports: 'addedPeople' }[
      next
    ];
    if (unreadSection) window.dashboardUnread?.activate(unreadSection);
    if (next === 'miuAttendance') void loadMiuAttendance();
    else if (Date.now() - st.clubLoadedAt >= FRESH_MS) void loadClub(false);
    else render();
  }
  const ctl = {
    api: st.api,
    data: () => st.data,
    miuReviews: () => st.miuReviews,
    feedback,
    loadClub,
    selectPanel,
    reloadMiuAttendance: () => {
      st.miuLoadedAt = 0;
      return loadMiuAttendance(true);
    },
    openDetails: (item, comment = null) => {
      if (item) setDialog({ item, comment, key: ++st.dialogs });
    }
  };

  useEffect(() => {
    const buttons = [...document.querySelectorAll('.committee-sidebar [data-panel]')];
    const onClick = event => selectPanel(event.currentTarget.dataset.panel);
    buttons.forEach(button => button.addEventListener('click', onClick));
    const onRefresh = () => {
      if (st.panel === 'miuAttendance') return loadMiuAttendance(true);
      if (st.panel === 'registrations' && st.data) {
        render();
        return;
      }
      return st.clubId === null ? initialize() : loadClub(true);
    };
    window.addEventListener('dashboard:refresh', onRefresh);
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (st.panel === 'miuAttendance') void loadMiuAttendance();
      else void loadClub(false);
    };
    document.addEventListener('visibilitychange', onVisible);
    const startup = initialize().then(() => {
      // A notification opens its own page.
      const asked = st.url.searchParams.get('panel');
      if (asked && buttons.some(b => b.dataset.panel === asked)) {
        st.url.searchParams.delete('panel');
        window.history.replaceState(window.history.state, '', st.url);
        selectPanel(asked);
        return;
      }
      const navEntry = window.performance?.getEntriesByType?.('navigation')?.[0];
      const isReload = ['reload', 'back_forward'].includes(navEntry?.type) || (!navEntry && window.performance?.navigation?.type === 1);
      if (!isReload) return;
      let savedPanel = '';
      try {
        savedPanel = localStorage.getItem('miu-dashboard-panel:supervisor') || '';
      } catch {}
      if (savedPanel === 'speakerInvite') {
        savedPanel = 'speakers';
        el('deanSpeakerInvitePanel').open = true;
      }
      if (savedPanel && savedPanel !== 'overview' && buttons.some(b => b.dataset.panel === savedPanel)) {
        selectPanel(savedPanel);
      }
    });
    window.siteStartup?.track(startup);
    return () => {
      buttons.forEach(button => button.removeEventListener('click', onClick));
      window.removeEventListener('dashboard:refresh', onRefresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  return (
    <>
      {createPortal(shown && <PanelContent key={shown.key} panel={shown.panel} ctl={ctl} />, content())}
      {createPortal(
        <SpeakerInvitations base="/api/supervisor/speaker-invites" setupClassName="speaker-form-actions speaker-invite-setup-actions" />,
        el('supervisorSpeakerLinkContent')
      )}
      {createPortal(<RequestDialog open={dialog} ctl={ctl} />, el('supervisorRequestDialog'))}
      <DetailsPrompt />
    </>
  );
}
