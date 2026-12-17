import { useLayoutEffect, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';

let pending = null;
let view = null;
const listeners = new Set();
const getView = () => view;
function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function publish(change) {
  view = { ...view, ...change };
  listeners.forEach(listener => listener());
}

export function loadMyAttendance() {
  if (!document.getElementById('studentMyAttendanceList') || !document.getElementById('studentAttendanceHistory')) return Promise.resolve();
  return pending ||= (async () => {
    try {
      const response = await fetch('/api/reverse-attendance/my-attendance', { cache: 'no-store', credentials: 'same-origin' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw Object.assign(new Error(data.message || 'Your attendance could not be loaded.'), { status: response.status });
      const registered = Array.isArray(data.registered) ? data.registered : [];
      publish({
        registered,
        history: Array.isArray(data.history) ? data.history : [],
        count: registered.length,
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

function Card({ item, withQr, today }) {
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
    {/* After check-in, the same QR is shown to staff when leaving, to check out. */}
    {withQr && !checkedOut && !missed && (!item.date || item.date >= today)
      ? <a className="secondary-btn" href={'/pages/attendance-qr.html?' + qr.toString()}>{verified ? 'Show my QR to check out' : 'Show my QR'}</a> : null}
  </article>;
}

function AttendanceSignIn() {
  return <div className="student-attendance-signin">
    <span className="student-attendance-signin-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 17h4v4" /></svg></span>
    <div><strong>Sign in to see your events</strong><p>Use your verified MIU account to see the events you registered for and open your check-in QR.</p></div>
    <a className="primary-btn" href="/pages/applicant-login.html">Sign in</a>
  </div>;
}

const prepared = new WeakSet();
function countPortal(id, value) {
  const host = document.getElementById(id);
  if (!host || value === undefined) return null;
  if (!prepared.has(host)) {
    host.replaceChildren();
    prepared.add(host);
  }
  return createPortal(String(value), host, id);
}

export function MyAttendance() {
  const data = useSyncExternalStore(subscribe, getView, getView);
  const list = document.getElementById('studentMyAttendanceList');
  const history = document.getElementById('studentAttendanceHistory');
  const historyTitle = history?.previousElementSibling;

  useLayoutEffect(() => {
    const button = document.getElementById('refreshMyAttendanceBtn');
    const refresh = () => { void loadMyAttendance(); };
    button?.addEventListener('click', refresh);
    window.addEventListener('dashboard:refresh', refresh);
    return () => {
      button?.removeEventListener('click', refresh);
      window.removeEventListener('dashboard:refresh', refresh);
    };
  }, []);
  useLayoutEffect(() => {
    if (historyTitle && data) historyTitle.hidden = Boolean(data.error);
  }, [historyTitle, data]);

  if (!data || !list || !history) return null;
  if (!prepared.has(list)) {
    list.replaceChildren();
    prepared.add(list);
  }
  const { registered, error, today, verified, count } = data;
  const registeredContent = error
    ? (error.signedOut ? <AttendanceSignIn /> : <p className="member-assignment-empty is-error">{String(error.message)}</p>)
    : registered.length ? registered.map((item, index) => <Card key={index} item={item} today={today} withQr />)
      : <div className="member-assignment-empty student-attendance-empty"><span className="student-attendance-empty-icon" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 17h4v4" /></svg></span><p>No registered events yet. Register from an event page, then your QR appears here.</p><div className="student-attendance-empty-actions"><a className="primary-btn" href="/pages/events.html">Explore events</a></div></div>;
  const historyContent = error ? null : data.history.length
    ? data.history.map((item, index) => <Card key={index} item={item} today={today} />)
    : <p className="member-assignment-empty">No other verified check-ins yet.</p>;
  return <>
    {createPortal(registeredContent, list, 'registered')}
    {createPortal(historyContent, history, 'history')}
    {countPortal('studentSidebarVerifiedCount', verified)}
    {countPortal('studentProfileEventCount', count)}
    {countPortal('studentProfileCheckInCount', verified)}
  </>;
}
