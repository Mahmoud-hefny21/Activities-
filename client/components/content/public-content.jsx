// Shared pieces of the public listing pages (events, sponsors, booths, feed, MIU Hub):
// paged loading from /api/public-content/<section>, the page buttons under a list, the
// MIU Hub card icons, the booth-sheet popup and the live-refresh hook.
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { image } from '../../lib/helpers.js';

export { image };
export const siteTime = value => (value ? window.formatSiteTime?.(value) || value : '');
export const selecting = () => Boolean(window.getSelection?.().toString());

const svg = (children, extra = {}) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true" {...extra}>
    {children}
  </svg>
);
export const icons = {
  calendar: () =>
    svg(
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M8 3v4M16 3v4M3 10h18" />
      </>
    ),
  place: () =>
    svg(
      <>
        <path d="M12 21s-6-5.2-6-10a6 6 0 1 1 12 0c0 4.8-6 10-6 10Z" />
        <circle cx="12" cy="11" r="2.2" />
      </>
    ),
  check: () =>
    svg(
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="m8 12 3 3 5-6" />
      </>
    ),
  company: () => svg(<path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M16 9h2a2 2 0 0 1 2 2v10M8 7h4M8 11h4M8 15h4M3 21h18" />),
  people: () =>
    svg(
      <>
        <circle cx="9" cy="7" r="3" />
        <path d="M3 20v-2a6 6 0 0 1 12 0v2M16 4a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v2" />
      </>
    ),
  time: () =>
    svg(
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
  post: () =>
    svg(
      <>
        <rect x="4" y="4" width="16" height="16" rx="2" />
        <path d="M8 9h8M8 13h8M8 17h5" />
      </>
    ),
  closes: () =>
    svg(
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M8 3v4M16 3v4M3 10h18M9 15l6 0" />
      </>
    ),
  save: () => (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 3h12v18l-6-4-6 4V3Z" />
    </svg>
  )
};
const sheetIcon = name => icons[name]({ strokeLinecap: 'round', strokeLinejoin: 'round' });

// Runs task whenever the public lists change (server-sent update, fallback timer, tab shown).
export function useLiveRefresh(task) {
  const latest = useRef(task);
  latest.current = task;
  useEffect(() => window.siteStartup?.watch(() => latest.current()), []);
}

// Re-renders when the saved bookmarks change (window.MiuSaved, saved-content.js).
export function useSavedVersion() {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const bump = () => setVersion(value => value + 1);
    window.addEventListener('miu:saved-changed', bump);
    void window.MiuSaved?.load().catch(() => {});
    return () => window.removeEventListener('miu:saved-changed', bump);
  }, []);
  return version;
}

// Escape closes, body gets .modal-open while open (same as the old popups).
export function useModalOpen(open, close) {
  useEffect(() => {
    if (!open) return undefined;
    document.body.classList.add('modal-open');
    const onKey = event => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('modal-open');
    };
  }, [open, close]);
}

// Page numbers with gaps, as content-pagination.js draws them.
export function pageNumbers(page, total, compact = false) {
  const radius = compact ? 0 : 1;
  if (total <= (compact ? 4 : 7)) return Array.from({ length: total }, (_, i) => i + 1);
  const values = [...new Set([1, total, ...Array.from({ length: radius * 2 + 1 }, (_, i) => page + i - radius)])]
    .filter(n => n >= 1 && n <= total)
    .sort((a, b) => a - b);
  const result = [];
  values.forEach((n, i) => {
    const gap = n - values[i - 1];
    if (gap === 2 && !compact) result.push(n - 1);
    else if (gap > 1) result.push('…');
    result.push(n);
  });
  return result;
}

