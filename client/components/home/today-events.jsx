import { memo, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createStore, useStore } from '../../lib/store.js';
import { eventTime } from '../../lib/helpers.js';

const store = createStore(null);

export function updateTodayEvents() {
  const strip = document.getElementById('todayEvents');
  if (!strip) return;
  const previousScroll = strip.querySelector('.today-events-viewport')?.scrollLeft || 0;
  const start = startOfLocalDay(new Date());
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  const events = getAllEvents()
    .map(event => ({ ...event, parsed: parseEventDate(event.date) }))
    .filter(event => event.parsed && event.parsed >= start && event.parsed < end)
    .sort((left, right) => left.parsed - right.parsed);
  // Unchanged events keep their strip, so its pictures and scroll position stay put.
  if (JSON.stringify(store.get()?.events) === JSON.stringify(events)) return;
  store.set({ events, previousScroll, revision: (store.get()?.revision ?? 0) + 1 });
}

export function TodayEvents() {
  const data = useStore(store);
  const strip = document.getElementById('todayEvents');
  useLayoutEffect(() => {
    if (strip && data && !data.events.length) strip.classList.add('hidden');
  }, [strip, data]);
  if (!strip || !data?.events.length) return null;
  return createPortal(<Timeline data={data} strip={strip} />, strip, String(data.revision));
}

const EventChip = memo(function EventChip({ event, events }) {
  const picture = window.miuEventPictures(event, 160)[0];
  const time = event.time ? eventTime(event.time) : 'Today';
  const href = event.university
    ? '/pages/event.html?university=' + event.id
    : '/pages/event.html?club=' + event.clubId + '&event=' + event.eventIndex;
  return (
    <a
      className="today-event-chip"
      href={href}
      data-club={String(event.clubId)}
      data-idx={String(event.eventIndex)}
      onClick={click => {
        const chip = click.currentTarget;
        const selected = events.find(
          item => Number(item.clubId) === Number(chip.dataset.club) && item.eventIndex === Number(chip.dataset.idx)
        );
        if (selected && typeof window.openEventModal === 'function') {
          click.preventDefault();
          window.openEventModal(selected);
        }
      }}
    >
      {picture ? (
        <img className={picture.isLogo ? 'university-brand-image' : ''} src={picture.src} alt="" loading="lazy" decoding="async" />
      ) : null}
      <span className="today-event-title">{String(event.title || 'Event')}</span>
      <span className="today-event-time">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
        {time}
      </span>
      <span className="today-event-go" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
          <path d="m10 6 6 6-6 6" />
        </svg>
      </span>
    </a>
  );
});

