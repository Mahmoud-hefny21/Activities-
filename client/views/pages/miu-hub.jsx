// The page at /pages/miu-hub.html, served by Express (services/platform/react-pages.js) from this file.
import { Fragment, useEffect, useRef, useState } from 'react';
import { FeedMedia, Meta, StudentFeedbackForm, icons, siteTime, selecting, useLiveRefresh, useSavedVersion } from '../../components/content/public-content.jsx';
import { asset, AppIcons, CoreScripts, CoreStyles, FontNoscript, FontPreconnect, FontPreload, PageMeta } from '../../components/shared/page-head.jsx';
export const htmlProps = { "lang": "en" };

export function Head() {
  return (
    <>
      <PageMeta />
      <CoreScripts />
      <script src={asset('/assets/js/public-live-data.js')}></script>
      <title>{"MIU Hub - MIU Activities"}</title>
      <meta name="description" content="Official MIU and faculty events and announcements in one place." />
      <FontPreconnect />
      <FontPreload />
      <script src={asset('/assets/js/inline-actions.js')} defer></script>
      <FontNoscript />
      <CoreStyles />
      <link rel="stylesheet" href={asset('/assets/css/event-modal.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/events.css')} />
      <AppIcons />
      <script defer src={asset('/assets/js/pwa-register.js')}></script>
      <script src={asset('/assets/js/event-popup-loader.js')} defer></script>
      <script src={asset('/assets/js/saved-content.js')} defer></script>
      <link rel="stylesheet" href={asset('/assets/css/modal-controls.css')} />
      <script src={asset('/assets/js/feed-media.js')} defer></script>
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
        <main className="app-container miu-hub-page" data-react-root></main>
      </div>
      {' '}
      <div id="site-footer"></div>
      <script src={asset('/assets/js/layout.js')} defer></script>
      <script src={asset('/assets/js/theme.js')} defer></script>
    </>
  );
}

// React logic: official announcements and events from MIU and its faculties (/api/miu-hub),
// with "Show more" paging, a type filter and search. Events open the shared event popup.
const DEFAULT_PUBLISHER = { name: 'Misr International University', image: '/assets/img/brand/miu-logo.webp' };
const publisherOf = item => ({ ...DEFAULT_PUBLISHER, ...item.organization });
const saveKey = item => (item.type === 'event' ? 'event:u' : 'feed:u') + item.id;
const postedDate = value => {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};
const eventDate = value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return null;
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
};
const FILTERS = [['', 'All'], ['event', 'Events'], ['announcement', 'Announcements']];
const announcementIcon = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true"><path d="M3 10 12 4l9 6M5 10v9M19 10v9M3 21h18" /></svg>;

function Publisher({ publisher, label }) {
  const src = publisher.image && window.miuImage(publisher.image, 160);
  return (
    <header className="miu-hub-publisher">
      {src && <img src={src} alt="" width="36" height="36" loading="lazy" decoding="async" />}
      <div><strong>{publisher.name || DEFAULT_PUBLISHER.name}</strong><span>{label}</span></div>
    </header>
  );
}

function SaveButton({ item, onError }) {
  const [busy, setBusy] = useState(false);
  if (!window.MiuSaved) return null;
  const key = saveKey(item);
  return (
    <button type="button" className="miu-save-btn" data-hub-save={key} disabled={busy} aria-pressed={String(window.MiuSaved.has(key))} aria-label={`Save ${item.title || 'post'}`}
      onClick={async event => {
        event.stopPropagation();
        setBusy(true);
        try { await window.MiuSaved.set(key, !window.MiuSaved.has(key)); onError(''); }
        catch (error) { onError(error.message); }
        finally { setBusy(false); }
      }}>{icons.save()}</button>
  );
}

const zoom = item => event => {
  if (!item.image || !window.openMiuEventPhoto || event.currentTarget.classList.contains('university-brand-image')) return;
  window.openMiuEventPhoto({ src: window.miuImage(item.image, 1400), isLogo: false }, item.title || 'MIU photo');
};

