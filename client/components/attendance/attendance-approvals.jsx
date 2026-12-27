// "Attendance approvals" panel of the PR, SSO and Dean dashboards (React port of attendance-approval-workflow.js):
// complete check-in lists waiting for this reviewer, approved, rejected or noted as a whole. PR and SSO can
// also add or remove people while the list waits for them; the Dean can until SSO approves it. Approval is PR -> SSO;
// SSO's approval is final.
// The panel (#attendanceReviewDialog: title, Refresh, close, message line) stays server-rendered because
// the dashboard sidebar component turns it into an inline panel; React draws the cards into [data-attendance-review-list].
import { Fragment, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ClubAvatar } from './committee-attendance.jsx';
import { whenReady } from '../../lib/when-ready.js';
import { api, plural } from '../../lib/helpers.js';
import { arrival, checkoutLine } from '../../lib/checkout-label.js';
import { confirmAction } from '../shared/site-dialog.jsx';

const FRESH_MS = 25_000;
const $ = selector => document.querySelector(selector);
const attendees = count => `${count} attendee${count === 1 ? '' : 's'}`;
const longDate = value => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : date.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short', hour12: true });
};
const reviewKeys = data =>
  (Array.isArray(data.reviews) ? data.reviews : []).map(review => {
    const latest = review.records?.reduce((value, person) => Math.max(value, new Date(person.attendedAt || 0).getTime() || 0), 0) || 0;
    return `${data.stage}:${review.clubId}:${review.itemType}:${review.eventRequestId}:${review.attendanceAudience || 'members'}:${latest}`;
  });
const request = (url, options) => api(url, options, 'Could not load attendance reviews.');

// PR and SSO edit a list while it waits for them; the Dean sees and edits every list SSO has not approved
// yet, but never approves (SSO approval is final).
const EDIT_STAGES = ['pending_pr', 'pending_sso', 'pending_dean'];
const DEAN_VIEW = 'pending_dean';
const STATUS = {
  pending_supervisor: 'Waiting for Faculty Advisor',
  pending_pr: 'Waiting for Public Relations',
  pending_sso: 'Waiting for Student Support Office',
  approved: 'Student Support Office approved',
  rejected: 'Rejected'
};
const reviewUrl = (review, path) => {
  const part = value => encodeURIComponent(String(value));
  return `/api/committee/attendance-reviews/${part(review.clubId)}/${part(review.itemType)}/${part(review.eventRequestId)}/${path}?audience=${part(review.attendanceAudience || 'members')}`;
};

function people(records, onRemove) {
  const list = document.createElement('div');
  list.className = 'attendance-review-people';
  if (!records.length) list.textContent = 'No attendees recorded.';
  records.forEach(person => {
    const row = document.createElement('div');
    row.className = 'attendance-review-person';
    const line = (tag, text) => {
      const node = document.createElement(tag);
      node.textContent = text;
      return node;
    };
    const membership =
      person.membershipStatus === 'member' ? `Member · ${(person.memberClubNames || []).join(', ') || 'club membership'}` : 'Non-member';
    row.append(
      line('strong', person.name || 'Student'),
      line('small', person.email || 'No email'),
      line('small', window.MiuUI.attendanceEventRoleLabel(person)),
      ...(person.membershipStatus ? [line('small', membership)] : []),
      line('small', person.note ? `Note: ${person.note}` : 'No note'),
      line('small', `${arrival(person)}: ${longDate(person.attendedAt)}`),
      ...(checkoutLine(person) ? [line('small', checkoutLine(person))] : [])
    );
    if (onRemove) {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'attendance-review-reject';
      remove.textContent = 'Remove';
      remove.setAttribute('aria-label', `Remove ${person.name || person.email} from this list`);
      remove.addEventListener('click', () => onRemove(person, row, remove));
      row.append(remove);
    }
    list.append(row);
  });
  return list;
}

