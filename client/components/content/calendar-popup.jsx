import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { CalendarMonth } from '../home/home-calendar.jsx';
import { MIU_SEAL_SMALL } from '../../lib/brand.js';
import { eventTime } from '../../lib/helpers.js';

const parseDate = value => {
  const plain = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const date = plain ? new Date(+plain[1], +plain[2] - 1, +plain[3]) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

// Same event list as the home page calendar: every club event plus MIU/faculty events.
async function loadEvents() {
  const getJson = async url => {
    const response = await fetch(url, { cache: 'no-cache' });
    if (!response.ok) throw new Error('Events could not be loaded.');
    return response.json();
  };
  const [clubs, university] = await Promise.allSettled([getJson('/api/clubs?media=links'), getJson('/api/university-content')]);
  if (clubs.status === 'rejected' && university.status === 'rejected') throw clubs.reason;
  const clubList = clubs.status === 'fulfilled' && Array.isArray(clubs.value) ? clubs.value : [];
  const universityList = university.status === 'fulfilled' && Array.isArray(university.value) ? university.value : [];
  const clubEvents = clubList.flatMap(club =>
    (Array.isArray(club.events) ? club.events : []).map((event, eventIndex) => ({
      ...event,
      clubId: club.id,
      clubName: club.name,
      clubImage: club.image,
      eventIndex
    }))
  );
  const universityEvents = universityList
    .filter(item => item.type === 'event')
    .map(event => ({
      ...event,
      clubId: 0,
      clubName: event.organization?.name || 'Misr International University',
      clubImage: event.organization?.image || MIU_SEAL_SMALL,
      eventIndex: event.id,
      university: true,
      universityContentId: event.id
    }));
  return [...clubEvents, ...universityEvents].map(event => ({ ...event, parsed: parseDate(event.date) })).filter(event => event.parsed);
}

async function openEvent(event) {
  if (typeof window.openEventModal !== 'function') {
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = '/assets/js/event-popup-loader.js?v=20261206react1';
      script.onload = resolve;
      script.onerror = reject;
      document.body.append(script);
    });
  }
  await window.openEventModal(event);
}

function CalendarPopupDayEvent({ event, onOpen }) {
  const image = useRef(null);
  const hasImage = window.miuEventPictures(event, 160).length > 0;
  useLayoutEffect(() => {
    if (image.current) window.showMiuEventPicture(image.current, event, 160);
  }, [event]);

  const meta = [event.clubName, eventTime(event.time), event.location].filter(Boolean).join(' \u00b7 ');
  return (
    <button type="button" className="calendar-day-event-option" onClick={() => onOpen(event)}>
      {hasImage && <img ref={image} alt="" />}
      <span className="calendar-day-event-copy">
        <strong>{event.title || 'Event'}</strong>
        <span>{meta}</span>
      </span>
    </button>
  );
}