function EventCard({ item }) {
  const publisher = publisherOf(item);
  const [error, setError] = useState('');
  const [opening, setOpening] = useState(false);
  const date = eventDate(item.date);
  const time = item.time && siteTime(item.time);
  const picture = window.miuEventPictures({ ...item, university: true }, 1200)[0];
  const kind = publisher.type === 'faculty' ? 'Faculty Event' : 'MIU Event';
  const formattedDate = date ? date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : 'Date to be announced';
  const title = item.title || 'University event';
  async function open() {
    if (opening) return;
    setError('');
    setOpening(true);
    try {
      await window.openEventModal({ ...item, clubId: 0, clubName: publisher.name, clubImage: publisher.image,
        eventIndex: item.id, university: true, universityContentId: item.id });
    } catch (failure) { setError(failure.message); }
    finally { setOpening(false); }
  }
  // The whole card opens the details popup; links, buttons and form fields keep their own behaviour.
  return (
    <article className="miu-hub-card miu-hub-event" id={`post-${item.id}`}
      onClick={event => { if (event.target.closest('a, button, input, select, textarea, label, video, form, summary, img.miu-hub-media:not(.university-brand-image)') || selecting()) return; void open(); }}>
      <div className="miu-hub-cover">
        {picture && <FeedMedia source={picture.src} title={item.title} className={picture.isLogo ? 'miu-hub-media university-brand-image' : 'miu-hub-media'} onPhoto={zoom(item)} />}
        <span className="miu-hub-type-pill is-event">{kind}</span>
        {item.upcoming && <span className="miu-hub-upcoming">Upcoming</span>}
      </div>
      <div className="miu-hub-card-body">
        <h3 className="miu-hub-title">{title}</h3>
        <div className="miu-hub-meta-list">
          <div className="miu-save-row"><Meta icon="calendar">{[formattedDate, time].filter(Boolean).join(' · ')}</Meta><SaveButton item={item} onError={setError} /></div>
          <Meta icon="place">{item.location || publisher.name || 'MIU Campus'}</Meta>
        </div>
        {item.description && <p className="miu-hub-description">{item.description}</p>}
        <div className="miu-hub-card-footer">
          <Publisher publisher={publisher} label={kind} />
          <button className="miu-hub-circle-btn" type="button" data-hub-event={item.id} disabled={opening} aria-haspopup="dialog" aria-label={`View event details for ${title}`}
            onClick={event => { event.stopPropagation(); void open(); }}><span aria-hidden="true">→</span></button>
        </div>
        <p className="miu-hub-event-error" data-hub-event-error="" role="status" hidden={!error}>{error}</p>
      </div>
    </article>
  );
}

function AnnouncementCard({ item }) {
  const publisher = publisherOf(item);
  const label = { poll: 'Poll', evaluation: 'Evaluation' }[item.interaction] || 'Announcement';
  const stamp = postedDate(item.publishedAt || item.createdAt);
  const hasMedia = item.image && item.image !== publisher.image;
  const canRespond = ['poll', 'evaluation'].includes(item.interaction);
  return (
    <article className="miu-hub-card miu-hub-announcement" id={`post-${item.id}`}>
      <div className={'miu-hub-cover' + (hasMedia ? '' : ' miu-hub-cover-campus')}>
        {hasMedia && <FeedMedia source={item.image} title={item.title} className="miu-hub-media" onPhoto={zoom(item)} />}
        <span className="miu-hub-type-pill is-announcement">{label}</span>
      </div>
      <div className="miu-hub-card-body">
        <h3 className="miu-hub-title">{item.title || label}</h3>
        <div className="miu-hub-meta-list">
          <div className="miu-save-row"><p className="miu-hub-meta">{announcementIcon}<span>{[publisher.name, stamp].filter(Boolean).join(' · ')}</span></p><SaveButton item={item} onError={() => {}} /></div>
        </div>
        {item.description && <p className="miu-hub-description">{item.description}</p>}
        {/* The response form opens on demand so every card keeps the same compact height. */}
        {canRespond && <details className="miu-hub-respond"><summary>{item.interaction === 'poll' ? 'Vote in this poll' : 'Give your evaluation'}</summary><StudentFeedbackForm kind="university" item={item} /></details>}
        <div className="miu-hub-card-footer"><Publisher publisher={publisher} label={label} /></div>
      </div>
    </article>
  );
}