function ReviewCard({ review, stage, decide, edit }) {
  const [busy, setBusy] = useState(false);
  const noteRef = useRef(null);
  const emailRef = useRef(null);
  const editable = EDIT_STAGES.includes(stage);
  const title = review.eventTitle || 'Untitled activity';
  const act = action => decide(review, action, noteRef.current, setBusy);
  return (
    <article className="attendance-review-card">
      <div className="attendance-review-heading">
        <ClubAvatar
          className="attendance-review-club-avatar"
          image={review.clubImage}
          name={review.clubName || 'C'}
          alt={`${review.clubName || 'Club'} logo`}
        />
        <div className="attendance-review-heading-copy">
          <h3>{`${review.itemType === 'booth' ? 'Booth' : 'Event'} · ${title}`}</h3>
          <p className="attendance-review-meta">
            {[
              review.clubName,
              review.attendanceAudience === 'all_students' ? 'Open student attendance' : 'Club member attendance',
              review.eventDate,
              window.formatSiteTime(review.eventTime),
              attendees(review.records.length)
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {stage === 'pending_pr' && <span className="attendance-review-processing">Processing · Public Relations review</span>}
          {stage === DEAN_VIEW && (
            <span className="attendance-review-processing">{STATUS[review.status] || 'Waiting for Public Relations'}</span>
          )}
        </div>
      </div>
      <div className="attendance-review-notes">
        {(review.notes || []).map((entry, index) => (
          <p
            key={index}
          >{`${(window.MiuUI?.plainWords(entry.role || 'Reviewer') || 'Reviewer').toUpperCase()} ${entry.action === 'rejected' ? 'rejected with note' : entry.action === 'approved' ? 'approval note' : 'note'}: ${entry.text}`}</p>
        ))}
      </div>
      <button
        type="button"
        className="attendance-review-sheet"
        aria-haspopup="dialog"
        onClick={() =>
          window.MiuUI.openListDialog(
            'Attendance sheet',
            title,
            people(review.records, editable ? (person, row, button) => edit.remove(review, person, row, button) : null)
          )
        }
      >{`View attendance sheet · ${attendees(review.records.length)}`}</button>
      {stage !== DEAN_VIEW && (
        <div className="attendance-review-card-actions">
          <textarea
            ref={noteRef}
            className="attendance-review-note-field"
            maxLength={500}
            rows={2}
            placeholder="Note or rejection reason"
            aria-label={`Note for ${review.eventTitle || 'this activity'}`}
          ></textarea>
          <button type="button" className="attendance-review-approve" disabled={busy} onClick={() => act('approve')}>
            {stage === 'pending_sso' ? 'Approve all (final)' : 'Approve all and forward'}
          </button>
          <button type="button" className="attendance-review-reject" disabled={busy} onClick={() => act('reject')}>
            Reject
          </button>
          <button type="button" className="attendance-review-note" disabled={busy} onClick={() => act('note')}>
            Save note
          </button>
        </div>
      )}
      {editable && (
        <form
          className="attendance-review-card-actions attendance-review-add"
          onSubmit={event => {
            event.preventDefault();
            edit.add(review, emailRef.current, setBusy);
          }}
        >
          <input
            ref={emailRef}
            className="attendance-review-note-field"
            type="email"
            required
            maxLength={254}
            placeholder="Student MIU email"
            aria-label={`Student email to add to ${title}`}
          />
          <button type="submit" className="attendance-review-note" disabled={busy}>
            Add person
          </button>
        </form>
      )}
    </article>
  );
}

export function AttendanceApprovals() {
  const list = $('[data-attendance-review-list]');
  const dialog = document.getElementById('attendanceReviewDialog');
  const message = $('[data-attendance-review-message]');
  const [shown, setShown] = useState(null); // { reviews, stage, key }: each load redraws the cards
  const s = useRef({ loading: false, authorized: false, cached: null, loadedAt: 0, loads: 0 }).current;
  const say = (text, error) => {
    message.textContent = text;
    if (error !== undefined) message.classList.toggle('is-error', error);
  };

  async function loadReviews() {
    if (!dialog.open || s.loading) return;
    s.loading = true;
    window.dashboardSync?.report('attendanceApprovals', 'loading');
    try {
      const data = s.cached && Date.now() - s.loadedAt < FRESH_MS ? s.cached : await request('/api/committee/attendance-reviews');
      s.cached = data;
      s.loadedAt = Date.now();
      if (!Array.isArray(data.reviews)) throw new Error('Unexpected attendance reviews response.');
      setShown({ reviews: data.reviews, stage: data.stage, key: ++s.loads });
      window.dashboardUnread?.update('attendanceApprovals', reviewKeys(data));
      window.dashboardSync?.report('attendanceApprovals', 'success');
      say('', false);
    } catch (error) {
      window.dashboardSync?.report('attendanceApprovals', 'error', error.message);
      say(error.message, true);
    } finally {
      s.loading = false;
    }
  }
  async function decide(review, action, noteField, setBusy) {
    const note = noteField.value.trim();
    if (['note', 'reject'].includes(action) && !note) {
      say(action === 'reject' ? 'Add a short reason before rejecting this attendance list.' : 'Write a note before saving it.', true);
      noteField.focus();
      return;
    }
    setBusy(true);
    say(
      action === 'approve'
        ? 'Approving the full attendance list…'
        : action === 'reject'
          ? 'Rejecting the full attendance list…'
          : 'Saving your note…',
      false
    );
    const part = value => encodeURIComponent(String(value));
    try {
      const data = await request(
        `/api/committee/attendance-reviews/${part(review.clubId)}/${part(review.itemType)}/${part(review.eventRequestId)}/approve?audience=${part(review.attendanceAudience || 'members')}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, ...(note ? { note } : {}) })
        }
      );
      if (
        data?.action !== action ||
        !Number.isSafeInteger(data.recordsUpdated) ||
        data.recordsUpdated < 1 ||
        (action === 'approve' && !['sso', 'complete'].includes(data.nextStage))
      ) {
        throw new Error('Could not confirm the attendance review was saved.');
      }
      s.cached = null;
      s.loadedAt = 0;
      const confirmation =
        action === 'note'
          ? `Note saved for all ${plural(data.recordsUpdated, 'attendance record')}.`
          : action === 'reject'
            ? `Rejected ${plural(data.recordsUpdated, 'attendance record')} for this activity.`
            : data.nextStage === 'complete'
              ? `Final approval saved for ${plural(data.recordsUpdated, 'attendance record')}.`
              : `Approved all ${plural(data.recordsUpdated, 'attendance record')}. Sent to ${data.nextStage.toUpperCase()} for review.`;
      if (note) noteField.value = '';
      await loadReviews();
      say(confirmation);
    } catch (error) {
      setBusy(false);
      say(error.message, true);
    }
  }
  // Add or remove one person, then reload the cards (counts and sheets change).
  const edit = {
    async add(review, field, setBusy) {
      const email = field.value.trim().toLowerCase();
      if (!email) {
        field.focus();
        return;
      }
      setBusy(true);
      say('Adding the student to the list…', false);
      try {
        const data = await request(reviewUrl(review, 'people'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email })
        });
        field.value = '';
        s.cached = null;
        s.loadedAt = 0;
        await loadReviews();
        say(data.message || 'Added.', false);
      } catch (error) {
        say(error.message, true);
      } finally {
        setBusy(false);
      }
    },
    async remove(review, person, row, button) {
      if (!(await confirmAction(`Remove ${person.name || person.email} from this attendance list? This cannot be undone.`))) return;
      button.disabled = true;
      say('Removing the student from the list…', false);
      try {
        const data = await request(reviewUrl(review, 'people/remove'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: person.email })
        });
        row.remove();
        s.cached = null;
        s.loadedAt = 0;
        await loadReviews();
        say(data.message || 'Removed.', false);
      } catch (error) {
        button.disabled = false;
        say(error.message, true);
      }
    }
  };
  async function refreshBadge() {
    if (!s.authorized) {
      window.dashboardSync?.report('attendanceApprovals', 'error', 'sign in required');
      return;
    }
    window.dashboardSync?.report('attendanceApprovals', 'loading');
    try {
      const data = await request('/api/committee/attendance-reviews');
      if (!Array.isArray(data.reviews)) throw new Error('Unexpected attendance reviews response.');
      s.cached = data;
      s.loadedAt = Date.now();
      window.dashboardUnread?.update('attendanceApprovals', reviewKeys(data));
      window.dashboardSync?.report('attendanceApprovals', 'success');
    } catch (error) {
      window.dashboardSync?.report('attendanceApprovals', 'error', error.message);
    }
  }

  useEffect(() => {
    const openButton = document.getElementById('openAttendanceReviewBtn');
    const refresh = $('[data-refresh-attendance-reviews]');
    const close = $('[data-close-attendance-reviews]');
    const overview = document.getElementById('overviewReviewsBtn');
    const onOpen = () => {
      window.dashboardUnread?.activate('attendanceApprovals');
      window.dashboardPanels?.show('attendanceReviewDialog');
      if (s.authorized) loadReviews();
      else
        say(
          'Sign in with an authorized Public Relations, Student Support Office, or Dean of Student Life account to review attendance.',
          true
        );
    };
    const onRefresh = () => {
      s.cached = null;
      s.loadedAt = 0;
      loadReviews();
    };
    const onDashboardRefresh = () => {
      s.cached = null;
      s.loadedAt = 0;
      if (dialog?.open) loadReviews();
      else refreshBadge();
    };
    const onOverview = () => openButton.click();
    const onClose = () => window.dashboardPanels?.showOverview();
    const onVisible = () => {
      if (document.visibilityState === 'visible' && s.authorized && !dialog.open) refreshBadge();
    };
    openButton.addEventListener('click', onOpen);
    refresh?.addEventListener('click', onRefresh);
    overview?.addEventListener('click', onOverview);
    close?.addEventListener('click', onClose);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('dashboard:refresh', onDashboardRefresh);
    let timer = 0;
    whenReady(() =>
      request('/api/club-auth/session', { siteStartupNonBlocking: true })
        .then(session => {
          s.authorized = Boolean(session.authenticated && ['pr', 'sso', 'dean'].includes(session.club?.role));
          if (s.authorized && window.siteStartup?.afterStartup) window.siteStartup.afterStartup(refreshBadge);
          else refreshBadge();
          timer = window.setInterval(() => {
            if (document.visibilityState === 'visible' && !dialog.open) refreshBadge();
          }, 30000);
        })
        .catch(error => {
          window.dashboardSync?.report('attendanceApprovals', 'error', error.message);
          say(error.message, true);
        })
    );
    return () => {
      openButton.removeEventListener('click', onOpen);
      refresh?.removeEventListener('click', onRefresh);
      overview?.removeEventListener('click', onOverview);
      close?.removeEventListener('click', onClose);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('dashboard:refresh', onDashboardRefresh);
      window.clearInterval(timer);
    };
  }, []);

  if (!list || !shown) return null;
  return createPortal(
    shown.reviews.length ? (
      <Fragment key={shown.key}>
        {shown.reviews.map((review, index) => (
          <ReviewCard key={index} review={review} stage={shown.stage} decide={decide} edit={edit} />
        ))}
      </Fragment>
    ) : (
      <p className="attendance-review-message">{shown.stage === DEAN_VIEW ? 'No attendance lists waiting.' : 'Nothing waiting for you.'}</p>
    ),
    list
  );
}

// The frame this file fills, rendered on the server by the dashboards.
export function AttendanceReviewDialog({ label = 'ATTENDANCE WORKFLOW', title, note }) {
  return (
    <dialog id="attendanceReviewDialog" className="attendance-review-dialog" aria-labelledby="attendanceReviewTitle">
      <section className="attendance-review-panel">
        <header>
          <div>
            <span className="committee-label">{label}</span>
            <h2 id="attendanceReviewTitle">{title}</h2>
            <p>{note}</p>
          </div>
        </header>
        <p data-attendance-review-message="" role="status" aria-live="polite"></p>
        <div data-attendance-review-list=""></div>
      </section>
    </dialog>
  );
}
