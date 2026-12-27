// Event registration form (React port of student-event-registration.js plus the public
// name/email form). Modes:
// - 'student': signed-in student registers/cancels with one button; shows the QR link.
// - 'capacity': public name/email form for an open university event, with live capacity.
// - 'public': plain name/email form (posts name/email to the endpoint).
// The markup and classes match the old form so the page looks the same.
import { confirmAction } from '../shared/site-dialog.jsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import { showSavedToast } from '../shared/saved-toast.jsx';

const signInUrl = () => '/pages/applicant-login.html?redirect=' + encodeURIComponent(location.pathname + location.search + location.hash);

function qrHref(endpoint, eventRequestId) {
  const clubRef = endpoint.match(/^\/api\/events\/(\d+)\/(\d+)\/registrations/);
  const universityRef = endpoint.match(/^\/api\/university-content\/(\d+)\/registrations/);
  const params = new URLSearchParams(
    clubRef
      ? { source: 'club', clubId: clubRef[1], eventIndex: clubRef[2] }
      : { source: 'miu', clubId: 0, eventIndex: universityRef?.[1] || '' }
  );
  if (clubRef && eventRequestId) params.set('eventRequestId', eventRequestId);
  return '/pages/attendance-qr.html?' + params;
}

export function EventRegistration({
  mode,
  endpoint,
  hidden,
  idPrefix = 'reg',
  formId = 'regForm',
  feedbackId = 'regFeedback',
  profile,
  qrEventId
}) {
  const [feedback, setFeedback] = useState({ text: '', link: null, error: false });
  const [submit, setSubmit] = useState({ text: 'Register for event', disabled: mode !== 'public' }); // a press before the first answer would be lost
  const [student, setStudent] = useState({ cancel: false, qr: false, needsSignIn: false, eventRequestId: null });
  const [capacity, setCapacity] = useState(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const busy = useRef(false);
  const signal = useRef(null);

  useEffect(() => {
    if (!profile) return;
    setName(value => value || profile.name || '');
    setEmail(value => value || profile.email || '');
  }, [profile]);

  const status = useCallback(async () => {
    const response = await fetch(endpoint, { credentials: 'same-origin', cache: 'no-store', signal: signal.current });
    const data = await response.json();
    // Signed-out visitors get 200 { signedIn: false } (no console error); the old 401 is still handled.
    if (response.status === 401 || data.signedIn === false) {
      const identity = data.code === 'STUDENT_SESSION_REQUIRED';
      setFeedback({
        text: identity ? 'Use your student Google account to register.' : 'Sign in with your MIU student account to register.',
        link: null,
        error: false
      });
      // Registering needs a signed-in student: the button goes to sign-in, then back here.
      setStudent(value => ({ ...value, needsSignIn: true }));
      setSubmit({ text: identity ? 'Verify MIU account' : 'Sign in to register', disabled: false });
      return null;
    }
    if (!response.ok) throw new Error(data.message || 'Could not check registration.');
    const messageWithCapacity =
      data.capacity != null && !data.registered
        ? `${data.message} ${data.registeredCount} of ${data.capacity} places taken.`
        : data.message;
    setFeedback({ text: messageWithCapacity, link: null, error: false });
    setSubmit({
      text: data.registered ? 'Already registered' : data.full ? 'Full capacity' : 'Register for event',
      disabled: data.registered || !data.eligible
    });
    setStudent({
      needsSignIn: false,
      cancel: Boolean(data.cancellationAllowed),
      qr: Boolean(data.registered),
      eventRequestId: data.eventRequestId || null
    });
    return data;
  }, [endpoint]);

  // Student mode: check status on mount / endpoint change.
  useEffect(() => {
    if (mode !== 'student' || hidden) return undefined;
    const controller = new AbortController();
    signal.current = controller.signal;
    setSubmit({ text: 'Register for event', disabled: true });
    setStudent({ cancel: false, qr: false, needsSignIn: false, eventRequestId: null });
    setFeedback({ text: 'Checking registration status…', link: null, error: false });
    status().catch(error => {
      if (error.name !== 'AbortError')
        setFeedback({ text: error.message || 'Registration is temporarily unavailable. Reload to retry.', link: null, error: false });
    });
    return () => controller.abort();
  }, [mode, endpoint, hidden, status]);

  // Capacity mode: the backend is authoritative; this only explains availability (every 20 s).
  useEffect(() => {
    if (mode !== 'capacity' || hidden) {
      setCapacity(null);
      return undefined;
    }
    const controller = new AbortController();
    let timer;
    setSubmit(value => ({ ...value, disabled: true }));
    setCapacity('');
    async function refresh() {
      try {
        if (document.hidden) return;
        const response = await fetch(endpoint, { credentials: 'same-origin', cache: 'no-store', signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'Registration availability could not be checked.');
        setSubmit({
          disabled: data.registered || !data.eligible,
          text: data.registered ? 'Already registered' : data.full ? 'Full capacity' : 'Register for event'
        });
        setCapacity(data.capacity == null ? data.message : `${data.message} ${data.registeredCount} of ${data.capacity} places taken.`);
      } catch (error) {
        if (error.name !== 'AbortError') {
          setCapacity(error.message);
          setSubmit(value => ({ ...value, disabled: true }));
        }
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 20000);
      }
    }
    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [mode, endpoint, hidden]);

  useEffect(() => {
    if (mode === 'public') {
      setSubmit({ text: 'Register for event', disabled: false });
      setFeedback({ text: '', link: null, error: false });
    }
  }, [mode, endpoint]);

  async function write(method) {
    if (busy.current) return;
    busy.current = true;
    setSubmit(value => ({ ...value, disabled: true }));
    setFeedback({ text: method === 'POST' ? 'Registering…' : 'Cancelling…', link: null, error: false });
    try {
      // A slow or dropped answer must not leave the button spinning; the server may still have saved it.
      const timeout = AbortSignal.timeout ? AbortSignal.timeout(30000) : null;
      const headers = { 'Content-Type': 'application/json', ...(method === 'DELETE' ? { 'X-Miu-Silent': '1' } : {}) };
      const response = await fetch(endpoint, {
        method,
        credentials: 'same-origin',
        headers,
        body: '{}',
        signal: timeout && AbortSignal.any ? AbortSignal.any([signal.current, timeout]) : signal.current
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.registered !== (method === 'POST')) throw new Error(data.message || 'Could not confirm registration.');
      await status();
      if (method === 'POST' && data.registered)
        setFeedback({ text: data.alreadyRegistered ? 'You are registered.' : data.message, link: null, error: false });
      if (method === 'DELETE' && data.cancelled === true) {
        showSavedToast({
          title: 'Registration cancelled',
          undoLabel: 'Undo',
          undoneTitle: 'Registration restored',
          onUndo: async () => {
            const res = await fetch(endpoint, {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'Content-Type': 'application/json', 'X-Miu-Silent': '1' },
              body: '{}'
            });
            const restored = await res.json().catch(() => ({}));
            if (!res.ok || restored.registered !== true) throw new Error(restored.message || 'Could not restore registration.');
            await status();
          }
        });
      }
    } catch (error) {
      if (signal.current?.aborted) return;
      const message =
        error.name === 'TimeoutError' ? 'The server is taking too long to answer.' : error.message || 'Could not confirm registration.';
      // Show what the server actually stored instead of a stale or disabled button.
      let after;
      try {
        after = await status();
      } catch {
        setSubmit(value => ({ ...value, disabled: false }));
      }
      if (after === null) return; // needs sign-in: status() already said so
      setFeedback({ text: after?.registered && method === 'POST' ? 'You are registered.' : message, link: null, error: false });
    } finally {
      busy.current = false;
    }
  }

  async function submitPublic() {
    setFeedback({ text: '', link: null, error: false });
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), email: email.trim() })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.registered !== true) throw new Error(result.message || 'This form was not saved. Please try again.');
      setFeedback({
        text: result.message || 'You are registered.',
        link: {
          href: '/pages/attendance-qr.html?source=miu&clubId=0&eventIndex=' + encodeURIComponent(qrEventId),
          text: ' Show my attendance QR'
        },
        error: false
      });
      setName('');
      setEmail('');
    } catch (error) {
      setFeedback({ text: error.message || 'This form was not saved. Please try again.', link: null, error: true });
    }
  }

  function onSubmit(event) {
    event.preventDefault();
    if (mode === 'student') {
      if (student.needsSignIn) {
        window.location.assign(signInUrl());
        return;
      }
      void write('POST');
    } else void submitPublic();
  }

  const studentMode = mode === 'student';
  return (
    <>
      <form id={formId} hidden={hidden} className={studentMode ? 'student-event-registration-active' : undefined} onSubmit={onSubmit}>
        <div className="field-group" hidden={studentMode} style={studentMode ? { display: 'none' } : undefined}>
          <label htmlFor={`${idPrefix}Name`}>Your name</label>
          <input
            id={`${idPrefix}Name`}
            name="name"
            placeholder="Full name"
            autoComplete="name"
            required={!studentMode}
            value={name}
            onChange={event => setName(event.target.value)}
          />
        </div>
        <div className="field-group" hidden={studentMode} style={studentMode ? { display: 'none' } : undefined}>
          <label htmlFor={`${idPrefix}Email`}>University email</label>
          <input
            id={`${idPrefix}Email`}
            name="email"
            type="email"
            placeholder="example@miuegypt.edu.eg"
            autoComplete="email"
            required={!studentMode}
            value={email}
            onChange={event => setEmail(event.target.value)}
          />
        </div>
        <button className="primary-btn" type="submit" disabled={submit.disabled}>
          {submit.text}
        </button>
        {studentMode && (
          <a className="secondary-btn" data-student-qr="" hidden={!student.qr} href={qrHref(endpoint, student.eventRequestId)}>
            Show my attendance QR
          </a>
        )}
        {studentMode && (
          <button
            type="button"
            className="secondary-btn"
            data-student-cancel=""
            hidden={!student.cancel}
            onClick={async () => {
              if (await confirmAction('Cancel your registration for this event?')) void write('DELETE');
            }}
          >
            Cancel registration
          </button>
        )}
        {capacity !== null && mode === 'capacity' && (
          <p data-public-capacity="" role="status">
            {capacity}
          </p>
        )}
      </form>
      <p id={feedbackId} className={'admin-feedback' + (feedback.error ? ' is-error' : '')} aria-live="polite">
        {feedback.text}
        {feedback.link && <a href={feedback.link.href}>{feedback.link.text}</a>}
      </p>
    </>
  );
}
