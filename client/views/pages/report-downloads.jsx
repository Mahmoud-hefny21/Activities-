// The page at /pages/report-downloads.html, served by Express (services/platform/react-pages.js) from this file.
import { useEffect, useRef, useState } from 'react';
import { plural, semesterSoFar, shortDate } from '../../lib/helpers.js';
import { ToolHead } from '../../components/shared/page-head.jsx';
export const htmlProps = { lang: 'en' };

export const Head = () => <ToolHead title="Download reports · MIU Activities" styles={['pages/event-reports']} scripts={['layout']} />;

export function Body() {
  return (
    <>
      <div id="site-header"></div>
      <main className="app-container event-reports" data-react-root></main>
      <div id="site-footer"></div>
    </>
  );
}

// React logic: renders into <main data-react-root> (inside its card), into the admin dashboard's
// reports and attendance tools (embedded), and into dashboard panels via
// window.mountReportDownloads(root, kind, audience) (client/lib/report-dashboard-panels.mjs), where it
// renders the card's contents only. kind = 'reports' (Excel workbook) or 'attendance' (per-event
// sheets); audience 'all_students' = open event attendance.
export const panel = 'mountReportDownloads';
export const panelProps = (kind, audience) => ({ kind, audience });
export function pageProps() {
  const tool = document.body.dataset.tool;
  return {
    card: true,
    kind: ['attendance', 'open-attendance'].includes(tool) ? 'attendance' : new URLSearchParams(location.search).get('type') || 'reports',
    audience: tool === 'open-attendance' ? 'all_students' : undefined
  };
}

export async function save(path) {
  const response = await fetch('/api/report-downloads' + path, { credentials: 'same-origin' });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.message);
  }
  const blob = await response.blob(),
    url = URL.createObjectURL(blob),
    link = document.createElement('a');
  link.href = url;
  link.download = response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1] || 'event-sheet.csv';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return response.headers.get('X-Export-Empty') || '';
}

function EventCard({ item, hidden, openAudience, params, setFeedback }) {
  const [busy, setBusy] = useState('');
  const sheets = openAudience
    ? [['verified', 'Download open event attendance']]
    : [
        ['verified', 'Download attendance sheet'],
        ['registered', 'Registrations only (not attendance)']
      ];
  async function download(sheet) {
    setBusy(sheet);
    const query = new URLSearchParams(params);
    query.set('clubId', item.clubId);
    query.set('eventKey', item.key);
    query.set('sheet', sheet);
    try {
      const empty = await save('/event-sheet.xlsx?' + query);
      setFeedback(
        empty === 'verified'
          ? `${item.title}: downloaded. No verified check-ins are recorded yet, so the sheet is empty.`
          : empty === 'registered'
            ? `${item.title}: downloaded. No registrations are recorded yet, so the sheet is empty.`
            : `${item.title}: download ready.`
      );
    } catch (error) {
      setFeedback(error.message);
    } finally {
      setBusy('');
    }
  }
  return (
    <article className="event-report" data-event={`${item.clubId}:${item.key}`} hidden={hidden}>
      <h2>{item.title}</h2>
      <p>{[item.clubName, shortDate(item.date)].filter(Boolean).join(' · ')}</p>
      <p>{`${plural(item.verifiedCount ?? 0, 'verified check-in')}${item.source === 'attendance' ? ' · From existing attendance records' : ''}`}</p>
      <div className="report-actions">
        {sheets.map(([sheet, title]) => (
          <button
            key={sheet}
            type="button"
            className={sheet === 'verified' ? 'primary-btn' : 'secondary-btn'}
            disabled={busy === sheet}
            onClick={() => download(sheet)}
          >
            {title}
          </button>
        ))}
      </div>
    </article>
  );
}

