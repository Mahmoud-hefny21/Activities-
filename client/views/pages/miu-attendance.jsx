// The page at /pages/miu-attendance.html, served by Express (services/platform/react-pages.js) from this file.
import { useEffect, useRef, useState } from 'react';
import { asset, CoreStyles, SiteFont } from '../../components/shared/page-head.jsx';
export const htmlProps = { "lang": "en" };
export const bodyProps = { "className": "miu-attendance-page" };

export function Head() {
  return (
    <>
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
      <title>{"MIU event attendance · MIU Activities"}</title>
      <SiteFont />
      <CoreStyles />
      <link rel="stylesheet" href={asset('/assets/css/pages/event-reports.css')} />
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
      {' '}
      <main className="app-container event-reports" data-react-root></main>
      <div id="site-footer"></div>
    </>
  );
}

// React logic: renders into <main data-react-root>. Dashboards embed it through window.mountMiuAttendance.
export const panel = 'mountMiuAttendance';
const MAX_TEAMS = 20;
const todayCairo = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
const confirmAction = message => (window.miuConfirmAction || window.confirm)(message);
let nextTeamId = 1;
const newTeam = () => ({ id: nextTeamId++, supervisor: '', usher: '' });

export function App({ standalone, onReady }) {
  const api = useRef(window.MiuUI.createJsonClient({
    defaults: { credentials: 'same-origin', cache: 'no-store', siteStartupNonBlocking: true },
    fallbackMessage: 'The request could not be completed.', tolerateInvalidJson: true, includeStatus: false
  })).current;
  const [events, setEvents] = useState(null);
  const [eventId, setEventId] = useState('');
  const [teams, setTeams] = useState(() => [newTeam()]);
  const [feedback, setFeedback] = useState('Loading eligible events');
  const [starting, setStarting] = useState(false);
  const [result, setResult] = useState(null);
  const [ending, setEnding] = useState(false);
  const listRef = useRef(null);
  const focusNewTeam = useRef(false);

  async function load() {
    try {
      const data = await api('/api/report-downloads/events?clubId=0&period=all&audience=all_students');
      const eligible = data.events.filter(event => event.attendanceEnabled === true && event.date === todayCairo());
      setEvents(eligible);
      setEventId('');
      setFeedback(eligible.length ? 'Choose the event and add one or more attendance teams.' : data.message || 'No MIU events are configured for attendance today.');
    } catch (error) { setFeedback(error.message); }
  }

  useEffect(() => { load().finally(onReady); }, []);
  useEffect(() => {
    if (!focusNewTeam.current) return;
    focusNewTeam.current = false;
    listRef.current?.querySelector('.miu-assignment-row:last-child input')?.focus();
  }, [teams.length]);

  const selectedEvent = events?.find(event => String(event.attendanceId) === eventId);
  const titleOf = event => String(event.title || 'MIU event');

  function updateTeam(id, key, value) {
    setTeams(current => current.map(team => team.id === id ? { ...team, [key]: value } : team));
  }
  function addTeam() {
    if (teams.length >= MAX_TEAMS) return;
    focusNewTeam.current = true;
    setTeams(current => [...current, newTeam()]);
  }

  async function assign(e) {
    e.preventDefault();
    if (!selectedEvent) return;
    setStarting(true);
    setFeedback('Validating accounts and assigning attendance teams');
    try {
      const assignments = teams.map(team => ({ supervisorEmail: team.supervisor.trim(), attendanceTakerEmail: team.usher.trim() }));
      const response = await api('/api/club/attendance-sessions', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clubId: 0, itemType: 'event', eventRequestId: Number(eventId), assignments }) });
      setResult({ eventId: Number(eventId), title: titleOf(selectedEvent), ...response });
      setFeedback('Attendance teams are assigned. Each usher can now accept the task from their account.');
    } catch (error) { setFeedback(error.message); }
    finally { setStarting(false); }
  }

  async function end() {
    if (!result?.eventId || !await confirmAction('End attendance for this MIU event and close all assigned scanner lanes?')) return;
    setEnding(true);
    try {
      await api(`/api/miu/attendance-events/${encodeURIComponent(result.eventId)}/end`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      setResult(null);
      setFeedback('Attendance ended and sent to the assigned Faculty Advisors for review.');
      await load();
    } catch (error) { setFeedback(error.message); }
    finally { setEnding(false); }
  }

  const count = result?.assignmentsCreated;
  return (
    <section className="committee-card miu-attendance-card">
      {standalone && <a className="secondary-btn" href="/admin" data-history-back>← Back</a>}
      <h1>MIU event attendance</h1>
      <a className="secondary-btn" href="/pages/attendance-scanner.html">Open attendance scanner &amp; capacity</a>
      <p className="miu-attendance-lead">Assign Faculty Advisors (approve) and Ushers (scan) per entrance.</p>
      <form id="miuAttendanceForm" className="miu-attendance-form" onSubmit={assign}>
        <label>MIU event
          <select id="miuAttendanceEvent" required value={eventId} onChange={e => setEventId(e.target.value)}>
            <option value="">{!events ? 'Loading events' : events.length ? 'Choose an MIU event' : 'No eligible events today'}</option>
            {events?.map(event => {
              const title = titleOf(event);
              return <option key={event.attendanceId} value={String(event.attendanceId)} title={title}>{title.length > 48 ? `${title.slice(0, 45)}…` : title} · {event.date}</option>;
            })}
          </select>
          <small id="miuAttendanceEventDetails" className="miu-attendance-event-details" hidden={!selectedEvent}>
            {selectedEvent && `${selectedEvent.attendanceAudience === 'members' ? 'MIU club members' : 'All university students'} · ${selectedEvent.location || 'MIU'}`}
          </small>
        </label>
        <div className="miu-assignment-heading"><h2>Attendance teams</h2><p>Up to 20 teams (one per entrance).</p></div>
        <div id="miuAttendanceAssignments" className="miu-assignment-list" ref={listRef}>
          {teams.map((team, index) => (
            <fieldset className="miu-assignment-row" key={team.id}>
              <legend>Team {index + 1}</legend>
              <label><span className="miu-role-badge is-supervisor">Faculty Advisor</span>
                <input data-supervisor-email type="email" required maxLength={254} autoComplete="email" placeholder="advisor@miuegypt.edu.eg" value={team.supervisor} onChange={e => updateTeam(team.id, 'supervisor', e.target.value)} />
              </label>
              <label><span className="miu-role-badge is-usher">Usher</span>
                <input data-usher-email type="email" required maxLength={254} autoComplete="email" placeholder="student@miuegypt.edu.eg" value={team.usher} onChange={e => updateTeam(team.id, 'usher', e.target.value)} />
              </label>
              <button className="miu-remove-assignment secondary-btn" type="button" aria-label={`Remove team ${index + 1}`} hidden={teams.length === 1}
                onClick={() => setTeams(current => current.filter(item => item.id !== team.id))}>Remove</button>
            </fieldset>
          ))}
        </div>
        <div className="miu-attendance-actions">
          <button id="miuAttendanceAdd" className="secondary-btn" type="button" disabled={teams.length >= MAX_TEAMS} aria-disabled={String(teams.length >= MAX_TEAMS)} onClick={addTeam}>+ Add another attendance team</button>
          <button id="miuAttendanceStart" className="primary-btn" type="submit" disabled={!events?.length || starting}>Assign teams</button>
        </div>
      </form>
      <p id="miuAttendanceFeedback" role="status" aria-live="polite">{feedback}</p>
      <p className="miu-attendance-note">Ushers open <b>Attendance usher task</b> in their menu. All teams share one list.</p>
      <section id="miuAttendanceQr" className={'attendance-qr-result' + (result ? '' : ' hidden')} aria-live="polite">
        <h2 id="miuAttendanceTitle">{result?.title}</h2>
        <p id="miuAttendanceAssignmentsResult">{result && `${count} attendance team${count === 1 ? '' : 's'} assigned. Each usher scans student QR codes in their assigned lane; duplicate attendance is prevented.`}</p>
        <ul id="miuAttendanceAssignedList">
          {result?.sessions.map((session, index) => (
            <li key={index}>Team {index + 1} · Usher {session.assignedMemberEmail} · Faculty Advisor {session.assignedSupervisorEmail} · The usher accepts the task, takes their own attendance, then opens the scanner.</li>
          ))}
        </ul>
        <button id="miuAttendanceEnd" className="secondary-btn" type="button" disabled={ending} onClick={end}>End attendance</button>
      </section>
    </section>
  );
}