export function CalendarPopup() {
  const modal = useRef(null);
  const dayModal = useRef(null);
  const data = useRef({ events: null, loading: null, monthRevision: 0 });
  const [built, setBuilt] = useState(false);
  const [month, setMonth] = useState(null);
  const [day, setDay] = useState(null);

  function close() {
    if (window.MiuUI?.modals?.close) window.MiuUI.modals.close(modal.current);
    else modal.current.classList.add('hidden');
    document.body.classList.remove('modal-open');
  }

  function closeDay() {
    dayModal.current.classList.add('hidden');
    if (modal.current.classList.contains('hidden')) document.body.classList.remove('modal-open');
  }

  useLayoutEffect(() => {
    if (window.openSiteCalendar) return;
    let active = true;
    const cache = data.current;

    const showDay = (events, year, monthIndex, selected) => {
      const title = new Date(year, monthIndex, selected).toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric'
      });
      setDay(previous => ({ events, title, revision: (previous?.revision || 0) + 1 }));
      dayModal.current.classList.remove('hidden');
      document.body.classList.add('modal-open');
    };

    function renderMonth(year, monthIndex, selected = null) {
      const monthDate = new Date(year, monthIndex, 1);
      year = monthDate.getFullYear();
      monthIndex = monthDate.getMonth();
      const days = Array.from({ length: new Date(year, monthIndex + 1, 0).getDate() }, (_, index) => ({ day: index + 1, events: [] }));
      cache.events.forEach((event, index) => {
        if (event.parsed.getFullYear() !== year || event.parsed.getMonth() !== monthIndex) return;
        days[event.parsed.getDate() - 1].events.push({
          event,
          index,
          picture: window.miuEventPictures(event, 120)[0],
          title: String(event.title || '')
        });
      });
      const shift = direction => renderMonth(year, monthIndex + direction);
      const select = (event, _dayEvents, selected) => {
        renderMonth(year, monthIndex, selected);
        openEvent(event).catch(() => {});
      };
      setMonth({ year, monthIndex, monthDate, days, selected, shift, select, showDay, revision: ++cache.monthRevision });
    }

    const open = async () => {
      if (!modal.current) flushSync(() => setBuilt(true));
      if (window.MiuUI?.modals?.open) window.MiuUI.modals.open(modal.current);
      else modal.current.classList.remove('hidden');
      document.body.classList.add('modal-open');
      const today = new Date();
      if (!cache.events) {
        setMonth({ prompt: 'Loading events…' });
        try {
          cache.loading ||= loadEvents();
          cache.events = await cache.loading;
        } catch {
          cache.loading = null;
          if (active) setMonth({ prompt: 'Events could not be loaded. Close the calendar and try again.' });
          return;
        }
      }
      if (active) renderMonth(today.getFullYear(), today.getMonth());
    };
    window.openSiteCalendar = open;

    const onKeyDown = event => {
      if (event.key !== 'Escape' || !modal.current) return;
      if (!dayModal.current.classList.contains('hidden')) closeDay();
      else if (!modal.current.classList.contains('hidden')) close();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      active = false;
      if (window.openSiteCalendar === open) delete window.openSiteCalendar;
      document.removeEventListener('keydown', onKeyDown);
      if (modal.current && (!modal.current.classList.contains('hidden') || !dayModal.current.classList.contains('hidden'))) {
        document.body.classList.remove('modal-open');
      }
    };
  }, []);

  if (!built) return null;
  return createPortal(
    <>
      <div
        ref={modal}
        className="calendar-modal hidden"
        id="calendarModal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="calendarTitle"
        onClick={event => {
          if (event.target === modal.current) close();
        }}
      >
        <div className="calendar-panel">
          <div className="modal-close-rail">
            <button
              id="calendarClose"
              className="calendar-close-btn"
              type="button"
              data-site-calendar-close=""
              aria-label="Close calendar"
              onClick={close}
            >
              {'\u00d7'}
            </button>
          </div>
          <div className="calendar-head">
            <div className="calendar-head-title">
              <h2 id="calendarTitle">Events calendar</h2>
            </div>
          </div>
          <div className="calendar-grid" id="calendarGrid">
            {month && <CalendarMonth month={month} popup key={month.revision} />}
          </div>
        </div>
      </div>
      <div
        ref={dayModal}
        className="event-modal hidden"
        id="calendarDayEventsModal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="calendarDayEventsTitle"
        onClick={event => {
          if (event.target === dayModal.current) closeDay();
        }}
      >
        <section className="event-modal-panel calendar-day-events-panel">
          <div className="modal-close-rail">
            <button
              className="calendar-close-btn event-modal-close"
              type="button"
              data-site-calendar-day-close=""
              aria-label="Close day events"
              onClick={closeDay}
            >
              {'\u00d7'}
            </button>
          </div>
          <h2 id="calendarDayEventsTitle" className="calendar-day-events-title">
            {day?.title || 'Events'}
          </h2>
          <div id="calendarDayEventsList" className="calendar-day-events-list">
            {day?.events.map((event, index) => (
              <CalendarPopupDayEvent
                key={day.revision + '-' + index}
                event={event}
                onOpen={event => {
                  closeDay();
                  openEvent(event).catch(() => {});
                }}
              />
            ))}
          </div>
        </section>
      </div>
    </>,
    document.body
  );
}
