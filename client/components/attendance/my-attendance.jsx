import { useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { createStore, useStore } from '../../lib/store.js';
import { countPortal } from '../../lib/count-portal.js';
import { cairoToday } from '../../lib/helpers.js';

let pending = null;
const store = createStore(null);
const publish = change => store.set({ ...store.get(), ...change });

// Only what is still to come: check-in not over yet, or checked in and still inside.
const upcoming = ({ attendance, checkIn, date }) =>
  attendance?.verified ? attendance.checkoutStatus === 'open' : checkIn ? checkIn.state !== 'closed' : !date || date >= cairoToday();

export function loadMyAttendance() {
  if (!document.getElementById('studentMyAttendanceList')) return Promise.resolve();
  return (pending ||= (async () => {
    try {
      const response = await fetch('/api/reverse-attendance/my-attendance', { cache: 'no-store', credentials: 'same-origin' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw Object.assign(new Error(data.message || 'Your attendance could not be loaded.'), { status: response.status });
      publish({
        events: (data.registered || [])
          .filter(upcoming)
          .sort((a, b) => `${a.date || '9'} ${a.time || ''}`.localeCompare(`${b.date || '9'} ${b.time || ''}`)),
        verified: data.verifiedCount || 0,
        error: null
      });
    } catch (error) {
      const signedOut = error.status === 401 || error.status === 403 || /sign in/i.test(error.message || '');
      publish({ error: { signedOut, message: error.message || 'Your attendance could not be loaded.' } });
    } finally {
      pending = null;
    }
  })());
}

function Card({ item }) {
  const day = item.date ? new Date(item.date + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }).split(' ') : null;
  const time = item.time ? window.formatSiteTime?.(item.time) || item.time : '';
  const verified = item.attendance?.verified;
  const qr = new URLSearchParams({ source: item.source, clubId: String(item.clubId), eventIndex: String(item.eventIndex) });
  if (item.eventRequestId) qr.set('eventRequestId', String(item.eventRequestId));
  return (
    <article className="student-attendance-card">
      {day && (
        <span className="student-attendance-date">
          <b>{day[0]}</b> {day[1]}
        </span>
      )}
      <span className="student-club-copy">
        <strong>{String(item.title || 'Event')}</strong>
        <span>{[item.logoLabel, day ? time.replace(' ', '\u00a0') : 'Date not set'].filter(Boolean).join(' \u00b7 ')}</span>
        {verified && <span className="is-inside">Checked in</span>}
      </span>
      {/* One button only: Check in, and after check-in Check out. */}
      <a className={'primary-btn' + (verified ? ' is-checkout' : '')} href={'/pages/attendance-qr.html?' + qr.toString()}>
        {verified ? 'Check out' : 'Check in'}
      </a>
    </article>
  );
}

function AttendanceSignIn() {
  return (
    <div className="student-attendance-signin">
      <span className="student-attendance-signin-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="3" y="3" width="7" height="7" rx="1" />
          <rect x="14" y="3" width="7" height="7" rx="1" />
          <rect x="3" y="14" width="7" height="7" rx="1" />
          <path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 17h4v4" />
        </svg>
      </span>
      <div>
        <strong>Sign in to see your events</strong>
      </div>
      <a className="primary-btn" href="/pages/applicant-login.html">
        Sign in
      </a>
    </div>
  );
}

const prepared = new WeakSet();
export function MyAttendance() {
  const data = useStore(store);
  const list = document.getElementById('studentMyAttendanceList');

  useLayoutEffect(() => {
    const refresh = () => {
      void loadMyAttendance();
    };
    window.addEventListener('dashboard:refresh', refresh);
    return () => window.removeEventListener('dashboard:refresh', refresh);
  }, []);

  if (!data || !list) return null;
  if (!prepared.has(list)) {
    list.replaceChildren();
    prepared.add(list);
  }
  const { events, error, verified } = data;
  const content = error ? (
    error.signedOut ? (
      <AttendanceSignIn />
    ) : (
      <p className="member-assignment-empty is-error">{String(error.message)}</p>
    )
  ) : events.length ? (
    events.map((item, index) => <Card key={index} item={item} />)
  ) : (
    <div className="member-assignment-empty student-attendance-empty">
      <span className="student-attendance-empty-icon" aria-hidden="true">
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 17h4v4" />
        </svg>
      </span>
      <p>No upcoming events.</p>
      <div className="student-attendance-empty-actions">
        <a className="primary-btn" href="/pages/events.html">
          Explore events
        </a>
      </div>
    </div>
  );
  return (
    <>
      {createPortal(content, list, 'events')}
      {countPortal('studentSidebarEventCount', events?.length)}
      {countPortal('studentProfileEventCount', events?.length)}
      {countPortal('studentProfileCheckInCount', verified)}
    </>
  );
}
