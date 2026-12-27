// "All attendance history" panel of the PR, SSO and Dean dashboards (React port of committee-attendance.js).
// The panel markup (#committeeAttendanceDialog: search, Refresh, feedback line, list) stays server-rendered,
// because the dashboard sidebar component moves it into the dashboard content when the page loads; React draws the
// activity cards into #committeeAttendanceRecords.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { whenReady } from '../../lib/when-ready.js';
import { arrival, checkoutLine } from '../../lib/checkout-label.js';
import { cairoToday, plural } from '../../lib/helpers.js';

const LABELS = {
  pending_pr: 'Waiting for Public Relations',
  pending_sso: 'Waiting for Student Support Office',
  approved: 'Student Support Office approved',
  rejected: 'Rejected'
};
const STAGES = { pr: 'pending_pr', sso: 'pending_sso' };
const FRESH_MS = 25_000;
// Run after the page's deferred scripts (the dashboard sidebar component defines dashboardPanels / dashboardUnread / dashboardSync).
export const formatDateTime = value => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('en-US', { dateStyle: 'short', timeStyle: 'short', hour12: true });
};
export function activityEnded(value) {
  const text = String(value || '').trim();
  if (!text) return true;
  const iso = text.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1] < cairoToday();
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return false;
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(parsed) < cairoToday();
}
const audienceOf = record => (record.attendanceAudience === 'all_students' ? 'all_students' : 'members');

// One card per club activity (and audience), newest first, with the reviewers' notes.
export function makeGroups(records) {
  const groups = new Map();
  records.forEach(record => {
    const key = `${record.clubId}:${record.itemType || 'event'}:${record.eventRequestId}:${audienceOf(record)}`;
    if (!groups.has(key))
      groups.set(key, {
        key,
        clubId: record.clubId,
        clubName: record.clubName || `Club ${record.clubId}`,
        clubImage: record.clubImage || '',
        itemType: record.itemType === 'booth' ? 'booth' : 'event',
        eventRequestId: record.eventRequestId,
        attendanceAudience: audienceOf(record),
        eventTitle: record.eventTitle || 'Untitled activity',
        eventDate: record.eventDate || '',
        eventTime: record.eventTime || '',
        attendanceEnded: false,
        records: [],
        notes: []
      });
    const group = groups.get(key);
    group.attendanceEnded ||= record.attendanceEnded === true;
    group.records.push(record);
    (record.approvalHistory || [])
      .filter(entry => entry.note)
      .forEach(entry => {
        const note = {
          role: entry.role,
          action: entry.action,
          text: entry.note,
          email: entry.email || '',
          createdAt: entry.createdAt || record.attendedAt
        };
        const identity = saved => `${saved.role}:${saved.action}:${saved.email}:${new Date(saved.createdAt).getTime()}:${saved.text}`;
        if (!group.notes.some(saved => identity(saved) === identity(note))) group.notes.push(note);
      });
  });
  return [...groups.values()].sort(
    (left, right) =>
      String(right.eventDate).localeCompare(String(left.eventDate)) ||
      left.clubName.localeCompare(right.clubName) ||
      left.eventTitle.localeCompare(right.eventTitle)
  );
}
const statusFor = group => {
  const statuses = [...new Set(group.records.map(record => record.approvalStatus || 'pending_pr'))];
  return statuses.length === 1 ? statuses[0] : 'mixed';
};

// Club logo, or its first letter when there is none or it fails to load.
export function ClubAvatar({ className, image, name, alt }) {
  const [failed, setFailed] = useState(false);
  const letter = name.trim().charAt(0).toUpperCase();
  return (
    <div className={className}>
      {image && !failed ? <img src={image} alt={alt} loading="lazy" decoding="async" onError={() => setFailed(true)} /> : letter}
    </div>
  );
}

