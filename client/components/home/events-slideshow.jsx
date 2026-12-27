import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { createStore, useStore } from '../../lib/store.js';
import { countPortal } from '../../lib/count-portal.js';
import { eventTime } from '../../lib/helpers.js';

const store = createStore(null);
let index = 0;

export function updateEventsSlideshow(items, redraw) {
  if (items.length && index >= items.length) index = 0;
  store.set({ items, redraw, index });
}

function UpcomingSlide({ item, active, onClick }) {
  const isEvent = item.contentType === 'event';
  const attendance = isEvent && item.attendanceEnabled === true;
  const badge =
    { poll: 'MIU POLL', evaluation: 'MIU EVALUATION' }[item.interaction] ||
    (item.publisherType === 'faculty' ? 'FACULTY ANNOUNCEMENT' : 'MIU ANNOUNCEMENT');
  const meta = [item.location, item.time && eventTime(item.time)].filter(Boolean).join(' \u00b7 ');
  const date = item.parsedDate;
  const picture = isEvent ? window.miuEventPictures(item, 480)[0] : null;
  const image = isEvent ? picture?.src : item.image || item.clubImage;
  const logo = picture?.isLogo || window.isMiuEventLogo(image);
  return (
    <div
      className={'event-slide' + (active ? ' active' : '')}
      data-club={String(item.clubId)}
      data-idx={String(item.index)}
      data-type={String(item.contentType)}
      onClick={onClick}
    >
      {image ? (
        <img
          className={'miu-slide-image' + (logo ? ' university-brand-image' : '')}
          src={String(image)}
          alt=""
          loading={active ? 'eager' : 'lazy'}
          decoding="async"
        />
      ) : null}
      {isEvent && date ? (
        <time
          className="miu-slide-date"
          dateTime={String(item.date ?? '')}
          aria-label={date.toLocaleDateString('en-US', { dateStyle: 'long' })}
        >
          <span>{date.toLocaleDateString('en-US', { month: 'short' })}</span>
          <strong>{String(date.getDate()).padStart(2, '0')}</strong>
          <span>{date.toLocaleDateString('en-US', { weekday: 'short' })}</span>
        </time>
      ) : null}
      <div className={'event-slide-copy' + (attendance ? ' has-attendance' : '')}>
        {attendance ? <p className="event-attendance-status">Attendance taken</p> : null}
        {!isEvent ? <span className="content-type-badge feed">{badge}</span> : null}
        <h3>{String(item.title || 'Event')}</h3>
        <span className="event-slide-club">{String(item.clubName || '')}</span>
      </div>
      <div className="miu-slide-footer">
        {meta ? <p className="event-slide-meta">{meta}</p> : <span className="event-slide-meta" aria-hidden="true"></span>}
        <button
          className="event-slide-cta"
          type="button"
          aria-label={(isEvent ? 'View event' : 'Read update') + ': ' + (item.title || (isEvent ? 'Event' : 'Announcement'))}
        >
          <span className="miu-slide-action-label">{isEvent ? 'View event' : 'Read update'}</span>{' '}
          <span aria-hidden="true">{'\u2192'}</span>
        </button>
      </div>
    </div>
  );
}

function EmptyUpcoming() {
  return (
    <div className="events-empty miu-home-event-empty">
      <span className="miu-home-empty-icon">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M8 3v5m8-5v5M3 10h18m-12 5h6" />
        </svg>
      </span>
      <p>Nothing new right now.</p>
      <a href="/pages/miu-hub.html">
        MIU Hub <span aria-hidden="true">{'\u2192'}</span>
      </a>
      <a href="/pages/events.html">
        Events <span aria-hidden="true">{'\u2192'}</span>
      </a>
    </div>
  );
}