export function App({ kind, audience, card = false, onReady }) {
  const attendance = kind === 'attendance';
  const openAudience = attendance && (audience || new URLSearchParams(location.search).get('audience')) === 'all_students';
  const [clubs, setClubs] = useState(null);
  const [values, setValues] = useState({ clubId: '', period: attendance ? 'all' : 'range', year: '', ...semesterSoFar() });
  const [feedback, setFeedback] = useState('Loading download permissions…');
  const [buttonDisabled, setButtonDisabled] = useState(true);
  const [listing, setListing] = useState(null);
  const [eventValue, setEventValue] = useState('');
  const valuesRef = useRef(values);
  const run = useRef({ generation: 0, active: null, cache: new Map() });
  const title = attendance ? (openAudience ? 'Open event attendance sheets' : 'Club member attendance sheets') : 'Download event reports';

  useEffect(() => {
    if (location.pathname === '/pages/report-downloads.html') document.title = title + ' · MIU Activities';
    initialize().finally(() => onReady?.());
  }, []);

  async function loadEvents(params) {
    const key = params.toString(),
      cached = run.current.cache.get(key);
    if (cached && Date.now() - cached.at < 15000) return cached.data;
    run.current.active?.abort();
    const controller = new AbortController();
    run.current.active = controller;
    const deadline = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(`/api/report-downloads/events?${params}`, {
        credentials: 'same-origin',
        cache: 'no-store',
        signal: controller.signal,
        siteStartupNonBlocking: true
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not load events.');
      run.current.cache.set(key, { data, at: Date.now() });
      return data;
    } catch (error) {
      if (error.name === 'AbortError') throw new Error('Loading events timed out. Press Show events to retry.');
      if (!(error instanceof TypeError)) throw error;
      throw new Error('Could not connect to the server. Press Show events to retry.');
    } finally {
      clearTimeout(deadline);
    }
  }

  async function initialize() {
    try {
      const response = await fetch('/api/report-downloads/clubs', { credentials: 'same-origin', siteStartupNonBlocking: true });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message);
      if (!data[attendance ? 'attendance' : 'reports']) throw new Error('You do not have access to this download page.');
      const options = [...(data.clubs.length > 1 ? [{ id: 'all', name: 'All authorized clubs' }] : []), ...data.clubs];
      const enabled = data.clubs.length > 0;
      setClubs({ options, enabled });
      if (options.length) update({ clubId: String(options[0].id) }, false);
      setButtonDisabled(!enabled);
      setFeedback(enabled ? '' : 'No authorized clubs are available.');
      if (enabled && attendance) await loadSelected();
    } catch (error) {
      setFeedback(error.message || 'Could not load download permissions.');
    }
  }

  // Any change to the filters drops the shown events and any request still loading them.
  function update(patch, changed = true) {
    valuesRef.current = { ...valuesRef.current, ...patch };
    setValues(valuesRef.current);
    if (!changed) return;
    run.current.generation++;
    run.current.active?.abort();
    setListing(null);
    setEventValue('');
    setButtonDisabled(!clubs?.enabled);
  }

  async function loadSelected(event) {
    event?.preventDefault();
    const current = ++run.current.generation;
    setListing(null);
    const { clubId, period, year, start, end } = valuesRef.current;
    const params = new URLSearchParams({ clubId });
    if (attendance) params.set('audience', openAudience ? 'all_students' : 'members');
    if (attendance && period === 'all') params.set('period', 'all');
    else if (period === 'year') params.set('year', year);
    else {
      params.set('start', start);
      params.set('end', end);
    }
    setButtonDisabled(true);
    setFeedback(attendance ? 'Loading published events…' : 'Preparing download…');
    try {
      if (!attendance) {
        await save('/reports.xlsx?' + params);
        setFeedback('Download ready.');
        return;
      }
      const data = await loadEvents(params);
      if (run.current.generation !== current) return;
      setListing({ events: data.events, params, clubId });
      setEventValue(data.events.length ? `${data.events[0].clubId}:${data.events[0].key}` : '');
      setFeedback(data.events.length ? '' : data.message || 'No events in this period.');
    } catch (error) {
      if (run.current.generation === current) setFeedback(error.message || 'Download failed. Please retry.');
    } finally {
      if (run.current.generation === current) setButtonDisabled(false);
    }
  }

  const { period } = values;
  const year = period === 'year',
    all = period === 'all';
  const events = listing?.events || [];
  const content = (
    <>
      <h1 id="downloadTitle">{title}</h1>{' '}
      <p id="downloadIntro">
        {attendance
          ? openAudience
            ? 'Check-ins only, members and non-members.'
            : 'Member check-ins only.'
          : 'Summary, statistics and reports in Excel.'}
      </p>{' '}
      <form id="downloadForm" className="report-filters" onSubmit={loadSelected}>
        <label>
          Club
          <select
            id="downloadClub"
            required
            disabled={!clubs?.enabled}
            value={values.clubId}
            onChange={event => {
              update({ clubId: event.target.value });
              if (attendance && valuesRef.current.period === 'all') Promise.resolve().then(() => loadSelected());
            }}
          >
            {clubs?.options.map(club => (
              <option key={club.id} value={club.id}>
                {club.name}
              </option>
            ))}
          </select>
        </label>{' '}
        <label id="downloadEventLabel" hidden={!attendance}>
          Event
          <select id="downloadEvent" disabled={!events.length} value={eventValue} onChange={event => setEventValue(event.target.value)}>
            <option value="">
              {listing
                ? events.length
                  ? 'Select an event'
                  : 'No published events'
                : clubs
                  ? 'Select an event'
                  : 'Select a published event'}
            </option>
            {events.map(item => (
              <option key={`${item.clubId}:${item.key}`} value={`${item.clubId}:${item.key}`}>
                {`${item.title} · ${shortDate(item.date) || 'Date not set'} · ${plural(item.verifiedCount ?? 0, 'check-in')}${item.itemType === 'booth' ? ' · Booth' : ''}${String(item.clubId) !== listing.clubId ? ' · ' + item.clubName : ''}`}
              </option>
            ))}
          </select>
        </label>{' '}
        <label>
          Period
          <select id="downloadPeriod" value={period} onChange={event => update({ period: event.target.value })}>
            {attendance && <option value="all">All published events</option>}
            <option value="range">From date to date</option>
            <option value="year">Full calendar year</option>
          </select>
        </label>{' '}
        <label id="downloadYearLabel" hidden={!year}>
          Year
          <input
            id="downloadYear"
            type="number"
            min="1900"
            max="9998"
            step="1"
            disabled={!year}
            required={year}
            value={values.year}
            onChange={event => update({ year: event.target.value })}
          />
        </label>{' '}
        <label id="downloadStartLabel" hidden={year || all}>
          From
          <input
            id="downloadStart"
            type="date"
            required={!year && !all}
            disabled={year || all}
            value={values.start}
            onChange={event => update({ start: event.target.value })}
          />
        </label>{' '}
        <label id="downloadEndLabel" hidden={year || all}>
          To
          <input
            id="downloadEnd"
            type="date"
            required={!year && !all}
            disabled={year || all}
            value={values.end}
            onChange={event => update({ end: event.target.value })}
          />
        </label>{' '}
        <button id="downloadButton" className="primary-btn" type="submit" disabled={buttonDisabled}>
          {attendance ? 'Show events' : 'Download Excel report'}
        </button>
      </form>{' '}
      <p id="downloadFeedback" role="status" aria-live="polite">
        {feedback}
      </p>{' '}
      <div id="downloadEvents">
        {events.map(item => (
          <EventCard
            key={`${item.clubId}:${item.key}`}
            item={item}
            hidden={`${item.clubId}:${item.key}` !== eventValue}
            openAudience={openAudience}
            params={listing.params}
            setFeedback={setFeedback}
          />
        ))}
      </div>
    </>
  );
  return card ? <section className="committee-card">{content}</section> : content;
}