const FILTERS = ['all', 'events', 'announcements', 'activities'];
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Loads one page of /api/public-content/<section> and keeps ?<section>Page, ?<section>Filter and
// ?<section>Search in the URL. `search: true` adds the search box state (typing waits 200 ms).
// `post` asks for the page holding that feed post. Returns the rows and what the list, its
// search box and <Pagination> need.
export function usePagedContent(section, { search: withSearch = false, filter: initialFilter = 'all', post: initialPost = 0 } = {}) {
  const listRef = useRef(null);
  const start = useRef(null);
  if (!start.current) {
    const params = new URLSearchParams(location.search);
    start.current = {
      page: Number(params.get(`${section}Page`)) || 1,
      filter: FILTERS.includes(params.get(`${section}Filter`)) ? params.get(`${section}Filter`) : initialFilter,
      search: withSearch ? (params.get(`${section}Search`) || '').trim().slice(0, 200) : ''
    };
  }
  const state = useRef({
    page: start.current.page,
    filter: start.current.filter,
    search: start.current.search,
    post: initialPost,
    generation: 0,
    pending: null,
    pendingKey: '',
    controller: null,
    signature: null,
    clearPost: false
  });
  const [rows, setRows] = useState(null);
  const [meta, setMeta] = useState({ page: start.current.page, totalPages: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [searchValue, setSearchValue] = useState(start.current.search);
  const [filter, setFilterState] = useState(start.current.filter);
  const focusAfter = useRef(false);

  const saveUrl = useCallback(() => {
    const s = state.current,
      url = new URL(location.href);
    if (s.page > 1) url.searchParams.set(`${section}Page`, s.page);
    else url.searchParams.delete(`${section}Page`);
    if (s.filter !== 'all') url.searchParams.set(`${section}Filter`, s.filter);
    else url.searchParams.delete(`${section}Filter`);
    if (withSearch) {
      if (s.search) url.searchParams.set(`${section}Search`, s.search);
      else url.searchParams.delete(`${section}Search`);
    }
    if (section === 'feed' && s.clearPost) url.searchParams.delete('post');
    history.replaceState(history.state, '', url);
  }, [section, withSearch]);

  const load = useCallback(
    (target = state.current.page, navigate = false) => {
      const s = state.current;
      if (navigate) s.clearPost = true;
      target = Number.isSafeInteger(Number(target)) && Number(target) > 0 ? Number(target) : 1;
      const query = new URLSearchParams({ page: target, filter: s.filter });
      if (s.search) query.set('q', s.search);
      if (s.post) query.set('post', s.post);
      const key = query.toString();
      if (s.pending && s.pendingKey === key) return s.pending;
      s.controller?.abort();
      const controller = (s.controller = new AbortController());
      const ticket = ++s.generation;
      s.pendingKey = key;
      setBusy(true);
      s.pending = (async () => {
        try {
          const response = await fetch(`/api/public-content/${section}?${query}`, { cache: 'no-store', signal: controller.signal });
          if (!response.ok) {
            const failure = new Error('Content is temporarily unavailable. Please try again.');
            failure.status = response.status;
            throw failure;
          }
          const result = await response.json();
          if (ticket !== s.generation) return;
          if (!Array.isArray(result.items) || !result.pagination) throw new Error('Invalid content response.');
          s.page = result.pagination.page;
          s.post = 0;
          const next = JSON.stringify(result);
          if (s.signature !== next) {
            s.signature = next;
            setRows(result.items);
            setMeta(result.pagination);
          }
          setError(null);
          saveUrl();
          if (navigate) listRef.current?.scrollIntoView({ behavior: reducedMotion() ? 'instant' : 'smooth', block: 'start' });
        } catch (failure) {
          if (ticket === s.generation && failure.name !== 'AbortError') setError(failure);
        } finally {
          if (ticket === s.generation) {
            s.pending = null;
            setBusy(false);
            if (navigate) focusAfter.current = true;
          }
        }
      })();
      return s.pending;
    },
    [section, saveUrl]
  );

  useEffect(() => {
    void load();
    return () => state.current.controller?.abort();
  }, [load]);
  useLiveRefresh(() => load());

  useEffect(() => {
    if (!withSearch) return undefined;
    const value = searchValue.trim();
    if (value === state.current.search) return undefined;
    const timer = setTimeout(() => {
      state.current.search = value;
      state.current.signature = null;
      void load(1);
    }, 200);
    return () => clearTimeout(timer);
  }, [searchValue, withSearch, load]);

  const setFilter = useCallback(
    value => {
      const s = state.current;
      s.filter = FILTERS.includes(value) ? value : 'all';
      s.signature = null;
      s.post = 0;
      s.clearPost = true;
      setFilterState(s.filter);
      return load(1);
    },
    [load]
  );

  return {
    rows,
    meta,
    busy,
    error,
    load,
    listRef,
    focusAfter,
    filter,
    setFilter,
    searchValue,
    setSearchValue,
    searching: Boolean(searchValue.trim())
  };
}

// The page buttons under a list (nav.content-pagination).
export function Pagination({ pager, label }) {
  const { meta, busy, load, focusAfter } = pager;
  const navRef = useRef(null);
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 480px)').matches);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 480px)');
    const update = () => setCompact(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    if (busy || !focusAfter.current) return;
    focusAfter.current = false;
    navRef.current?.querySelector('[aria-current="page"]')?.focus({ preventScroll: true });
  });
  const hidden = meta.totalPages <= 1;
  const button = (text, target, disabled, active = false) => (
    <button
      key={`${text}-${target}`}
      type="button"
      disabled={disabled || busy}
      data-page={target}
      aria-current={active ? 'page' : undefined}
      aria-label={typeof text === 'number' ? `Page ${text}` : undefined}
      onClick={() => void load(target, true)}
    >
      {text}
    </button>
  );
  return (
    <nav ref={navRef} className="content-pagination" aria-label={label} hidden={hidden}>
      {!hidden && (
        <>
          {button('Previous', meta.page - 1, meta.page === 1)}
          {pageNumbers(meta.page, meta.totalPages, compact).map((n, i) =>
            typeof n === 'number' ? (
              button(n, n, false, n === meta.page)
            ) : (
              <span key={`gap-${i}`} aria-hidden="true">
                {n}
              </span>
            )
          )}
          {button('Next', meta.page + 1, meta.page === meta.totalPages)}
        </>
      )}
    </nav>
  );
}

