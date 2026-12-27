// Home page, student "My forms": attendance tasks given to the student (React port of member-dashboard.js).
// Club tasks (organizer: accept, take my attendance, open the scanner or the rotating QR) and an MIU usher
// task. Draws into #memberAssignmentsList; window.loadMemberAttendanceAssignments(force) reloads it.
// The rotating QR is drawn by window.renderAttendanceQr (attendance-qr-style.js) inside its box.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { whenReady } from '../../lib/when-ready.js';
import { attendancePage, cairoToday } from '../../lib/helpers.js';

let client;
const apiJson = (...args) => {
  client ||= window.MiuUI.createJsonClient({
    defaults: { cache: 'no-store' },
    fallbackMessage: 'Could not complete this request.',
    tolerateInvalidJson: true,
    includeStatus: false
  });
  return client(...args);
};
// the home data module may ask for the tasks before React has mounted: calls wait for the component.
let loader = null;
const waiting = [];
if (typeof window !== 'undefined') {
  window.loadMemberAttendanceAssignments = force =>
    loader
      ? loader(force)
      : new Promise(resolve => {
          waiting.push([force, resolve]);
        });
}
const toScanner = event => {
  location.href = attendancePage('attendance-scanner', event);
};
const Message = ({ message }) =>
  message ? (
    <p className={'member-assignment-meta' + (message.error ? ' is-error' : '')} role={message.role}>
      {message.text}
    </p>
  ) : null;

function UsherCard({ task, reload }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState({ text: '', error: false, role: 'status' });
  const fields = useRef({});
  const run = async work => {
    setBusy(true);
    try {
      await work();
      await reload(true);
    } catch (error) {
      setMessage({ text: error.message, error: true, role: 'status' });
      setBusy(false);
    }
  };
  // Name, MIU ID and major are asked for only when the student's profile is missing one of them.
  const missing = [
    ['name', 'Full name', 160],
    ['universityId', 'MIU ID (e.g. 2024/06700)', 12],
    ['major', 'Major', 120]
  ].filter(([key]) => !String(task.profile?.[key] || '').trim());
  const checkIn = () =>
    run(async () => {
      const details = Object.fromEntries(['name', 'universityId', 'major'].map(key => [key, task.profile?.[key] || '']));
      const inputs = missing.map(([key]) => fields.current[key]);
      inputs.forEach(input => {
        details[input.name] = input.value.trim();
      });
      if (inputs.some(input => !input.value.trim())) throw new Error('Enter your full name, MIU ID and major first.');
      setMessage({ text: 'Recording your attendance from this account and device…', error: false, role: 'status' });
      const result = await apiJson('/api/miu-attendance-task/check-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(details)
      });
      if (result.savedToDatabase !== true) throw new Error('Could not confirm your attendance. Please try again.');
    });
  const checkOut = () =>
    run(async () => {
      setMessage({ text: 'Recording your check-out from this account and device…', error: false, role: 'status' });
      const details = Object.fromEntries(['name', 'universityId', 'major'].map(key => [key, task.profile?.[key] || '']));
      const result = await apiJson('/api/miu-attendance-task/check-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...details, action: 'checkout' })
      });
      if (result.savedToDatabase !== true) throw new Error('Could not confirm your check-out. Please try again.');
    });
  return (
    <article className="member-assignment-card">
      <div>
        <h4>{task.eventTitle || 'MIU event attendance'}</h4>
        <p>{['MIU event', task.eventDate, task.eventTime].filter(Boolean).join(' · ')}</p>
        <p className="member-assignment-meta">Usher · Assigned by the university events team</p>
      </div>
      <span className={`member-assignment-status${task.accepted ? '' : ' is-new'}`}>
        {task.checkedOut ? 'Checked out' : task.attendanceAsUsher ? 'Attendance recorded' : task.accepted ? 'Accepted' : 'New request'}
      </span>
      <div className="member-assignment-actions">
        {!task.accepted ? (
          <button
            type="button"
            className="primary-btn"
            disabled={busy}
            onClick={() =>
              run(() =>
                apiJson('/api/miu-attendance-task/accept', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
              )
            }
          >
            Accept request
          </button>
        ) : (
          <>
            {!task.attendanceAsUsher && (
              <>
                {missing.map(([key, label, max]) => (
                  <input
                    key={key}
                    name={key}
                    placeholder={label}
                    maxLength={max}
                    required
                    aria-label={label}
                    ref={node => {
                      fields.current[key] = node;
                    }}
                  />
                ))}
                <button type="button" className="primary-btn" disabled={busy} onClick={checkIn}>
                  Take my attendance
                </button>
              </>
            )}
            <button
              type="button"
              className={task.attendanceAsUsher ? 'primary-btn' : 'secondary-btn'}
              disabled={busy}
              onClick={() => toScanner({ clubId: 0, eventRequestId: task.eventRequestId })}
            >
              Open attendance scanner
            </button>
            {task.attendanceAsUsher && !task.checkedOut && (
              <button type="button" className="secondary-btn" disabled={busy} onClick={checkOut}>
                Check out
              </button>
            )}
          </>
        )}
        <p className={'member-assignment-meta' + (message.error ? ' is-error' : '')} role="status">
          {message.text}
        </p>
      </div>
    </article>
  );
}

