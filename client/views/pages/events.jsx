// The page at /pages/events.html, served by Express (services/platform/react-pages.js) from this file.
import { useState } from 'react';
import { HubCard, Meta, Pagination, SearchBox, image, siteTime, usePagedContent, useSavedVersion, icons } from '../../components/content/public-content.jsx';
import { CollabAttribution, CollabLogos } from '../../components/content/collaboration.jsx';
import { asset, AppIcons, CoreScripts, CoreStyles, FontNoscript, FontPreconnect, FontPreload, PageMeta } from '../../components/shared/page-head.jsx';
export const htmlProps = { "lang": "en" };

export function Head() {
  return (
    <>
      <PageMeta />
      <CoreScripts />
      <script src={asset('/assets/js/public-live-data.js')}></script>
      <title>{"Events - MIU Activities"}</title>
      <FontPreconnect />
      <FontPreload />
      <script src={asset('/assets/js/inline-actions.js')} defer></script>
      <FontNoscript />
      <CoreStyles />
      <link rel="stylesheet" href={asset('/assets/css/event-modal.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/events.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/public-listings.css')} />
      <AppIcons />
      <script defer src={asset('/assets/js/pwa-register.js')}></script>
      <script src={asset('/assets/js/event-popup-loader.js')} defer></script>
      <script src={asset('/assets/js/saved-content.js')} defer></script>
      <link rel="stylesheet" href={asset('/assets/css/modal-controls.css')} />
      <link rel="stylesheet" href={asset('/assets/css/content-pagination.css')} />
      <link rel="stylesheet" href={asset('/assets/css/site-polish.css')} />
      <link rel="stylesheet" href={asset('/assets/css/redesign.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/miu-hub.css')} />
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
        <main className="app-container catalog-page miu-hub-page" data-react-root></main>
      </div>
      {' '}
      <div id="site-footer"></div>
      <script src={asset('/assets/js/layout.js')} defer></script>
      <script src={asset('/assets/js/theme.js')} defer></script>
    </>
  );
}

// React logic: renders into <main data-react-root>. "All Events" uses the MIU Hub card with a
// sort menu; the page buttons stay under the list. The popup is the shared event popup
// (event-popup-loader.js, window.openEventModal).
const parseDate = value => {
  if (!value) return null;
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value || '') ? `${value}T12:00:00` : value);
  return Number.isNaN(d.getTime()) ? null : d;
};
const flatten = row => ({ ...row.item, clubId: row.club.id, clubName: row.item.organization?.name || row.club.name,
  clubImage: row.item.organization?.image || row.club.image, feedKey: row.feedKey,
  eventIndex: row.index, university: row.university, universityContentId: row.university ? row.item.id : undefined });
const organizerLogo = event => {
  const logo = event.organization?.image || event.clubImage;
  if (!window.isMiuEventLogo(logo)) return logo;
  return event.university ? logo : '';
};
const campusDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' });
const eventDay = (event, date) => /^\d{4}-\d{2}-\d{2}$/.test(event.date) ? event.date : campusDate.format(date);
const isUpcoming = event => {
  const date = parseDate(event.date);
  return Boolean(date) && eventDay(event, date) >= campusDate.format(new Date());
};
function sortAll(events, mode) {
  const today = campusDate.format(new Date());
  return [...events].sort((a, b) => {
    if (mode === 'title') return String(a.title || '').localeCompare(String(b.title || ''));
    const ta = parseDate(a.date), tb = parseDate(b.date);
    if (ta == null && tb == null) return 0;
    if (ta == null) return 1;
    if (tb == null) return -1;
    if (mode === 'latest') return tb - ta;
    const aUpcoming = eventDay(a, ta) >= today, bUpcoming = eventDay(b, tb) >= today;
    if (aUpcoming !== bUpcoming) return aUpcoming ? -1 : 1;
    return aUpcoming ? ta - tb : tb - ta;
  });
}
const legacyKey = event => `event:${event.clubId}-${event.eventIndex}`;
const saveKey = event => event.university ? `event:u${event.universityContentId || event.id}` : event.feedKey ? 'event:' + event.feedKey : legacyKey(event);
const aliases = event => event.university ? [] : [legacyKey(event)];
const openEvent = event => { void window.openEventModal?.(event); };

// The event photo; a failed photo falls back to the organizer logo, then disappears.
function EventCover({ event }) {
  const [picture, fallback] = window.miuEventPictures(event);
  const [failed, setFailed] = useState(0);
  if (!picture || failed > (fallback ? 1 : 0)) return null;
  const logo = picture.isLogo || failed > 0;
  return (
    <img className={'miu-hub-media' + (logo ? ' university-brand-image' : '')} src={failed ? fallback.src : picture.src} alt="" loading="lazy" decoding="async"
      onError={() => setFailed(value => value + 1)}
      onClick={click => {
        // Tapping an event photo (not a logo) enlarges it, as on MIU Hub.
        if (logo || !window.openMiuEventPhoto) return;
        click.stopPropagation();
        window.openMiuEventPhoto(window.miuEventPictures(event, 1400)[0], event.title);
      }} />
  );
}

