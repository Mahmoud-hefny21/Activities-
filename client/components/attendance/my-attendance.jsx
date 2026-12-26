import { useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { createStore, useStore } from '../../lib/store.js';
import { countPortal } from '../../lib/count-portal.js';

let pending = null;
const store = createStore(null);
const publish = change => store.set({ ...store.get(), ...change });

export function loadMyAttendance() {
  if (!document.getElementById('studentMyAttendanceList')) return Promise.resolve();
  return pending ||= (async () => {
    try {
      const response = await fetch('/api/reverse-attendance/my-attendance', { cache: 'no-store', credentials: 'same-origin' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw Object.assign(new Error(data.message || 'Your attendance could not be loaded.'), { status: response.status });
      // Registered events, then what they attended without registering (nothing to check in to: no button).
      publish({
        events: [...(data.registered || []).map(item => ({ ...item, withQr: true })), ...(data.history || [])],
        verified: data.verifiedCount || 0,
        today: new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date()),
        error: null
      });
    } catch (error) {
      const signedOut = error.status === 401 || error.status === 403 || /sign in/i.test(error.message || '');
      publish({ error: { signedOut, message: error.message || 'Your attendance could not be loaded.' } });
    } finally {
      pending = null;
    }
  })();
}

function Card({ item, today }) {
  const when = [item.date, item.time ? (window.formatSiteTime?.(item.time) || item.time) : ''].filter(Boolean).join(' \u00b7 ') || 'Date not set';
  const attended = item.attendance?.attendedAt;
  const verified = item.attendance?.verified;
  const checkedOut = item.attendance?.checkedOutAt;
  const missed = item.attendance?.checkoutStatus === 'not_checked_out';
  const qr = new URLSearchParams({ source: item.source, clubId: String(item.clubId), eventIndex: String(item.eventIndex) });
  if (item.eventRequestId) qr.set('eventRequestId', String(item.eventRequestId));
  return <article className="student-attendance-card">
    <span className="student-club-copy"><strong>{String(item.title || 'Event')}</strong><span>{[item.logoLabel, when].filter(Boolean).join(' \u00b7 ')}</span></span>
    <span className={'student-attendance-status' + (verified ? ' is-verified' : '')}>
      {verified ? 'Verified check-in' + (attended ? ' \u00b7 ' + new Date(attended).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '') : 'Not checked in'}
      {checkedOut ? ' \u00b7 Checked out ' + new Date(checkedOut).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit' }) + (item.attendance.timeStayed ? ' \u00b7 stayed ' + item.attendance.timeStayed : '') : ''}
      {missed ? ' \u00b7 Not checked out' : ''}
    </span>
    {/* One button only: Check in, and after check-in Check out for as long as the server keeps it open. */}
    {item.withQr && !checkedOut && !missed && (verified || !item.date || item.date >= today)
      ? <a className={'primary-btn' + (verified ? ' is-checkout' : '')} href={'/pages/attendance-qr.html?' + qr.toString()}>{verified ? 'Check out' : 'Check in'}</a> : null}
  </article>;
}

function AttendanceSignIn() {
  return <div className="student-attendance-signin">
    <span className="student-attendance-signin-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 17h4v4" /></svg></span>
    <div><strong>Sign in to see your events</strong></div>
    <a className="primary-btn" href="/pages/applicant-login.html">Sign in</a>
  </div>;
}

const prepared = new WeakSet();
export function MyAttendance() {
  const data = useStore(store);
  const list = document.getElementById('studentMyAttendanceList');

  useLayoutEffect(() => {
    const refresh = () => { void loadMyAttendance(); };
    window.addEventListener('dashboard:refresh', refresh);
    return () => window.removeEventListener('dashboard:refresh', refresh);
  }, []);

  if (!data || !list) return null;
  if (!prepared.has(list)) {
    list.replaceChildren();
    prepared.add(list);
  }
  const { events, error, today, verified } = data;
  const content = error
    ? (error.signedOut ? <AttendanceSignIn /> : <p className="member-assignment-empty is-error">{String(error.message)}</p>)
    : events.length ? events.map((item, index) => <Card key={index} item={item} today={today} />)
      : <div className="member-assignment-empty student-attendance-empty"><span className="student-attendance-empty-icon" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 17h4v4" /></svg></span><p>No events yet.</p><div className="student-attendance-empty-actions"><a className="primary-btn" href="/pages/events.html">Explore events</a></div></div>;
  return <>
    {createPortal(content, list, 'events')}
    {countPortal('studentSidebarEventCount', events?.length)}
    {countPortal('studentProfileEventCount', events?.length)}
    {countPortal('studentProfileCheckInCount', verified)}
  </>;
}
