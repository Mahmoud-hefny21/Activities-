// The page at /pages/my-attendance-task.html, served by Express (services/platform/react-pages.js) from this file.
import { useEffect, useRef, useState } from 'react';
import { asset, CoreStyles, SiteFont } from '../../components/shared/page-head.jsx';
export const htmlProps = { "lang": "en" };

export function Head() {
  return (
    <>
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
      <title>{"Attendance usher task · MIU Activities"}</title>
      <SiteFont />
      <CoreStyles />
      <link rel="stylesheet" href={asset('/assets/css/pages/event-reports.css')} />
      <script src={asset('/assets/js/student-fields.js')}></script>
      <script src={asset('/assets/js/shared.js')}></script>
      <script src={asset('/assets/js/search-text.js')}></script>
      <script src={asset('/assets/js/theme.js')} defer></script>
      <script src={asset('/assets/js/inline-actions.js')} defer></script>
      <link rel="stylesheet" href={asset('/assets/css/site-polish.css')} />
      <link rel="stylesheet" href={asset('/assets/css/redesign.css')} />
      <script defer src={asset('/assets/js/pwa-register.js')}></script>
      <script src={asset('/assets/js/layout.js')} defer></script>
    </>
  );
}

export function Body() {
  return (
    <>
      <div id="site-header"></div>
      <main className="app-container event-reports" data-react-root></main>
      <div id="site-footer"></div>
    </>
  );
}

// React logic: renders into <main data-react-root>.
const PROFILE_FIELDS = [
  ['usherName', 'name', 'Full name', { autoComplete: 'name', maxLength: 160 }],
  ['usherUniversityId', 'universityId', 'MIU ID', { maxLength: 12, placeholder: 'e.g. 2024/06700', title: 'MIU ID like 2024/06700 (entry year / 5-digit number)' }],
  ['usherMajor', 'major', 'Major', { maxLength: 120 }]
];

export function App() {
  const api = useRef(window.MiuUI.createJsonClient({
    defaults: { credentials: 'same-origin', cache: 'no-store' },
    fallbackMessage: 'Could not load your task.', tolerateInvalidJson: true, includeStatus: false
  })).current;
  const [task, setTask] = useState(null);
  const [message, setMessage] = useState('Loading your task…');
  const [profile, setProfile] = useState({ name: '', universityId: '', major: '' });
  const [accepting, setAccepting] = useState(false);
  const [recording, setRecording] = useState(false);
  const [feedback, setFeedback] = useState('');

  async function load() {
    try {
      const { task: next } = await api('/api/miu-attendance-task');
      setTask(next || null);
      if (!next) { setMessage('No MIU attendance task is currently assigned to your account.'); return; }
      // Keep anything already typed; fill the rest from the profile.
      setProfile(current => Object.fromEntries(PROFILE_FIELDS.map(([, key]) => [key, current[key] || next.profile?.[key] || ''])));
      setMessage(next.accepted ? 'Task accepted. Take your attendance, then open the scanner to check in students.' : 'A university event team assigned this attendance task to your account.');
    } catch (error) { setMessage(error.message); }
  }

  useEffect(() => { void load(); }, []);

  async function accept() {
    setAccepting(true);
    try {
      const result = await api('/api/miu-attendance-task/accept', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      setMessage(result.message);
      await load();
    } catch (error) { setMessage(error.message); }
    finally { setAccepting(false); }
  }

  async function checkIn(e) {
    e.preventDefault();
    // "Check out" submits the same form once attendance is recorded.
    const checkout = e.nativeEvent?.submitter?.value === 'checkout';
    setRecording(true);
    setFeedback(checkout ? 'Recording your check-out…' : 'Recording your attendance…');
    try {
      const result = await api('/api/miu-attendance-task/check-in', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(checkout ? { ...profile, action: 'checkout' } : profile) });
      if (result.savedToDatabase !== true) throw new Error(checkout ? 'Your check-out was not confirmed. Please try again.' : 'Your attendance was not confirmed. Please try again.');
      setFeedback(result.message);
      await load();
    } catch (error) { setFeedback(error.message); }
    finally { setRecording(false); }
  }

  // Assigned staff record only their own attendance. The name, MIU ID and major fields appear only
  // when the profile is missing one of them; otherwise one tap on "Take my attendance" is enough.
  const profileComplete = PROFILE_FIELDS.every(([, key]) => String(task?.profile?.[key] || '').trim());
  const recorded = Boolean(task?.attendanceAsUsher);

  return (
    <section className="committee-card">
      <h1>Attendance usher task</h1>
      <p id="usherTaskMessage" role="status" aria-live="polite">{message}</p>
      <section id="usherTask" hidden={!task}>
        <h2 id="usherTaskTitle">{task?.eventTitle}</h2>
        <p id="usherTaskDate">{task?.eventDate}</p>
        <p id="usherAttendanceStatus" role="status">
          {recorded ? 'Your attendance is recorded as an Usher.'
            : task?.accepted ? 'Tap "Take my attendance" to record your own attendance. It works only for you, on this device, on the event day.' : ''}
        </p>
        <form id="usherSelfCheckinForm" hidden={!task?.accepted} data-needs-details={String(!profileComplete)} onSubmit={checkIn}>
          {PROFILE_FIELDS.map(([id, key, label, attributes]) => [
            <label key={id + '-label'} htmlFor={id} hidden={profileComplete}>{label}</label>,
            <input key={id} id={id} name={key} required hidden={profileComplete} {...attributes} value={profile[key]} onChange={e => setProfile(current => ({ ...current, [key]: e.target.value }))} />
          ])}
          <button id="recordUsherAttendance" className="primary-btn" type="submit" disabled={recorded || recording}>{recorded ? 'Attendance recorded ✓' : 'Take my attendance'}</button>
          {recorded && <button id="checkoutUsherAttendance" className="secondary-btn" type="submit" value="checkout" formNoValidate disabled={recording || task?.checkedOut}>{task?.checkedOut ? 'Checked out ✓' : 'Check out'}</button>}
        </form>
        <div id="usherTaskActions">
          <button id="acceptUsherTask" className="primary-btn" type="button" hidden={Boolean(task?.accepted)} disabled={accepting} onClick={accept}>Accept task</button>
          {/* Step 1 is your own attendance; the scanner becomes the main button once it is recorded. */}
          <button id="openUsherQr" className={recorded ? 'primary-btn' : 'secondary-btn'} type="button" hidden={!task?.accepted} onClick={() => { location.href = '/pages/attendance-scanner.html'; }}>Open attendance scanner</button>
        </div>
        <p id="usherSelfCheckinFeedback" role="status" aria-live="polite">{feedback}</p>
        <div id="usherTaskQr" className="attendance-qr-canvas"></div>
        <p id="usherTaskCountdown" role="status"></p>
      </section>
    </section>
  );
}