function Timeline({ data, strip }) {
  const { events, previousScroll } = data;
  const viewportRef = useRef(null);
  const controls = useRef(null);
  const [paused, setPaused] = useState(() => strip.dataset.autoplayPaused === 'true');
  const [reducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)'));
  const [reduce, setReduce] = useState(reducedMotion.matches);
  const [dots, setDots] = useState({ count: 0, active: 0 });
  const scrollToDot = useRef(null);

  useLayoutEffect(() => {
    strip.classList.remove('hidden');
    const viewport = viewportRef.current;
    const arrows = controls.current.querySelectorAll('[data-today-direction]');
    const chips = [...viewport.querySelectorAll('.today-event-chip')];
    viewport.scrollLeft = previousScroll;
    const controller = new AbortController();
    const { signal } = controller;
    let interacting = false;

    const stops = () => {
      const end = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
      const left = viewport.getBoundingClientRect().left;
      return [
        ...new Set([
          0,
          ...chips.map(chip => Math.round(Math.min(end, Math.max(0, chip.getBoundingClientRect().left - left + viewport.scrollLeft - 2)))),
          end
        ])
      ].sort((a, b) => a - b);
    };
    const syncArrows = () => {
      const end = viewport.scrollWidth - viewport.clientWidth;
      arrows[0].disabled = viewport.scrollLeft <= 2;
      arrows[1].disabled = viewport.scrollLeft >= end - 2;
      const left = viewport.getBoundingClientRect().left;
      const current = chips.find(chip => chip.getBoundingClientRect().left >= left - 3) || chips[chips.length - 1];
      chips.forEach(chip => chip.classList.toggle('is-current', chip === current));
      const pages = stops();
      const active = pages.reduce((found, position, index) => (position <= viewport.scrollLeft + 3 ? index : found), 0);
      setDots(current => (current.count === pages.length && current.active === active ? current : { count: pages.length, active }));
    };
    scrollToDot.current = index => viewport.scrollTo({ left: stops()[index] ?? 0, behavior: reducedMotion.matches ? 'instant' : 'smooth' });
    const move = (direction, loop = false) => {
      const positions = stops();
      const next =
        direction > 0 ? positions.find(left => left > viewport.scrollLeft + 3) : positions.findLast(left => left < viewport.scrollLeft - 3);
      viewport.scrollTo({ left: next ?? (loop ? 0 : viewport.scrollLeft), behavior: reducedMotion.matches ? 'instant' : 'smooth' });
    };
    strip.addEventListener(
      'pointerenter',
      () => {
        interacting = true;
      },
      { signal }
    );
    strip.addEventListener(
      'pointerleave',
      () => {
        interacting = false;
      },
      { signal }
    );
    strip.addEventListener(
      'pointerdown',
      () => {
        interacting = true;
      },
      { signal }
    );
    strip.addEventListener(
      'pointerup',
      event => {
        if (event.pointerType !== 'mouse') interacting = false;
      },
      { signal }
    );
    strip.addEventListener(
      'pointercancel',
      () => {
        interacting = false;
      },
      { signal }
    );
    const timer = setInterval(() => {
      if (
        !document.hidden &&
        strip.dataset.autoplayPaused !== 'true' &&
        !interacting &&
        !reducedMotion.matches &&
        !strip.contains(document.activeElement) &&
        viewport.scrollWidth > viewport.clientWidth + 2
      )
        move(1, true);
    }, 2500);
    arrows.forEach(button => button.addEventListener('click', () => move(Number(button.dataset.todayDirection)), { signal }));
    viewport.addEventListener('scroll', syncArrows, { passive: true, signal });
    viewport.addEventListener(
      'keydown',
      event => {
        if (event.target !== viewport || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        if (event.key === 'Home' || event.key === 'End')
          viewport.scrollTo({ left: event.key === 'Home' ? 0 : viewport.scrollWidth, behavior: 'instant' });
        else move(event.key === 'ArrowLeft' ? -1 : 1);
      },
      { signal }
    );
    let drag = null,
      suppressClickUntil = 0;
    viewport.addEventListener(
      'pointerdown',
      event => {
        if (event.pointerType !== 'mouse' || event.button !== 0) return;
        drag = { id: event.pointerId, x: event.clientX, left: viewport.scrollLeft, active: false };
      },
      { signal }
    );
    viewport.addEventListener(
      'pointermove',
      event => {
        if (!drag || drag.id !== event.pointerId) return;
        const delta = event.clientX - drag.x;
        if (!drag.active && Math.abs(delta) < 8) return;
        drag.active = true;
        viewport.classList.add('is-dragging');
        if (!viewport.hasPointerCapture(event.pointerId)) viewport.setPointerCapture(event.pointerId);
        event.preventDefault();
        viewport.scrollLeft = drag.left - delta;
      },
      { signal }
    );
    const stopDrag = () => {
      if (drag?.active) suppressClickUntil = Date.now() + 400;
      drag = null;
      viewport.classList.remove('is-dragging');
    };
    viewport.addEventListener('pointerup', stopDrag, { signal });
    viewport.addEventListener('pointercancel', stopDrag, { signal });
    viewport.addEventListener('lostpointercapture', stopDrag, { signal });
    viewport.addEventListener(
      'pointerleave',
      () => {
        if (!drag?.active) drag = null;
      },
      { signal }
    );
    viewport.addEventListener('dragstart', event => event.preventDefault(), { signal });
    viewport.addEventListener(
      'click',
      event => {
        if (Date.now() < suppressClickUntil) {
          event.preventDefault();
          event.stopImmediatePropagation();
        }
      },
      { capture: true, signal }
    );
    reducedMotion.addEventListener('change', () => setReduce(reducedMotion.matches), { signal });
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(syncArrows) : null;
    observer?.observe(viewport);
    syncArrows();
    return () => {
      clearInterval(timer);
      controller.abort();
      observer?.disconnect();
    };
  }, [previousScroll, reducedMotion, strip]);

  return (
    <>
      <div className="today-events-head">
        <span className="today-events-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
            <rect x="3" y="5" width="18" height="16" rx="2" />
            <path d="M8 3v5m8-5v5M3 10h18m-12 5h2m4 0h2m-8 3h2" />
          </svg>
        </span>
        <span className="today-events-heading">
          <span className="today-events-label" id="todayEventsLabel">
            Happening today
          </span>
        </span>
        <a className="today-events-all" href="/pages/events.html">
          View all <span aria-hidden="true">{'\u2192'}</span>
        </a>
      </div>
      <div
        ref={viewportRef}
        className="today-events-viewport"
        id="todayEventsTrack"
        tabIndex={0}
        role="region"
        aria-labelledby="todayEventsLabel"
        aria-roledescription="carousel"
      >
        {events.map((event, index) => (
          <EventChip key={index} event={event} events={events} />
        ))}
      </div>
      <div className="today-events-dots" role="group" aria-label={'Today\u2019s events pages'}>
        {Array.from({ length: dots.count > 1 ? dots.count : 0 }, (_, index) => (
          <button
            key={index}
            type="button"
            aria-label={`Show page ${index + 1} of ${dots.count}`}
            aria-current={index === dots.active}
            onClick={() => scrollToDot.current(index)}
          />
        ))}
      </div>
      <div ref={controls} className="today-events-controls">
        <button
          className="today-events-arrow today-events-pause"
          type="button"
          aria-controls="todayEventsTrack"
          aria-label={paused ? 'Play event timeline' : 'Pause event timeline'}
          aria-pressed={paused}
          hidden={events.length < 2 || reduce}
          onClick={() => {
            strip.dataset.autoplayPaused = String(!paused);
            setPaused(!paused);
          }}
        >
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d={paused ? 'm9 5 11 7-11 7z' : 'M7 5h4v14H7zm6 0h4v14h-4z'} />
          </svg>
        </button>
        <button
          className="today-events-arrow"
          type="button"
          data-today-direction="-1"
          aria-label="Previous events"
          aria-controls="todayEventsTrack"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="m14 6-6 6 6 6" />
          </svg>
        </button>
        <button
          className="today-events-arrow"
          type="button"
          data-today-direction="1"
          aria-label="Next events"
          aria-controls="todayEventsTrack"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="m10 6 6 6-6 6" />
          </svg>
        </button>
      </div>
    </>
  );
}