// The search box of the MIU Hub toolbar.
export function SearchBox({ id, label, placeholder, pager, children, ...input }) {
  return (
    <div className="miu-ref-search-group">
      <label className="miu-search">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <circle cx="10.5" cy="10.5" r="6.5"></circle>
          <path d="m16 16 4.5 4.5"></path>
        </svg>
        <input
          id={id}
          type="search"
          aria-label={label}
          placeholder={placeholder}
          maxLength="200"
          value={pager.searchValue}
          onChange={event => pager.setSearchValue(event.target.value)}
          {...input}
        />
      </label>
      {children}
    </div>
  );
}

// Filter pills (aria-pressed buttons).
export function FilterPills({ id, label, options, value, onChange, attr }) {
  return (
    <div className="miu-ref-pills" id={id} role="group" aria-label={label}>
      {options.map(([key, text], i) => (
        <Fragment key={key}>
          {i > 0 && ' '}
          <button
            className={'miu-ref-pill' + (value === key ? ' is-active' : '')}
            type="button"
            {...{ [attr]: key }}
            aria-pressed={String(value === key)}
            onClick={() => onChange(key)}
          >
            {text}
          </button>
        </Fragment>
      ))}
    </div>
  );
}

// A MIU Hub card (same markup as pages/miu-hub.js); the whole card opens the item unless
// the click was on a control or text is being selected.
export function HubCard({
  className = '',
  cover,
  pill,
  badge,
  title,
  meta,
  description,
  publisher,
  attribution = null,
  logos = null,
  onOpen,
  ...rest
}) {
  return (
    <article
      className={'miu-hub-card miu-hub-event' + (className ? ' ' + className : '')}
      {...rest}
      onClick={event => {
        if (event.target.closest('a, button, input, select, textarea, label') || selecting()) return;
        onOpen();
      }}
    >
      <div className="miu-hub-cover">
        {cover}
        <span className="miu-hub-type-pill is-event">{pill}</span>
        {badge && <span className="miu-hub-upcoming">{badge}</span>}
      </div>
      <div className="miu-hub-card-body">
        <h3 className="miu-hub-title">{title}</h3>
        <div className="miu-hub-meta-list">{meta}</div>
        {description && <p className="miu-hub-description">{description}</p>}
        <div className="miu-hub-card-footer">
          <header className="miu-hub-publisher">
            {publisher.image && <img src={publisher.image} alt="" width="36" height="36" loading="lazy" decoding="async" />}
            {logos}
            <div>
              <strong>
                {publisher.name}
                {attribution}
              </strong>
              <span>{publisher.role}</span>
            </div>
          </header>
          <button
            type="button"
            className="miu-hub-circle-btn"
            aria-haspopup="dialog"
            aria-label={`View details for ${title}`}
            onClick={event => {
              event.stopPropagation();
              onOpen();
            }}
          >
            <span aria-hidden="true">→</span>
          </button>
        </div>
      </div>
    </article>
  );
}