export function EventsSlideshow() {
  const view = useStore(store);
  const track = document.getElementById('eventsSlideshowTrack');
  const dots = document.getElementById('eventsSlideshowDots');
  const prev = document.getElementById('slidePrev');
  const next = document.getElementById('slideNext');
  const restoreFocus = useRef(false);
  const swipe = useRef(null);
  const suppressClicksUntil = useRef(0);
  const ready = Boolean(view);

  useLayoutEffect(() => {
    if (!ready || !track || !dots) return;
    track.dataset.swipeReady = 'true';
    const start = event => {
      if (event.pointerType === 'touch' || event.pointerType === 'pen') swipe.current = { x: event.clientX, y: event.clientY };
    };
    const cancel = () => {
      swipe.current = null;
    };
    const end = event => {
      if (!swipe.current) return;
      const deltaX = event.clientX - swipe.current.x;
      const deltaY = event.clientY - swipe.current.y;
      cancel();
      if (Math.abs(deltaX) < 45 || Math.abs(deltaX) < Math.abs(deltaY) * 1.25) return;
      suppressClicksUntil.current = Date.now() + 500;
      const count = track.querySelectorAll('.event-slide').length;
      if (count < 2) return;
      index = (index + (deltaX < 0 ? 1 : -1) + count) % count;
      store.get().redraw();
    };
    const blockClick = event => {
      if (Date.now() >= suppressClicksUntil.current) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    track.addEventListener('pointerdown', start, { passive: true });
    track.addEventListener('pointerup', end, { passive: true });
    track.addEventListener('pointercancel', cancel, { passive: true });
    track.addEventListener('click', blockClick, true);
    return () => {
      track.removeEventListener('pointerdown', start);
      track.removeEventListener('pointerup', end);
      track.removeEventListener('pointercancel', cancel);
      track.removeEventListener('click', blockClick, true);
    };
  }, [ready, track, dots]);

  useLayoutEffect(() => {
    if (!view || !track || !dots) return;
    const count = view.items.length;
    dots.hidden = count < 2;
    if (prev) prev.hidden = count < 2;
    if (next) next.hidden = count < 2;
    if (restoreFocus.current) {
      restoreFocus.current = false;
      dots.querySelector('[aria-current="true"]')?.focus({ preventScroll: true });
    }
    if (!count) return;

    const move = direction => {
      index = (index + direction + count) % count;
      view.redraw();
    };
    const previous = () => move(-1);
    const forward = () => move(1);
    const wide = window.matchMedia('(min-width: 741px)');
    let timer;
    const syncTimer = () => {
      clearInterval(timer);
      if (
        !wide.matches &&
        count > 1 &&
        document.visibilityState === 'visible' &&
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        timer = setInterval(() => {
          if (!document.activeElement?.closest('#eventsSlideshow')) forward();
        }, 2500);
      }
    };
    document.addEventListener('visibilitychange', syncTimer);
    wide.addEventListener('change', syncTimer);
    prev?.addEventListener('click', previous);
    next?.addEventListener('click', forward);
    syncTimer();
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', syncTimer);
      wide.removeEventListener('change', syncTimer);
      prev?.removeEventListener('click', previous);
      next?.removeEventListener('click', forward);
    };
  }, [view, track, dots, prev, next]);

  if (!view || !track || !dots) return null;
  const { items } = view;
  const total = items.length;

  function openSlide(click) {
    if (Date.now() < suppressClicksUntil.current) return;
    const slide = click.currentTarget;
    const { type, club, idx } = slide.dataset;
    const university = items.find(item => item.university && Number(club) === 0 && item.index === Number(idx));
    if (university) {
      if (university.type === 'event') window.openEventModal(university);
      else window.location.href = '/pages/miu-hub.html#post-' + university.id;
      return;
    }
    const item = items.find(item => item.contentType === type && Number(item.clubId) === Number(club) && item.index === Number(idx));
    if (!item) return;
    if (['sponsor', 'booth'].includes(type))
      window.openClubContentInfoPopup(item, type, { name: item.clubName, image: item.clubImage }, slide);
    else if (type === 'event' && typeof window.openEventModal === 'function') window.openEventModal({ ...item, eventIndex: item.index });
  }

  return (
    <>
      {countPortal('upcomingEventsStat', items.filter(item => item.contentType === 'event').length)}
      {createPortal(
        total ? (
          items
            .map((_, position) => items[(view.index + position) % total])
            .map((item, position) => (
              <UpcomingSlide
                key={`${item.contentType}-${item.clubId}-${item.index}`}
                item={item}
                active={position === 0}
                onClick={openSlide}
              />
            ))
        ) : (
          <EmptyUpcoming />
        ),
        track
      )}
      {createPortal(
        total > 1
          ? items.map((_, dot) => (
              <button
                key={dot}
                type="button"
                className={dot === view.index ? 'active' : ''}
                aria-current={dot === view.index}
                data-slide={dot}
                aria-label={`Go to slide ${dot + 1} of ${total}`}
                onClick={event => {
                  index = Number(event.currentTarget.dataset.slide);
                  restoreFocus.current = document.activeElement === event.currentTarget;
                  view.redraw();
                }}
              />
            ))
          : null,
        dots
      )}
    </>
  );
}