function AssignmentCard({ assignment, qrApi, reload }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const qr = useRef(null);
  const today = cairoToday(),
    day = String(assignment.eventDate || '').slice(0, 10);
  const isToday = day === today,
    isPast = day < today;

  // The QR that was open (kept in sessionStorage) comes back after a reload.
  useEffect(() => {
    qrApi.resume(assignment, qr.current);
  }, []);

  async function accept() {
    try {
      const result = await apiJson(`/api/member/attendance-assignments/${encodeURIComponent(assignment.id)}/accept`, { method: 'POST' });
      if (result.savedToDatabase !== true) throw new Error('Could not confirm your response. Please try again.');
      await reload(true);
    } catch (error) {
      window.alert(error.message);
    }
  }
  async function checkIn(checkout = false) {
    setBusy(true);
    setMessage({
      text: checkout ? 'Recording your check-out from this account and device…' : 'Recording your attendance from this account and device…',
      error: false
    });
    try {
      const result = await apiJson(
        `/api/member/attendance-assignments/${encodeURIComponent(assignment.id)}/check-in`,
        checkout
          ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'checkout' }) }
          : { method: 'POST' }
      );
      if (result.savedToDatabase !== true)
        throw new Error(
          checkout ? 'Your check-out was not confirmed in the database.' : 'Your attendance was not confirmed in the database.'
        );
      await reload(true);
    } catch (error) {
      setMessage({ text: error.message, error: true });
      setBusy(false);
    }
  }
  const takeMine = !assignment.attendanceRecorded || assignment.attendanceRole !== 'organizer';
  return (
    <article className="member-assignment-card">
      <div>
        <h4>{assignment.eventTitle || 'Event attendance'}</h4>
        <p>
          {[assignment.clubName, assignment.itemType === 'booth' ? 'Booth' : 'Event', assignment.eventDate, assignment.eventTime]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <p className="member-assignment-meta">{`Organizer · ${assignment.committee} · Assigned by ${assignment.assignedBy}`}</p>
      </div>
      <span className={`member-assignment-status${assignment.status === 'assigned' ? ' is-new' : ''}`}>
        {assignment.checkedOut
          ? 'Checked out'
          : assignment.attendanceRecorded
            ? 'Attendance recorded'
            : isPast
              ? 'Event date passed'
              : assignment.status === 'accepted'
                ? 'Accepted'
                : 'New request'}
      </span>
      <div className="member-assignment-actions">
        {assignment.status === 'assigned' ? (
          <button type="button" className="primary-btn" onClick={accept}>
            Accept request
          </button>
        ) : !isPast && isToday ? (
          <>
            {/* The assigned organizer records only their own attendance, then scans everyone else. */}
            {takeMine && (
              <button type="button" className="primary-btn" disabled={busy} onClick={() => checkIn()}>
                Take my attendance
              </button>
            )}
            {!takeMine && !assignment.checkedOut && (
              <button type="button" className="secondary-btn" disabled={busy} onClick={() => checkIn(true)}>
                Check out
              </button>
            )}
            {assignment.itemType === 'event' ? (
              <button
                type="button"
                className={assignment.attendanceRecorded ? 'primary-btn' : 'secondary-btn'}
                disabled={busy}
                onClick={() => toScanner(assignment)}
              >
                Open attendance scanner
              </button>
            ) : (
              <button type="button" className="secondary-btn" disabled={busy} onClick={() => qrApi.open(assignment, qr.current)}>
                Open attendance QR
              </button>
            )}
          </>
        ) : !isPast ? (
          <span className="member-assignment-meta">QR opens on the event date.</span>
        ) : null}
        <Message message={message} />
      </div>
      <div className="member-assignment-qr hidden" aria-live="polite" ref={qr}></div>
    </article>
  );
}