export const Meta = ({ icon, children }) => (
  <p className="miu-hub-meta">
    {icons[icon]()}
    <span>{children}</span>
  </p>
);

// The booth-sheet popup used by Sponsors and Booths. facts = [[label, value, iconName]].
export function DetailSheet({
  id,
  item,
  onClose,
  closeId,
  closeLabel,
  logo,
  club,
  title,
  status,
  statusClass,
  statusId,
  facts,
  aboutTitle,
  about,
  clubId,
  withMeta = false
}) {
  const panelRef = useRef(null);
  useModalOpen(Boolean(item), onClose);
  useEffect(() => {
    if (item && panelRef.current) panelRef.current.scrollTop = 0;
  }, [item]);
  return (
    <div
      id={id}
      className={'event-modal' + (item ? '' : ' hidden')}
      role="dialog"
      aria-modal="true"
      aria-labelledby="detailTitle"
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <article ref={panelRef} className="event-modal-panel booth-sheet">
        <div className="modal-close-rail">
          <button id={closeId} className="booth-sheet-close" type="button" aria-label={closeLabel} onClick={onClose}>
            ×
          </button>
        </div>
        <header className="booth-sheet-head">
          <span className="booth-sheet-logo">
            <img id="detailImg" alt="" src={item ? logo || undefined : undefined} />
          </span>
          <div className="booth-sheet-heading">
            <span className="booth-sheet-club" id="detailClub">
              {item ? club : ''}
            </span>
            <h2 id="detailTitle">{item ? title : ''}</h2>
            <span className={statusClass || 'booth-sheet-status'} id={statusId}>
              {status}
            </span>
          </div>
        </header>
        <div className="booth-sheet-body">
          {withMeta && (
            <>
              <p id="detailMeta" hidden></p>{' '}
            </>
          )}
          <dl id="detailFacts" className="booth-sheet-facts">
            {item &&
              facts.map(([label, value, icon]) => (
                <div key={label}>
                  <span className="booth-sheet-icon">{sheetIcon(icon)}</span>
                  <span>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </span>
                </div>
              ))}
          </dl>
          <section className="booth-sheet-about" id="detailAbout" hidden={Boolean(item) && !about}>
            <h3>{aboutTitle}</h3>
            <p id="detailDesc">{about}</p>
          </section>
          <a id="detailClubLink" className="booth-sheet-cta" href={item ? `/?club=${encodeURIComponent(clubId)}` : '/clubs'}>
            View club <span aria-hidden="true">→</span>
          </a>
        </div>
      </article>
    </div>
  );
}

// A feed picture, or a video poster button (feed-media.js plays [data-feed-video] buttons).
export function FeedMedia({ source, title = '', className = '', onPhoto }) {
  if (!source) return null;
  const media = window.FeedMedia;
  if (!media?.isVideo(source))
    return <img className={className} src={image(source, 900)} alt={title} loading="lazy" decoding="async" onClick={onPhoto} />;
  return (
    <button
      type="button"
      className={'feed-video-preview ' + className}
      data-feed-video={source}
      aria-label={`Play video: ${title || 'Feed post'}`}
    >
      <img src={media.poster(source)} alt="" loading="lazy" decoding="async" />
      <span className="feed-video-play" aria-hidden="true">
        ▶
      </span>
      <span className="feed-video-caption">Play video</span>
    </button>
  );
}

// The poll / evaluation form (client/components/content/student-feedback.jsx).
export { StudentFeedbackForm } from './student-feedback.jsx';
