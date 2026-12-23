// The page at /pages/event-reports.html, served by Express (services/platform/react-pages.js) from this file.
import { useEffect, useState } from 'react';
import { FloatingBack } from '../../components/shared/floating-back.jsx';
import { asset, CoreStyles, SiteFont } from '../../components/shared/page-head.jsx';
export const htmlProps = { "lang": "en" };

export function Head() {
  return (
    <>
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
      <title>{"Semester event reports · MIU Activities"}</title>
      <SiteFont />
      <CoreStyles />
      <link rel="stylesheet" href={asset('/assets/css/pages/event-reports.css')} />
      <script src={asset('/assets/js/shared.js')}></script>
      <script src={asset('/assets/js/search-text.js')}></script>
      <script src={asset('/assets/js/theme.js')} defer></script>
      <script src={asset('/assets/js/inline-actions.js')} defer></script>
      <link rel="stylesheet" href={asset('/assets/css/site-polish.css')} />
      <link rel="stylesheet" href={asset('/assets/css/redesign.css')} />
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
      {' '}
      <div id="site-footer"></div>
    </>
  );
}

// React logic: renders into <main data-react-root>. Dashboards embed it through window.mountEventReports.
export const panel = 'mountEventReports';
const FIELDS = { summary: 'Event summary', objectives: 'Objectives', activities: 'Activities', outcomes: 'Outcomes', lessonsLearned: 'Lessons learned' };
const count = value => value === null ? 'Unavailable' : String(value);
const when = value => new Date(value).toLocaleString();

async function api(path, options) {
  const response = await fetch('/api/event-reports' + path, { credentials: 'same-origin', ...options });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Reporting request failed.');
  return data;
}

function EventReport({ event, role, onSave }) {
  const report = event.report;
  const [busy, setBusy] = useState(false);
  const editable = role === 'president' && (!report || ['draft', 'changes_requested'].includes(report.status));
  const review = role === 'supervisor' && report?.status === 'submitted';

  async function submit(e) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    body.status = e.nativeEvent.submitter.value;
    body.revision = report?.revision || 0;
    setBusy(true);
    try { await onSave(event.key, body); }
    finally { setBusy(false); }
  }

  return (
    <article className="event-report">
      <h2>{event.title}</h2>
      <p>{event.date} · {report?.status || 'No report'}</p>
      <p>Registered attendees: {count(event.statistics.registered)} · Verified attendance: {count(event.statistics.verified)}</p>
      <p>Auto-calculated from recorded check-ins (not final approval).</p>
      {report && <p>Submitted: {report.submittedAt ? when(report.submittedAt) : 'Not submitted'} · Updated: {when(report.updatedAt)}</p>}
      {!editable && Object.entries(FIELDS).map(([key, title]) => (
        <dl key={key}><dt>{title}</dt><dd>{report?.[key] || 'No report supplied'}</dd></dl>
      ))}
      {report?.history?.length > 0 && (
        <details>
          <summary>Report history</summary>
          {report.history.map((h, index) => <p key={index}>{when(h.at)} · {h.action} · {h.actor}{h.note ? ': ' + h.note : ''}</p>)}
        </details>
      )}
      {(editable || review) && (
        <form onSubmit={submit}>
          {editable && Object.entries(FIELDS).map(([key, title]) => (
            <label key={key}>{title}<textarea name={key} maxLength={5000} defaultValue={report?.[key] || ''} /></label>
          ))}
          {review && <label>Review note<textarea name="note" required maxLength={2000} /></label>}
          <div className="report-actions">
            {(review ? [['reviewed', 'Mark reviewed'], ['changes_requested', 'Request changes']] : [['draft', 'Save draft'], ['submitted', 'Submit report']]).map(([status, title]) => (
              <button key={status} type="submit" value={status} className="primary-btn" disabled={busy}>{title}</button>
            ))}
          </div>
        </form>
      )}
    </article>
  );
}

export function App({ standalone, onReady }) {
  const [clubs, setClubs] = useState(null);
  const [role, setRole] = useState('');
  const [feedback, setFeedback] = useState('Loading authorized clubs…');
  const [filters, setFilters] = useState({ clubId: '', start: '', end: '' });
  const [loaded, setLoaded] = useState(null);
  const [data, setData] = useState(null);

  useEffect(() => {
    api('/clubs').then(result => {
      setRole(result.role);
      setClubs(result.clubs);
      if (result.clubs.length) setFilters(current => ({ ...current, clubId: String(result.clubs[0].id) }));
      setFeedback(result.clubs.length ? 'Select the official semester dates to begin.' : 'No authorized clubs are available.');
    }).catch(error => setFeedback(error.message)).finally(onReady);
  }, []);

  async function load(query) {
    setFeedback('Loading reports…');
    setData(null);
    const result = await api(`/clubs/${query.clubId}?${new URLSearchParams({ start: query.start, end: query.end })}`);
    setData(result);
    setFeedback('Reports loaded.');
  }

  async function submitFilters(e) {
    e.preventDefault();
    const query = { ...filters };
    setLoaded(query);
    try { await load(query); } catch (error) { setFeedback(error.message); }
  }

  async function saveReport(key, body) {
    try {
      await api(`/clubs/${loaded.clubId}/events/${encodeURIComponent(key)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      await load(loaded);
    } catch (error) { setFeedback(error.message); }
  }

  const set = key => e => setFilters(current => ({ ...current, [key]: e.target.value }));
  const o = data?.overview;
  const content = (
    <>
      <h1>Semester event reports</h1>
      <p>Enter the semester start and end dates.</p>
      <form id="reportFilters" className="report-filters" onSubmit={submitFilters}>
        <label>Club<select id="reportClub" required disabled={!clubs?.length} value={filters.clubId} onChange={set('clubId')}>
          {clubs?.map(club => <option key={club.id} value={club.id}>{club.name}</option>)}
        </select></label>
        <label>Period start<input id="reportStart" type="date" required value={filters.start} onChange={set('start')} /></label>
        <label>Period end<input id="reportEnd" type="date" required value={filters.end} onChange={set('end')} /></label>
        <button className="primary-btn" type="submit">Load semester</button>
      </form>
      <p id="reportFeedback" role="status" aria-live="polite">{feedback}</p>
      <div id="reportOverview">
        {o && <>
          <div className="report-metrics">
            <span>{o.events} events</span><span>{o.reported} reports submitted</span>
            <span>{o.registered} registrations in available records</span><span>{o.verified} verified check-ins in available records</span>
          </div>
          <p>{o.missingRegistration} events lack registration data; {o.missingAttendance} lack attendance data. Totals count event participations, not unique students. {data.undatedEvents} club events have missing or invalid dates and cannot be assigned to this period.</p>
        </>}
      </div>
      <div id="reportEvents">
        {data && !data.events.length && <p>No events fall within this period.</p>}
        {data?.events.map(event => <EventReport key={event.key + ':' + (event.report?.revision || 0)} event={event} role={role} onSave={saveReport} />)}
      </div>
    </>
  );
  return standalone ? <><FloatingBack /><section className="committee-card">{content}</section></> : content;
}
