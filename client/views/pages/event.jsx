// The page at /pages/event.html, served by Express (services/platform/react-pages.js) from this file.
import { useEffect, useRef, useState } from 'react';
import { EventRegistration } from '../../components/content/event-registration.jsx';
import { EventCompletion } from '../../components/content/event-completion.jsx';
import { useLiveRefresh, siteTime } from '../../components/content/public-content.jsx';
import { CollabAttribution } from '../../components/content/collaboration.jsx';
import { StudentFeedbackForm } from '../../components/content/student-feedback.jsx';
import { asset, AppIcons, CoreScripts, CoreStyles, FontNoscript, FontPreconnect, FontPreload, PageMeta } from '../../components/shared/page-head.jsx';
export const htmlProps = { "lang": "en" };
export const bodyProps = { "className": "dedicated-event-body" };

export function Head() {
  return (
    <>
      <PageMeta />
      <CoreScripts />
      <script src={asset('/assets/js/public-live-data.js')}></script>
      <title>{"Event - MIU Activities"}</title>
      <FontPreconnect />
      <FontPreload />
      <script src={asset('/assets/js/inline-actions.js')} defer></script>
      <FontNoscript />
      <CoreStyles />
      <link rel="stylesheet" href={asset('/assets/css/pages/events.css')} />
      <AppIcons />
      <script defer src={asset('/assets/js/pwa-register.js')}></script>
      <link rel="stylesheet" href={asset('/assets/css/modal-controls.css')} />
      <link rel="stylesheet" href={asset('/assets/css/site-polish.css')} />
      <link rel="stylesheet" href={asset('/assets/css/redesign.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/portal-details.css')} />
    </>
  );
}

export function Body() {
  return (
    <>
      <div className="page-shell">
        <div id="site-header"></div>
        {' '}
        <main className="app-container dedicated-event-page" data-react-root></main>
      </div>
      {' '}
      <div id="site-footer"></div>
      <script src={asset('/assets/js/layout.js')} defer></script>
      <script src={asset('/assets/js/theme.js')} defer></script>
    </>
  );
}

// React logic: renders into <main data-react-root>. ?club=&event= is a club event,
// ?university= an MIU / faculty event (refreshed live); ?from=calendar points Back at the calendar.
function readParams() {
  const params = new URLSearchParams(location.search);
  const back = { href: '/pages/events.html', text: 'Back to events' };
  if (params.get('from') === 'calendar') {
    const year = Number(params.get('year')), month = Number(params.get('month')), day = Number(params.get('day'));
    if (Number.isInteger(year) && Number.isInteger(month) && month >= 0 && month < 12 && Number.isInteger(day) && day >= 1 && day <= 31) {
      back.href = `/?calendarYear=${year}&calendarMonth=${month}&calendarDay=${day}`;
      back.text = 'Back to calendar';
    }
  }
  return { clubId: Number(params.get('club')), eventIndex: Number(params.get('event')), universityId: Number(params.get('university')), back };
}

function dateParts(value) {
  const isCalendarDate = /^\d{4}-\d{2}-\d{2}$/.test(value || '');
  const date = new Date(isCalendarDate ? `${value}T12:00:00` : value || '');
  if (!isCalendarDate || Number.isNaN(date.getTime())) return { text: value || 'Date to be announced', tile: null };
  const full = date.toLocaleDateString('en-US', { dateStyle: 'full' });
  return { text: full, tile: { value, full, month: date.toLocaleDateString('en-US', { month: 'short' }), day: String(date.getDate()).padStart(2, '0'), weekday: date.toLocaleDateString('en-US', { weekday: 'short' }) } };
}

// The event picture; a failed picture tries the next one (window.miuEventPictures order).
function EventImage({ event }) {
  const pictures = window.miuEventPictures(event, 1100);
  const [index, setIndex] = useState(0);
  const picture = pictures[index];
  return (
    <button id="eventPageImageTrigger" className="event-page-image-trigger" type="button" aria-label="Enlarge event image" aria-haspopup="dialog" hidden={!picture}
      onClick={() => window.openMiuEventPhoto(window.miuEventPictures(event, 1400)[index], event.title)}>
      {' '}
      <img id="eventPageImage" className={'event-page-image' + (picture?.isLogo === true ? ' university-brand-image' : '')} alt="" src={picture?.src}
        onError={() => setIndex(value => value + 1)} />
      {' '}
    </button>
  );
}