function SaveButton({ event, title, onError }) {
  const [busy, setBusy] = useState(false);
  const id = saveKey(event);
  return (
    <button type="button" className="miu-save-btn" data-event-save={id} disabled={busy}
      aria-pressed={String(window.MiuSaved.has(id, aliases(event)))} aria-label={`Save ${title}`}
      onClick={async click => {
        click.stopPropagation();
        setBusy(true);
        try { await window.MiuSaved.set(id, !window.MiuSaved.has(id, aliases(event)), aliases(event)); onError(''); }
        catch (error) { onError(error.message); }
        finally { setBusy(false); }
      }}>{icons.save()}</button>
  );
}

function EventCard({ event, index, onError }) {
  const time = event.time && siteTime(event.time);
  const date = parseDate(event.date);
  const kind = event.university ? ((event.organization?.type === 'faculty' || event.publisherType === 'faculty') ? 'Faculty Event' : 'MIU Event') : 'Club Event';
  const dateText = date ? date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : 'Date to be announced';
  const membersOnly = event.registrationEnabled !== false && event.attendanceAudience === 'members';
  const notes = [event.attendanceEnabled === true && 'Attendance taken', membersOnly && (event.university ? 'MIU club members only' : 'Club members only')].filter(Boolean);
  const title = event.title || 'Event';
  const logo = organizerLogo(event);
  return (
    <HubCard data-event-card={index} onOpen={() => openEvent(event)}
      cover={<EventCover event={event} />} pill={kind} badge={isUpcoming(event) ? 'Upcoming' : ''} title={title}
      meta={<>
        <div className="miu-save-row"><Meta icon="calendar">{[dateText, time].filter(Boolean).join(' · ')}</Meta><SaveButton event={event} title={title} onError={onError} /></div>
        <Meta icon="place">{event.location || 'MIU Campus'}</Meta>
        {notes.length > 0 && <Meta icon="check">{notes.join(' · ')}</Meta>}
      </>}
      description={event.description || ''}
      attribution={<CollabAttribution collaborators={event.collaborators} />} logos={<CollabLogos collaborators={event.collaborators} />}
      publisher={{ image: logo ? image(logo, 160) : '', name: event.clubName || (event.university ? 'Misr International University' : 'Club'), role: kind }} />
  );
}

export function App() {
  const pager = usePagedContent('events', { search: true });
  const [sort, setSort] = useState('upcoming');
  const [saveError, setSaveError] = useState('');
  useSavedVersion();
  const events = (pager.rows || []).map(flatten);
  const searching = pager.searching;
  const sorted = sortAll(events.map((event, index) => ({ ...event, _index: index })), sort);

  let list;
  if (!pager.rows) list = pager.error ? pager.error.message : null;
  else if (!events.length) list = <p className="events-empty">{searching ? 'No events match your search.' : 'No events are available right now.'}</p>;
  else list = sorted.map(event => <EventCard key={saveKey(event)} event={event} index={event._index} onError={setSaveError} />);

  return (
    <section className="events-page miu-events-listing miu-events-ref">
      <div className="miu-ref-hero">
        <div className="miu-ref-hero-copy">
          <span className="admin-eyebrow">MIU Hub · Events</span>
          {' '}
          <h1 className="miu-ref-hero-title">Events</h1>
          {' '}
          <p className="miu-ref-hero-sub">{"Discover and reserve upcoming university and club events."}</p>
        </div>
      </div>
      {' '}
      <div className="miu-ref-toolbar">
        <nav className="miu-ref-pills" aria-label="Event pages">
          <a className="miu-ref-pill" href="/pages/events.html" aria-current="page">All Events</a>
          {' '}
          <a className="miu-ref-pill" href="/?myForms=1&section=my-attendance">My Events</a>
          {' '}
          <a className="miu-ref-pill" href="/pages/miu-hub.html">MIU Hub</a>
          {' '}
          <a className="miu-ref-pill" href="/#calendar">
            {' '}
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
              <rect x="3" y="5" width="18" height="16" rx="2"></rect>
              <path d="M8 3v4M16 3v4M3 10h18"></path>
            </svg>
            {' '}
            Calendar
            {' '}
          </a>
        </nav>
        {' '}
        <SearchBox id="miuEventSearch" label="Search events" placeholder="Search events…" pager={pager} />
      </div>
      {' '}
      <header className="miu-ref-section-head miu-all-events-head" id="allEventsHead" hidden={Boolean(pager.rows) && !events.length}>
        <h2>{searching ? 'Search results' : 'All Events'}</h2>
        {' '}
        <label className="miu-events-sort">
          <span aria-hidden="true">Sort by:</span>
          {' '}
          <select id="eventsSort" aria-label="Sort events" value={sort} onChange={event => setSort(event.target.value)}>
            <option value="upcoming">Upcoming</option>
            <option value="latest">Latest date</option>
            <option value="title">Name (A–Z)</option>
          </select>
          {' '}
        </label>
      </header>
      {' '}
      <p id="eventSavedFeedback" role="status" hidden={!saveError}>{saveError}</p>
      {' '}
      <div id="eventsList" className="miu-hub-list" aria-live="polite" ref={pager.listRef} aria-busy={String(pager.busy)}>{list}</div>
      <Pagination pager={pager} label="events pages" />
    </section>
  );
}