export function App() {
  const [type, setType] = useState('');
  const [searchValue, setSearchValue] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [items, setItems] = useState([]);
  const [status, setStatus] = useState('Loading official updates…');
  const [more, setMore] = useState({ hidden: true, text: 'Show more' });
  const [loading, setLoading] = useState(false);
  const state = useRef({ loadId: 0, nextPage: 1, loading: false, items: [], focusedHash: '' });
  const listRef = useRef(null);
  useSavedVersion();

  async function load({ reset = false, quiet = false } = {}) {
    const s = state.current;
    if (s.loading && !reset) return;
    const id = ++s.loadId;
    const page = reset ? 1 : s.nextPage;
    s.loading = true; setLoading(true);
    if (reset && !quiet) {
      s.items = []; s.nextPage = 1; setItems([]);
      setStatus(s.term ? 'Searching…' : 'Loading official updates…');
      setMore(value => ({ ...value, hidden: true }));
    }
    try {
      const query = new URLSearchParams({ page });
      if (s.type) query.set('type', s.type);
      if (s.term) query.set('q', s.term);
      const response = await fetch(`/api/miu-hub?${query}`, { cache: 'no-cache', siteStartupNonBlocking: quiet });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !Array.isArray(data.items)) throw new Error(data.message || 'MIU Hub could not be loaded. Please try again.');
      if (id !== s.loadId) return;
      const known = new Set(reset ? [] : s.items.map(item => item.id));
      const added = data.items.filter(item => !known.has(item.id));
      const next = reset ? added : [...s.items, ...added];
      if (!(reset && quiet && JSON.stringify(s.items) === JSON.stringify(added))) setItems(next);
      s.items = next;
      const actualPage = data.pagination?.page || page;
      s.nextPage = actualPage + 1;
      setMore({ text: 'Show more', hidden: actualPage >= (data.pagination?.totalPages || 1) });
      setStatus(next.length ? '' : s.term
        ? `No matches for “${s.term}”.`
        : ({ event: 'No official events yet.', announcement: 'No official announcements yet.' }[s.type] || 'No updates published yet.'));
    } catch (error) {
      if (id !== s.loadId || quiet) return;
      setStatus(error.message);
      setMore({ text: 'Try again', hidden: false });
    } finally {
      if (id === s.loadId) { s.loading = false; setLoading(false); }
    }
  }

  useEffect(() => { state.current.type = type; state.current.term = searchTerm; void load({ reset: true }); }, [type, searchTerm]);
  useLiveRefresh(() => {
    const s = state.current;
    if (s.loading || s.nextPage > 2 || listRef.current?.contains(document.activeElement)) return undefined;
    return load({ reset: true, quiet: true });
  });

  // A link to #post-<id> focuses that card once it is on the page.
  useEffect(() => {
    const focusLinkedPost = () => {
      const hash = location.hash;
      if (hash === state.current.focusedHash || !/^#post-\d+$/.test(hash)) return;
      const target = document.getElementById(hash.slice(1));
      if (!listRef.current?.contains(target)) return;
      state.current.focusedHash = hash;
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'start' });
    };
    focusLinkedPost();
    window.addEventListener('hashchange', focusLinkedPost);
    return () => window.removeEventListener('hashchange', focusLinkedPost);
  }, [items]);

  // Search: one request per pause in typing; spaces are collapsed so "a  b" and "a b" match.
  const applySearch = value => setSearchTerm(value.replace(/\s+/g, ' ').trim());
  useEffect(() => {
    const timer = setTimeout(() => applySearch(searchValue), 300);
    return () => clearTimeout(timer);
  }, [searchValue]);
  const searchRef = useRef(null);

  return (
    <>
      <section className="miu-ref-hero" aria-labelledby="miuHubTitle">
        <div className="miu-ref-hero-copy">
          <span className="admin-eyebrow">MIU Hub · Official updates</span>
          {' '}
          <h1 id="miuHubTitle" className="miu-ref-hero-title">
            MIU
            {' '}
            <em>Hub</em>
          </h1>
          {' '}
          <p className="miu-ref-hero-sub">
            Official university and faculty events and announcements.
          </p>
        </div>
      </section>
      {' '}
      <section id="miuHubUpdates" aria-labelledby="miuHubUpdatesTitle">
        <div className="miu-ref-toolbar">
          <div className="miu-ref-pills miu-hub-filters" role="group" aria-label="Filter MIU Hub">
            {FILTERS.map(([key, text], i) => (
              <Fragment key={key}>{i > 0 && ' '}<button className="miu-ref-pill" type="button" data-hub-filter={key} aria-pressed={String(type === key)} onClick={() => setType(key)}>{text}</button></Fragment>
            ))}
          </div>
          {' '}
          <div className="miu-ref-search-group">
            <label className="miu-search">
              {' '}
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="10.5" cy="10.5" r="6.5"></circle>
                <path d="m16 16 4.5 4.5"></path>
              </svg>
              {' '}
              <input ref={searchRef} id="miuHubSearch" type="search" aria-label="Search official updates" placeholder="Search in MIU Hub…" maxLength="200" autoComplete="off"
                value={searchValue} onChange={event => setSearchValue(event.target.value)}
                onKeyDown={event => {
                  if (event.key === 'Enter') { event.preventDefault(); applySearch(searchValue); }
                  if (event.key === 'Escape' && searchValue) { setSearchValue(''); applySearch(''); }
                }} />
              {' '}
            </label>
            {' '}
            <button id="miuHubSearchClear" className="miu-search-clear" type="button" aria-label="Clear search" hidden={!searchValue}
              onClick={() => { setSearchValue(''); applySearch(''); searchRef.current?.focus(); }}>
              ×
            </button>
          </div>
        </div>
        {' '}
        <header className="miu-ref-section-head"><h2 id="miuHubUpdatesTitle">Latest from MIU</h2></header>
        {' '}
        <p id="miuHubStatus" className="miu-hub-status" role="status" hidden={!status}>{status}</p>
        {' '}
        <div id="miuHubList" className="miu-hub-list" aria-live="polite" ref={listRef} aria-busy={String(loading)}>
          {items.map(item => item.type === 'event' ? <EventCard key={item.id} item={item} /> : <AnnouncementCard key={item.id} item={item} />)}
        </div>
        {' '}
        <div className="miu-hub-more">
          <button id="miuHubMore" className="secondary-btn" type="button" hidden={more.hidden} disabled={loading} onClick={() => void load()}>{more.text}</button>
        </div>
      </section>
    </>
  );
}