function openSheet(group) {
  const people = document.createElement('div');
  people.className = 'attendance-review-people';
  group.records.forEach(record => {
    const person = document.createElement('div');
    person.className = 'attendance-review-person';
    const line = (tag, text) => {
      const node = document.createElement(tag);
      node.textContent = text;
      return node;
    };
    const membership =
      record.membershipStatus === 'member'
        ? `Member · ${(record.memberClubNames || []).join(', ') || 'club membership'}`
        : record.membershipStatus === 'non_member'
          ? 'Non-member'
          : 'Club member';
    person.append(
      line('strong', record.name || 'Student'),
      line('small', record.email || 'No email'),
      ...(group.attendanceAudience === 'all_students' ? [line('small', membership)] : []),
      line('small', `${arrival(record)} ${formatDateTime(record.attendedAt)}`),
      ...(checkoutLine(record) ? [line('small', checkoutLine(record))] : []),
      ...(record.note ? [line('small', record.note)] : [])
    );
    people.append(person);
  });
  window.MiuUI.openListDialog('Attendance sheet', group.eventTitle, people);
}

function ActivityCard({ group, role, decide }) {
  const [busy, setBusy] = useState(false);
  const noteRef = useRef(null);
  const status = statusFor(group);
  const count = group.records.length;
  const stage = STAGES[role];
  const awaiting = stage && group.records.some(record => (record.approvalStatus || 'pending_pr') === stage);
  const act = action => decide(group, action, noteRef.current, setBusy);
  return (
    <article
      className="attendance-activity-card"
      data-search={[group.clubName, group.eventTitle, group.itemType, ...group.records.flatMap(record => [record.name, record.email])]
        .join(' ')
        .toLowerCase()}
    >
      <ClubAvatar className="attendance-activity-avatar" image={group.clubImage} name={group.clubName} alt={`${group.clubName} logo`} />
      <div className="attendance-activity-content">
        <h3>{group.eventTitle}</h3>
        <p className="attendance-activity-meta">
          {[
            group.clubName,
            group.itemType === 'booth' ? 'Booth' : 'Event',
            group.eventDate,
            group.attendanceAudience === 'all_students' ? 'Open student attendance' : 'Club member attendance',
            window.formatSiteTime(group.eventTime),
            plural(count, 'check-in')
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>
      <span
        className={`attendance-activity-status${status === 'approved' ? ' is-approved' : status === 'rejected' ? ' is-rejected' : ' is-pending'}`}
      >
        {status === 'pending_pr' && group.attendanceEnded
          ? 'Processing · Public Relations review'
          : status === 'mixed'
            ? 'Mixed review stages'
            : LABELS[status] || 'Waiting for Public Relations'}
      </span>
      {group.notes.length > 0 && (
        <div className="attendance-activity-notes">
          {group.notes.map((entry, index) => (
            <p key={index}>{`${(window.MiuUI?.plainWords(entry.role || 'Reviewer') || 'Reviewer').toUpperCase()} note: ${entry.text}`}</p>
          ))}
        </div>
      )}
      <button
        type="button"
        className="attendance-activity-sheet attendance-review-sheet"
        aria-haspopup="dialog"
        onClick={() => openSheet(group)}
      >{`View attendance sheet · ${plural(count, 'attendee')}`}</button>
      {awaiting && (
        <div className="attendance-activity-actions">
          {!group.attendanceEnded && !activityEnded(group.eventDate) ? (
            <span className="attendance-activity-waiting">Waiting for the club to end attendance.</span>
          ) : (
            <>
              <textarea
                ref={noteRef}
                className="attendance-activity-note-input"
                rows={2}
                maxLength={500}
                placeholder="Optional note or rejection reason"
                aria-label={`Note for ${group.eventTitle}`}
              ></textarea>
              <button type="button" className="attendance-activity-approve" disabled={busy} onClick={() => act('approve')}>
                Approve all
              </button>
              <button type="button" className="attendance-activity-reject" disabled={busy} onClick={() => act('reject')}>
                Reject
              </button>
              <button type="button" className="attendance-activity-note" disabled={busy} onClick={() => act('note')}>
                Save note
              </button>
            </>
          )}
        </div>
      )}
    </article>
  );
}

export function CommitteeAttendance() {
  const list = document.getElementById('committeeAttendanceRecords');
  const [records, setRecords] = useState(null); // null until the first load: the list stays empty
  const [loads, setLoads] = useState(0); // each load redraws the cards (notes and buttons reset)
  const [role, setRole] = useState('');
  const [query, setQuery] = useState(() => document.getElementById('committeeAttendanceSearch')?.value || '');
  const s = useRef({ request: null, loadedAt: 0, roleRequest: null, role: '', records: null }).current;
  const api = useRef(null);
  if (!api.current)
    api.current = window.MiuUI.createJsonClient({
      defaults: { cache: 'no-store' },
      fallbackMessage: 'Could not load attendance records.',
      tolerateInvalidJson: true,
      includeStatus: false
    });
  const feedback = document.getElementById('committeeAttendanceFeedback');
  const say = (text, error) => {
    feedback.textContent = text;
    if (error !== undefined) feedback.classList.toggle('is-error', error);
  };

  async function loadRecords(showLoading = false, force = false) {
    if (s.request) return s.request;
    if (!force && s.loadedAt && Date.now() - s.loadedAt < FRESH_MS) return;
    if (showLoading) say('Loading event attendance…');
    s.request = (async () => {
      try {
        const result = await api.current('/api/committee/attendance-records?clubId=all');
        s.records = result;
        s.loadedAt = Date.now();
        window.dashboardUnread?.update(
          'eventAttendance',
          result.map(record => `${record.clubId}:${record.itemType}:${record.eventRequestId}:${record.email}:${record.attendedAt}`)
        );
        setRecords(result);
        setLoads(count => count + 1);
        say('', false);
      } catch (error) {
        s.loadedAt = 0;
        if (showLoading || s.records === null) say(error.message, true);
        throw error;
      }
    })();
    try {
      await s.request;
    } finally {
      s.request = null;
    }
  }
  async function loadRole() {
    if (s.role) return s.role;
    if (!s.roleRequest)
      s.roleRequest = api
        .current('/api/club-auth/session')
        .then(session => {
          if (!session.authenticated || !session.club) throw new Error('Sign in with an authorized committee account to view attendance.');
          s.role = session.club.role;
          setRole(s.role);
          return s.role;
        })
        .finally(() => {
          s.roleRequest = null;
        });
    return s.roleRequest;
  }
  const preload = (force = false) => Promise.all([loadRole(), loadRecords(false, force)]);
  async function decide(group, action, noteField, setBusy) {
    const note = noteField.value.trim();
    if ((action === 'note' || action === 'reject') && !note) {
      say(action === 'reject' ? 'Add a short reason before rejecting this attendance list.' : 'Write a note before saving it.', true);
      noteField.focus();
      return;
    }
    setBusy(true);
    say(
      action === 'approve' ? 'Approving all check-ins…' : action === 'reject' ? 'Rejecting this attendance list…' : 'Saving note…',
      false
    );
    const url = `/api/committee/attendance-reviews/${encodeURIComponent(group.clubId)}/${encodeURIComponent(group.itemType)}/${encodeURIComponent(group.eventRequestId)}/approve?audience=${encodeURIComponent(group.attendanceAudience)}`;
    try {
      const result = await api.current(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...(note ? { note } : {}) })
      });
      if (
        result?.action !== action ||
        !Number.isSafeInteger(result.recordsUpdated) ||
        result.recordsUpdated < 1 ||
        (action === 'approve' && !['sso', 'complete'].includes(result.nextStage))
      ) {
        throw new Error('Could not confirm the attendance review was saved.');
      }
      await loadRecords(false, true);
      const updated = plural(result.recordsUpdated, 'check-in');
      say(
        action === 'approve'
          ? result.nextStage === 'complete'
            ? `Approved ${updated}. Final approval saved.`
            : `Approved ${updated}; forwarded to ${result.nextStage.toUpperCase()}.`
          : action === 'reject'
            ? `Rejected ${updated}.`
            : `Note saved for ${updated}.`
      );
    } catch (error) {
      setBusy(false);
      say(error.message, true);
    }
  }

  useEffect(() => {
    const open = async () => {
      window.dashboardPanels?.show('committeeAttendanceDialog');
      if (!s.loadedAt) say('Loading event attendance…');
      feedback.classList.remove('is-error');
      try {
        await preload();
      } catch (error) {
        say(error.message, true);
      }
    };
    const badge = async (force = false) => {
      window.dashboardSync?.report('eventAttendance', 'loading');
      try {
        await preload(force);
        window.dashboardSync?.report('eventAttendance', 'success');
      } catch (error) {
        window.dashboardSync?.report('eventAttendance', 'error', error.message);
      }
    };
    const refresh = document.getElementById('refreshCommitteeAttendanceBtn');
    const onRefresh = async () => {
      if (s.request) return;
      refresh.disabled = true;
      try {
        await loadRecords(true, true);
      } catch {
        /* shown in the feedback line */
      } finally {
        refresh.disabled = false;
      }
    };
    const search = document.getElementById('committeeAttendanceSearch');
    const onSearch = () => setQuery(search.value);
    const onRefreshAll = () => badge(true);
    const onVisible = () => {
      if (document.visibilityState === 'visible') badge();
    };
    const nav = document.getElementById('openCommitteeAttendanceBtn'),
      overview = document.getElementById('overviewAttendanceBtn');
    const onOverview = () => nav.click(); // the overview card opens the sidebar's own entry
    nav?.addEventListener('click', open);
    overview?.addEventListener('click', onOverview);
    refresh?.addEventListener('click', onRefresh);
    search?.addEventListener('input', onSearch);
    window.addEventListener('dashboard:refresh', onRefreshAll);
    document.addEventListener('visibilitychange', onVisible);
    whenReady(() => {
      if (window.siteStartup?.afterStartup) window.siteStartup.afterStartup(() => badge());
      else badge();
    });
    return () => {
      nav?.removeEventListener('click', open);
      overview?.removeEventListener('click', onOverview);
      refresh?.removeEventListener('click', onRefresh);
      search?.removeEventListener('input', onSearch);
      window.removeEventListener('dashboard:refresh', onRefreshAll);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  if (!list || records === null) return null;
  const text = query.trim().toLowerCase();
  const groups = makeGroups(records).filter(group =>
    window.MiuSearch.matchesSearch(
      text,
      group.clubName,
      group.eventTitle,
      group.itemType,
      ...group.records.flatMap(record => [record.name, record.email])
    )
  );
  return createPortal(
    groups.length ? (
      <div className="attendance-activity-list" key={loads}>
        {groups.map(group => (
          <ActivityCard key={group.key} group={group} role={role} decide={decide} />
        ))}
      </div>
    ) : (
      <p className="committee-attendance-empty">{records.length ? 'No event or booth matches your search.' : 'No attendance yet.'}</p>
    ),
    list
  );
}

// The frame this file fills. PR approves here, so its copy is a dialog with its own note.
export function CommitteeAttendancePanel({ dialog = false, note = 'Grouped by event after attendance ends.' }) {
  const Frame = dialog ? 'dialog' : 'section';
  const search = (
    <label className="committee-attendance-search">
      Search events, clubs, or attendees
      <input id="committeeAttendanceSearch" type="search" placeholder="Search by event, club, name, or email" />
    </label>
  );
  return (
    <Frame
      id="committeeAttendanceDialog"
      className={'committee-attendance-dialog' + (dialog ? '' : ' committee-inline-panel')}
      aria-labelledby="committeeAttendanceTitle"
      hidden={!dialog}
    >
      <div className="committee-attendance-inner">
        <header className="committee-attendance-header">
          <div>
            <span className="admin-eyebrow">EVENT ATTENDANCE</span>
            <h2 id="committeeAttendanceTitle">Attendance by event</h2>
            <p>{note}</p>
          </div>
        </header>{' '}
        {dialog ? search : <div className="committee-attendance-toolbar">{search}</div>}{' '}
        <p id="committeeAttendanceFeedback" className="admin-feedback" role="status" aria-live="polite"></p>
        <div id="committeeAttendanceRecords" className="committee-attendance-records" aria-live="polite"></div>
      </div>
    </Frame>
  );
}
