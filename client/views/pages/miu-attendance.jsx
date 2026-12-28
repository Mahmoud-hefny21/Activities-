// The page at /pages/miu-attendance.html, served by Express (services/platform/react-pages.js) from this file.
import { confirmAction } from '../../components/shared/site-dialog.jsx';
import { useEffect, useRef, useState } from 'react';
import { ToolHead } from '../../components/shared/page-head.jsx';
import { attendancePage, cairoToday, MAX_USHERS, plural, teamAssignments } from '../../lib/helpers.js';
export const htmlProps = { lang: 'en' };
export const bodyProps = { className: 'miu-attendance-page' };

export const Head = () => (
  <ToolHead title="MIU event attendance · MIU Activities" styles={['pages/event-reports']} scripts={['pwa-register', 'layout']} />
);

export function Body() {
  return (
    <>
      <div id="site-header"></div>
      <main className="app-container event-reports" data-react-root></main>
      <div id="site-footer"></div>
    </>
  );
}

// React logic: renders into <main data-react-root>. Dashboards embed it through window.mountMiuAttendance.
export const panel = 'mountMiuAttendance';
let nextTeamId = 1;
const newTeam = () => ({ id: nextTeamId++, supervisor: '', ushers: [''] });

export function App({ standalone, onReady }) {
  const api = useRef(
    window.MiuUI.createJsonClient({
      defaults: { credentials: 'same-origin', cache: 'no-store', siteStartupNonBlocking: true },
      fallbackMessage: 'The request could not be completed.',
      tolerateInvalidJson: true,
      includeStatus: false
    })
  ).current;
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
      const eligible = data.events.filter(event => event.attendanceEnabled === true && event.date === cairoToday());
      setEvents(eligible);
      setEventId('');
      setFeedback('');
    } catch (error) {
      setFeedback(error.message);
    }
  }

  useEffect(() => {
    load().finally(onReady);
  }, []);
  useEffect(() => {
    if (!focusNewTeam.current) return;
    focusNewTeam.current = false;
    listRef.current?.querySelector('.miu-assignment-row:last-child input')?.focus();
  }, [teams.length]);

  const selectedEvent = events?.find(event => String(event.attendanceId) === eventId);
  const titleOf = event => String(event.title || 'MIU event');

  function updateTeam(id, key, value) {
    setTeams(current => current.map(team => (team.id === id ? { ...team, [key]: value } : team)));
  }
  function addTeam() {
    focusNewTeam.current = true;
    setTeams(current => [...current, newTeam()]);
  }

  async function assign(e) {
    e.preventDefault();
    if (!selectedEvent) return;
    setStarting(true);
    setFeedback('');
    try {
      const response = await api('/api/club/attendance-sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clubId: 0, itemType: 'event', eventRequestId: Number(eventId), assignments: teamAssignments(teams) })
      });
      setResult({ eventId: Number(eventId), title: titleOf(selectedEvent), ...response });
      setFeedback('Teams assigned.');
    } catch (error) {
      setFeedback(error.message);
    } finally {
      setStarting(false);
    }
  }

  async function end() {
    if (
      !result?.eventId ||
      !(await confirmAction(
        'End attendance for this MIU event and close all assigned scanner lanes? Anyone who leaves from now on has full attendance.'
      ))
    )
      return;
    setEnding(true);
    try {
      await api(`/api/miu/attendance-events/${encodeURIComponent(result.eventId)}/end`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}'
      });
      setResult(null);
      setFeedback('Attendance ended and sent for review.');
      await load();
    } catch (error) {
      setFeedback(error.message);
    } finally {
      setEnding(false);
    }
  }

  const count = result?.assignmentsCreated,
    full = teamAssignments(teams).length >= MAX_USHERS;
  return (
    <section className="committee-card miu-attendance-card">
      {standalone && (
        <a className="secondary-btn" href="/admin" data-history-back>
          ← Back
        </a>
      )}
      <header className="miu-attendance-head">
        <h1>MIU event attendance</h1>
        <a
          className="secondary-btn"
          href={eventId ? attendancePage('attendance-scanner', { clubId: 0, eventRequestId: eventId }) : '/pages/attendance-scanner.html'}
        >
          Open scanner
        </a>
      </header>
      <form id="miuAttendanceForm" className="miu-attendance-form" onSubmit={assign}>
        <label>
          MIU event
          <select id="miuAttendanceEvent" required value={eventId} onChange={e => setEventId(e.target.value)}>
            <option value="">{!events ? 'Loading events' : events.length ? 'Choose an MIU event' : 'No eligible events today'}</option>
            {events?.map(event => {
              const title = titleOf(event);
              return (
                <option key={event.attendanceId} value={String(event.attendanceId)} title={title}>
                  {title.length > 48 ? `${title.slice(0, 45)}…` : title} · {event.date}
                </option>
              );
            })}
          </select>
          <small id="miuAttendanceEventDetails" className="miu-attendance-event-details" hidden={!selectedEvent}>
            {selectedEvent &&
              `${selectedEvent.attendanceAudience === 'members' ? 'MIU club members' : 'All university students'} · ${selectedEvent.location || 'MIU'}`}
          </small>
        </label>
        <div className="miu-assignment-heading">
          <h2>Attendance teams</h2>
          <p>One per entrance, up to {MAX_USHERS} ushers.</p>
        </div>
        <div id="miuAttendanceAssignments" className="miu-assignment-list" ref={listRef}>
          {teams.map((team, index) => (
            <fieldset className="miu-assignment-row" key={team.id}>
              <legend>Team {index + 1}</legend>
              <label>
                <span className="miu-role-badge is-supervisor">Faculty Advisor</span>
                <input
                  data-supervisor-email
                  type="email"
                  required
                  maxLength={254}
                  autoComplete="email"
                  placeholder="advisor@miuegypt.edu.eg"
                  value={team.supervisor}
                  onChange={e => updateTeam(team.id, 'supervisor', e.target.value)}
                />
              </label>
              <div className="miu-team-ushers">
                <span className="miu-role-badge is-usher">Ushers</span>
                {team.ushers.map((usher, position) => (
                  <div key={position}>
                    <input
                      data-usher-email
                      type="email"
                      required
                      maxLength={254}
                      autoComplete="email"
                      aria-label={`Usher ${position + 1} of team ${index + 1}`}
                      placeholder="student@miuegypt.edu.eg"
                      value={usher}
                      onChange={e =>
                        updateTeam(
                          team.id,
                          'ushers',
                          team.ushers.map((item, at) => (at === position ? e.target.value : item))
                        )
                      }
                    />
                    {team.ushers.length > 1 && (
                      <button
                        type="button"
                        className="secondary-btn"
                        aria-label={`Remove usher ${position + 1} of team ${index + 1}`}
                        onClick={() =>
                          updateTeam(
                            team.id,
                            'ushers',
                            team.ushers.filter((_, at) => at !== position)
                          )
                        }
                      >
                        &times;
                      </button>
                    )}
                  </div>
                ))}
                <button
                  type="button"
                  className="secondary-btn"
                  disabled={full}
                  onClick={() => updateTeam(team.id, 'ushers', [...team.ushers, ''])}
                >
                  + Add usher
                </button>
              </div>
              <button
                className="miu-remove-assignment secondary-btn"
                type="button"
                aria-label={`Remove team ${index + 1}`}
                hidden={teams.length === 1}
                onClick={() => setTeams(current => current.filter(item => item.id !== team.id))}
              >
                Remove
              </button>
            </fieldset>
          ))}
        </div>
        <div className="miu-attendance-actions">
          <button id="miuAttendanceAdd" className="secondary-btn" type="button" disabled={full} onClick={addTeam}>
            + Add team
          </button>
          <button id="miuAttendanceStart" className="primary-btn" type="submit" disabled={!events?.length || starting}>
            Assign teams
          </button>
        </div>
      </form>
      <p id="miuAttendanceFeedback" role="status" aria-live="polite">
        {feedback}
      </p>
      <section id="miuAttendanceQr" className={'attendance-qr-result' + (result ? '' : ' hidden')} aria-live="polite">
        <h2 id="miuAttendanceTitle">{result?.title}</h2>
        <p id="miuAttendanceAssignmentsResult">{result && `${plural(count, 'usher')} assigned.`}</p>
        <ul id="miuAttendanceAssignedList">
          {result?.sessions.map((session, index) => (
            <li key={index}>
              Usher {session.assignedMemberEmail} · Faculty Advisor {session.assignedSupervisorEmail}
            </li>
          ))}
        </ul>
        <button id="miuAttendanceEnd" className="secondary-btn" type="button" disabled={ending} onClick={end}>
          End attendance
        </button>
      </section>
    </section>
  );
}