export function App() {
  const [{ clubId, eventIndex, universityId, back }] = useState(readParams);
  const university = Number.isInteger(universityId) && universityId > 0;
  const [status, setStatus] = useState('Loading event…');
  const [view, setView] = useState(null); // { event, clubName, imageEvent }
  const [profile, setProfile] = useState(null);
  const pending = useRef(null);
  const signature = useRef(null);

  useEffect(() => {
    fetch('/api/student-auth/profile?optional=1', { cache: 'no-store' })
      .then(response => response.status === 200 ? response.json() : null)
      .then(result => { if (result) setProfile(result); })
      .catch(() => {});
  }, []);

  const refreshUniversity = () => {
    if (pending.current) return pending.current;
    pending.current = (async () => {
      try {
        const response = await fetch('/api/university-content/' + universityId, { cache: 'no-store' });
        if (!response.ok) {
          if (response.status === 404) { signature.current = null; setView(null); }
          throw new Error(response.status === 404 ? 'This university event is no longer available.' : 'University event details are temporarily unavailable.');
        }
        const event = await response.json();
        const next = JSON.stringify(event);
        if (signature.current !== next) {
          signature.current = next;
          setView({ event, clubName: event.organization?.name || 'Misr International University', imageEvent: { ...event, university: true } });
          document.title = (event.title || 'University Event') + ' · MIU Activities';
        }
        setStatus('');
      } catch (error) {
        setStatus(error.message || 'Could not load this event right now.');
      } finally { pending.current = null; }
    })();
    return pending.current;
  };
  useLiveRefresh(() => university ? refreshUniversity() : undefined);

  useEffect(() => {
    if (university) { void refreshUniversity(); return; }
    if (!Number.isInteger(clubId) || !Number.isInteger(eventIndex) || clubId < 1 || eventIndex < 0) { setStatus('This event could not be found.'); return; }
    fetch('/api/clubs?media=links')
      .then(response => response.json())
      .then(clubs => {
        const club = Array.isArray(clubs) ? clubs.find(item => Number(item.id) === clubId) : null;
        const event = Array.isArray(club?.events) ? club.events[eventIndex] : null;
        if (!event) { setStatus('This event could not be found.'); return; }
        fetch(`/api/events/${encodeURIComponent(clubId)}/${encodeURIComponent(eventIndex)}/view`, { method: 'POST', cache: 'no-store' }).catch(() => {});
        setView({ event, clubName: club.name || '', imageEvent: { ...event, clubImage: club.image } });
        setStatus('');
        document.title = `${event.title || 'Event'} · MIU Activities`;
      })
      .catch(() => setStatus('Could not load this event right now.'));
  }, []);

  const event = view?.event;
  const date = event ? dateParts(event.date) : null;
  let audience = null, registration = null;
  if (event && university) {
    if (event.registrationEnabled === true) audience = event.attendanceAudience === 'members' ? 'Registration and QR check-in are limited to current members of any MIU club.' : 'Open to all university students, including non-members.';
    const endpoint = '/api/university-content/' + event.id + '/registrations';
    registration = { hidden: event.registrationEnabled !== true, endpoint, mode: 'student' };
  } else if (event) {
    if (event.registrationEnabled !== false) audience = event.attendanceAudience === 'members' ? 'Registration and QR check-in are limited to current club members.' : 'Open to all university students, including non-members.';
    registration = { hidden: event.registrationEnabled === false, mode: 'student',
      endpoint: `/api/events/${clubId}/${eventIndex}/registrations${event.requestId > 0 ? '?eventRequestId=' + event.requestId : ''}` };
  }

  return (
    <>
      <a id="eventBackLink" className="secondary-btn event-back-link page-back-control" href={back.href}>
        {' '}
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m15 18-6-6 6-6"></path>
        </svg>
        {' '}
        <span>{back.text}</span>
        {' '}
      </a>
      {' '}
      <p id="eventPageStatus" className="event-page-status" role="status" hidden={!status}>{status}</p>
      {' '}
      <article id="eventPageContent" className="event-page-content" hidden={!event}>
        {event && <EventImage key={signature.current || 'club'} event={view.imageEvent} />}
        {' '}
        <div className="event-page-copy">
          <div className="portal-event-heading">
            <time id="eventPageDateTile" className="portal-date" hidden={!date?.tile} dateTime={date?.tile?.value} aria-label={date?.tile?.full}>
              <span>{date?.tile?.month}</span>
              <strong>{date?.tile?.day}</strong>
              <span>{date?.tile?.weekday}</span>
            </time>
            {' '}
            <div>
              <h1 id="eventPageTitle">{event ? event.title || (university ? 'University event' : 'Event') : ''}</h1>
              <span id="eventPageClub" className="event-detail-club">{view?.clubName}<CollabAttribution collaborators={event?.collaborators} /></span>
            </div>
          </div>
          {' '}
          <p id="eventPageMeta" className="event-detail-meta">{event ? [date.text, siteTime(event.time), event.location].filter(Boolean).join(' · ') : ''}</p>
          {' '}
          <p id="eventPageAttendance" className="event-attendance-status" hidden={event?.attendanceEnabled !== true}>{event ? 'Attendance taken' : ''}</p>
          {' '}
          {audience && <p className="event-timeline-location">{audience}</p>}
          <section className="portal-event-about" aria-labelledby="eventPageAboutTitle" hidden={!event?.description}>
            <h2 id="eventPageAboutTitle">About the Event</h2>
            {' '}
            <p id="eventPageDescription" className="event-page-description">{event?.description || ''}</p>
          </section>
          {' '}
          {registration
            ? <EventRegistration key={registration.endpoint + registration.mode} mode={registration.mode} endpoint={registration.endpoint} hidden={registration.hidden} profile={profile} qrEventId={universityId} />
            : <EventRegistration mode="public" endpoint="" hidden={false} profile={profile} qrEventId={universityId} />}
        </div>
        {event && university && <div><StudentFeedbackForm kind="university" item={event} /></div>}
      </article>
      {' '}
      {!university && <EventCompletion clubId={clubId} eventIndex={eventIndex} />}
      {university && <section id="eventCompletion" className="event-completion" hidden aria-labelledby="eventCompletionTitle"></section>}
    </>
  );
}