export function MemberAssignments() {
  const [view, setView] = useState(null); // { loading } | { error } | { assignments, usherTask, draw }
  const s = useRef(null);
  if (!s.current) {
    let saved = {};
    try {
      saved = JSON.parse(window.sessionStorage.getItem('memberAttendanceQr') || '{}') || {};
    } catch {
      /* unreadable: start without */
    }
    s.current = {
      token: String(saved.token || ''),
      assignmentId: String(saved.assignmentId || ''),
      date: String(saved.eventDate || ''),
      logo: String(saved.logo || ''),
      label: String(saved.logoLabel || 'MIU'),
      timer: 0,
      countdown: 0,
      loading: null,
      loadedAt: 0,
      draws: 0,
      cleared: false
    };
  }
  const state = s.current;
  const forget = () => {
    state.token = '';
    state.assignmentId = '';
    state.date = '';
    window.sessionStorage.removeItem('memberAttendanceQr');
  };

  function load(force = false) {
    if (state.loading) return state.loading;
    if (!force && state.loadedAt && Date.now() - state.loadedAt < 25_000) return Promise.resolve();
    const operation = (async () => {
      if (!state.cleared) {
        state.cleared = true;
        document.getElementById('memberAssignmentsList').replaceChildren();
      } // the server-rendered "Sign in…" line
      setView({ loading: true });
      try {
        const usherRequest = fetch('/api/miu-attendance-task', { cache: 'no-store', credentials: 'same-origin' })
          .then(reply => (reply.ok ? reply.json() : null))
          .then(value => value?.task || null)
          .catch(() => null);
        const response = await fetch('/api/member/attendance-assignments', { cache: 'no-store' });
        if (response.status === 401) throw new Error('Sign in with your MIU Google account to view member tasks.');
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.message || 'Could not load member attendance requests.');
        const assignments = Array.isArray(payload) ? payload : [];
        const usherTask = await usherRequest;
        state.loadedAt = Date.now();
        if (state.date && state.date !== cairoToday()) forget();
        setView({ assignments, usherTask, draw: ++state.draws });
      } catch (error) {
        state.loadedAt = 0;
        setView({ error: error.message });
      }
    })();
    state.loading = operation;
    return operation.finally(() => {
      if (state.loading === operation) state.loading = null;
    });
  }

  async function refreshQr(qr, token, eventDate) {
    if (state.token !== token || !qr.isConnected) return;
    window.clearInterval(state.countdown);
    const ended = async () => {
      forget();
      window.clearTimeout(state.timer);
      qr.classList.add('hidden');
      await load(true);
    };
    if (String(eventDate || '').slice(0, 10) !== cairoToday()) {
      await ended();
      return;
    }
    try {
      const challenge = await apiJson('/api/member/attendance-qr-challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token })
      });
      if (state.token !== token || !qr.isConnected) return;
      window.clearInterval(state.countdown);
      const scanUrl = new URL('/attendance', window.location.origin);
      scanUrl.searchParams.set('token', token);
      scanUrl.searchParams.set('code', challenge.code);
      qr.replaceChildren();
      await window.renderAttendanceQr(qr, scanUrl.toString(), {
        size: 300,
        logo: state.logo,
        label: state.label,
        alt: `Rotating attendance QR for ${state.label}`
      });
      const note = document.createElement('p');
      const updateCountdown = () => {
        const expiresAt = typeof challenge.expiresAt === 'number' ? challenge.expiresAt : Date.parse(challenge.expiresAt);
        const secondsRemaining = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
        note.textContent = `Refreshes in ${secondsRemaining} s. Stay signed in on this phone.`;
      };
      qr.append(note);
      updateCountdown();
      state.countdown = window.setInterval(updateCountdown, 250);
      window.clearTimeout(state.timer);
      state.timer = window.setTimeout(() => refreshQr(qr, token, eventDate), Math.max(500, challenge.expiresAt - Date.now() + 100));
    } catch (error) {
      if (String(eventDate || '').slice(0, 10) !== cairoToday()) {
        await ended();
        return;
      }
      if (/attendance has ended|event day is over|no longer available/i.test(error.message)) {
        window.clearTimeout(state.timer);
        forget();
        await load(true);
        return;
      }
      qr.textContent = `${error.message} Retrying shortly…`;
      window.clearTimeout(state.timer);
      state.timer = window.setTimeout(() => refreshQr(qr, token, eventDate), 2500);
    }
  }

  const qrApi = {
    resume(assignment, qr) {
      if (assignment.id !== state.assignmentId || !state.token) return;
      state.logo = assignment.logo || '';
      state.label = assignment.logoLabel || assignment.clubName || 'MIU';
      qr.classList.remove('hidden');
      void refreshQr(qr, state.token, state.date);
    },
    async open(assignment, qr) {
      qr.classList.remove('hidden');
      qr.textContent = 'Creating an attendance session…';
      window.clearTimeout(state.timer);
      window.clearInterval(state.countdown);
      state.token = '';
      state.assignmentId = assignment.id;
      try {
        await window.ensureQRCode();
        const result = await apiJson(`/api/member/attendance-assignments/${encodeURIComponent(assignment.id)}/session`, { method: 'POST' });
        if (!result.token) throw new Error('The database did not return a saved QR session.');
        Object.assign(state, {
          token: result.token,
          assignmentId: assignment.id,
          date: assignment.eventDate,
          logo: assignment.logo || '',
          label: assignment.clubName || 'MIU'
        });
        window.sessionStorage.setItem(
          'memberAttendanceQr',
          JSON.stringify({
            token: state.token,
            assignmentId: state.assignmentId,
            eventDate: state.date,
            logo: state.logo,
            logoLabel: state.label
          })
        );
        await refreshQr(qr, state.token, state.date);
      } catch (error) {
        qr.textContent = error.message;
      }
    }
  };

  // Counts and the task section follow the loaded tasks, as before.
  useEffect(() => {
    if (!view?.assignments) return;
    const count = String(view.assignments.length + (view.usherTask ? 1 : 0));
    for (const id of ['studentDashboardAttendanceCount', 'studentSidebarAttendanceCount']) {
      const node = document.getElementById(id);
      if (node) node.textContent = count;
    }
    // Only students with an assigned task see the task section and its overview card.
    document.querySelectorAll('#myFormsView [data-task-entry]').forEach(entry => {
      entry.hidden = !view.assignments.length && !view.usherTask;
    });
  }, [view]);

  useEffect(() => {
    if (!document.getElementById('memberAssignmentsList')) return undefined;
    loader = load;
    waiting.splice(0).forEach(([force, resolve]) => resolve(load(force)));
    const refresh = document.getElementById('refreshMemberAssignmentsBtn');
    const onRefresh = () => load(true);
    let timer = 0,
      live = true;
    whenReady(() => {
      if (!live) return;
      refresh?.addEventListener('click', onRefresh);
      timer = window.setInterval(() => {
        if (!state.token && document.visibilityState === 'visible' && document.getElementById('myFormsView')?.classList.contains('active'))
          load(true);
      }, 30000);
    });
    return () => {
      live = false;
      loader = null;
      refresh?.removeEventListener('click', onRefresh);
      window.clearInterval(timer);
    };
  }, []);

  const list = document.getElementById('memberAssignmentsList');
  if (!view || !list) return null;
  let content;
  if (view.loading) content = <p className="member-assignment-empty">Loading your attendance requests…</p>;
  else if (view.error !== undefined) content = <p className="member-assignment-empty is-error">{view.error}</p>;
  else {
    content = (
      <>
        {view.usherTask && <UsherCard key={`${view.draw}:usher`} task={view.usherTask} reload={load} />}
        {!view.assignments.length ? (
          view.usherTask ? null : (
            <p className="member-assignment-empty">No tasks today.</p>
          )
        ) : (
          view.assignments.map(assignment => (
            <AssignmentCard key={`${view.draw}:${assignment.id}`} assignment={assignment} qrApi={qrApi} reload={load} />
          ))
        )}
      </>
    );
  }
  return createPortal(content, list);
}
