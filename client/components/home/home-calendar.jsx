import { useLayoutEffect, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { createStore, useStore } from '../../lib/store.js';

const store = createStore({ month: null, day: null });
function publish(change) {
  store.set({ ...store.get(), ...change }, flushSync);
}

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const sameDay = (date, year, month, day) => date.getFullYear() === year && date.getMonth() === month && date.getDate() === day;

export function CalendarMonth({ month, popup = false }) {
  if (month.prompt)
    return (
      <p className="calendar-month-prompt" role={month.error || popup ? 'status' : undefined}>
        {month.prompt}
      </p>
    );

  const { year, monthIndex, monthDate, days, selected, shift, select, showDay } = month;
  return (
    <>
      <div className="calendar-month-filter">
        <button
          type="button"
          {...{ [popup ? 'data-shift' : 'data-calendar-shift']: '-1' }}
          aria-label="Previous month"
          onClick={() => shift(-1)}
        >
          {'\u2039'}
        </button>
        <strong aria-live="polite">{monthDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</strong>
        <button type="button" {...{ [popup ? 'data-shift' : 'data-calendar-shift']: '1' }} aria-label="Next month" onClick={() => shift(1)}>
          {'\u203a'}
        </button>
      </div>
      <div className="calendar-week">
        {weekdays.map(day => (
          <span key={day}>{day}</span>
        ))}
      </div>
      <div className="calendar-days">
        {Array.from({ length: monthDate.getDay() }, (_, index) => (
          <span key={'blank-' + index} />
        ))}
        {days.map(({ day, events }) => (
          <div className={'calendar-day' + (selected === day ? ' is-selected' : '')} key={day} data-day={day}>
            <strong>{String(day)}</strong>
            {events.map(({ event, index, picture, title }, position) => (
              <button
                type="button"
                key={index}
                className={'calendar-event' + (position >= 1 ? ' extra' : '')}
                data-idx={index}
                data-day={day}
                title={title}
                onClick={() =>
                  select(
                    event,
                    events.map(row => row.event),
                    day
                  )
                }
              >
                {picture?.src ? (
                  <img
                    className={picture.isLogo ? 'university-brand-image' : ''}
                    src={String(picture.src)}
                    alt=""
                    loading="lazy"
                    decoding="async"
                  />
                ) : null}
                {title}
              </button>
            ))}
            {events.length > 1 ? (
              <button
                type="button"
                className="calendar-more"
                data-day={popup ? day : undefined}
                data-more={events.length - 1}
                aria-expanded="false"
                onClick={() =>
                  showDay(
                    events.map(row => row.event),
                    year,
                    monthIndex,
                    day
                  )
                }
              >
                See {events.length - 1} more
              </button>
            ) : null}
          </div>
        ))}
      </div>
    </>
  );
}

function DayEvent({ row, onOpen }) {
  const [failed, setFailed] = useState(false);
  const { event, image, meta } = row;
  return (
    <button type="button" className={'calendar-day-event-option' + (event.yearPlan ? ' is-year-plan' : '')} onClick={() => onOpen(event)}>
      {image && !failed ? <img src={String(image)} alt="" onError={() => setFailed(true)} /> : null}
      <span className="calendar-day-event-copy">
        <strong>{String(event.title || 'Event')}</strong>
        <span>{meta}</span>
      </span>
    </button>
  );
}

export function HomeCalendar() {
  const { month, day } = useStore(store);
  const grid = document.getElementById('calendarGrid');
  const list = document.getElementById('calendarDayEventsList');

  useLayoutEffect(() => {
    if (month?.scrollToDay) grid?.querySelector(`[data-day="${month.selected}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [grid, month]);

  return (
    <>
      {grid && month && createPortal(<CalendarMonth month={month} />, grid, 'month-' + month.revision)}
      {list &&
        day &&
        createPortal(
          day.rows.map((row, index) => <DayEvent key={index} row={row} onOpen={day.onOpen} />),
          list,
          'day-' + day.revision
        )}
    </>
  );
}

export function initializeHomeCalendar() {
  const calendarButton = document.getElementById('calendarButton');
  const calendarModal = document.getElementById('calendarModal');
  const calendarClose = document.getElementById('calendarClose');
  const calendarTitle = document.getElementById('calendarTitle');
  const dayEventsModal = document.getElementById('calendarDayEventsModal');
  const dayEventsTitle = document.getElementById('calendarDayEventsTitle');
  const dayEventsList = document.getElementById('calendarDayEventsList');
  const dayEventsClose = document.getElementById('calendarDayEventsClose');
  let selectedCalendarDay = null,
    calendarYear = new Date().getFullYear(),
    calendarMonth = new Date().getMonth();
  // When set, the calendar shows one club: its events plus its approved year plan.
  let calendarClub = null;
  let monthRevision = 0,
    dayRevision = 0;
  const openCalendar = async (options = {}) => {
    calendarClub = options?.club ? { club: options.club, plan: Array.isArray(options.plan) ? options.plan : [] } : null;
    window.MiuUI.modals.open(calendarModal);
    selectedCalendarDay = null;
    publish({ month: { prompt: 'Loading events…', revision: ++monthRevision } });
    try {
      await Promise.allSettled([clubsLoadPromise || (!clubsLoaded ? loadClubs() : Promise.resolve()), loadUniversityContentInBackground()]);
      const today = new Date();
      let start = new Date(today.getFullYear(), today.getMonth(), 1);
      if (calendarClub) {
        // Open on this month if the club has something in it, otherwise on its next activity.
        const startOfMonth = start.getTime();
        const dates = getCalendarEvents()
          .map(event => event.parsed)
          .sort((a, b) => a - b);
        const thisMonth = dates.some(date => date.getFullYear() === today.getFullYear() && date.getMonth() === today.getMonth());
        const upcoming = dates.find(date => date.getTime() >= startOfMonth) || dates[dates.length - 1];
        if (!thisMonth && upcoming) start = upcoming;
      }
      renderCalendar(start.getFullYear(), start.getMonth());
    } catch {
      publish({
        month: { prompt: 'Events could not be loaded. Close the calendar and try again.', error: true, revision: ++monthRevision }
      });
    }
  };

  const parseDate = value => {
    // Plain YYYY-MM-DD dates are calendar days, not UTC instants.
    const plain = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const d = plain ? new Date(+plain[1], +plain[2] - 1, +plain[3]) : new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  };

  function getCalendarEvents() {
    const all = getAllEvents()
      .map(event => ({ ...event, parsed: parseDate(event.date) }))
      .filter(event => event.parsed);
    if (!calendarClub) return all;
    const { club, plan } = calendarClub;
    const planDays = plan.flatMap(entry => {
      const first = parseDate(entry.date);
      if (!first) return [];
      const last = parseDate(entry.endDate) || first;
      const days = [];
      for (let day = new Date(first); day <= last && days.length < 62; day.setDate(day.getDate() + 1)) {
        days.push({ ...entry, yearPlan: true, clubId: club.id, clubName: club.name, clubImage: club.image, parsed: new Date(day) });
      }
      return days;
    });
    return [...all.filter(event => Number(event.clubId) === Number(club.id)), ...planDays];
  }

  function yearPlanDetail(event) {
    return ['Year plan', event.description].filter(Boolean).join(' · ');
  }

  function closeDayEventsModal() {
    dayEventsModal?.classList.add('hidden');
    document.body.classList.remove('modal-open');
  }

  function openDayEventsModal(dayEvents, year, month, day) {
    if (!dayEventsModal || !dayEventsTitle || !dayEventsList) return;
    const date = new Date(year, month, day);
    dayEventsTitle.textContent = date.toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric'
    });
    const rows = dayEvents.map(event => ({
      event,
      image: event.yearPlan ? event.image || event.clubImage : window.miuEventPictures(event, 160)[0]?.src,
      meta: event.yearPlan
        ? yearPlanDetail(event)
        : [event.clubName, window.formatSiteTime(event.time), event.location].filter(Boolean).join(' \u00b7 ')
    }));
    publish({
      day: {
        rows,
        revision: ++dayRevision,
        onOpen: event => {
          if (event.yearPlan) return;
          closeDayEventsModal();
          if (typeof window.openEventModal === 'function') window.openEventModal(event);
        }
      }
    });
    dayEventsModal.classList.remove('hidden');
    document.body.classList.add('modal-open');
    dayEventsClose?.focus();
  }

  function renderCalendar(year = new Date().getFullYear(), month = new Date().getMonth(), scrollToDay = false) {
    calendarYear = year;
    calendarMonth = month;
    const events = getCalendarEvents();
    const monthDate = new Date(year, month, 1);
    year = monthDate.getFullYear();
    month = monthDate.getMonth();
    if (calendarTitle) calendarTitle.textContent = calendarClub ? `${calendarClub.club.name} calendar` : 'Events calendar';

    const days = Array.from({ length: new Date(year, month + 1, 0).getDate() }, (_, i) => ({ day: i + 1, events: [] }));
    events.forEach((event, index) => {
      if (event.parsed.getFullYear() !== year || event.parsed.getMonth() !== month) return;
      const picture = event.yearPlan ? { src: event.image || event.clubImage, isLogo: true } : window.miuEventPictures(event, 120)[0];
      days[event.parsed.getDate() - 1].events.push({ event, index, picture, title: String(event.title || '') });
    });

    const shift = direction => {
      selectedCalendarDay = null;
      const next = new Date(year, month + direction, 1);
      renderCalendar(next.getFullYear(), next.getMonth());
    };
    const select = (event, dayEvents, day) => {
      selectedCalendarDay = day;
      renderCalendar(year, month);
      if (event.yearPlan) openDayEventsModal(dayEvents, year, month, day);
      else if (typeof window.openEventModal === 'function') window.openEventModal(event);
    };
    publish({
      month: {
        year,
        monthIndex: month,
        monthDate,
        days,
        selected: selectedCalendarDay,
        shift,
        select,
        showDay: openDayEventsModal,
        scrollToDay: scrollToDay && selectedCalendarDay,
        revision: ++monthRevision
      }
    });
  }

  if (calendarButton) calendarButton.addEventListener('click', openCalendar);
  document.addEventListener('click', event => {
    if (event.target.closest('a[href="/#calendar"]') && (location.pathname === '/' || location.pathname === '/index.html')) {
      event.preventDefault();
      openCalendar();
    }
  });
  if (location.hash === '#calendar') {
    openCalendar();
    history.replaceState(history.state, '', `${location.pathname}${location.search}`);
  }
  if (calendarClose) calendarClose.addEventListener('click', () => window.MiuUI.modals.close(calendarModal));
  if (calendarModal)
    calendarModal.addEventListener('click', event => {
      if (event.target === calendarModal) window.MiuUI.modals.close(calendarModal);
    });
  if (dayEventsClose) dayEventsClose.addEventListener('click', closeDayEventsModal);
  if (dayEventsModal) {
    dayEventsModal.addEventListener('click', event => {
      if (event.target === dayEventsModal) closeDayEventsModal();
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !dayEventsModal.classList.contains('hidden')) closeDayEventsModal();
    });
  }

  window.openClubCalendar = (club, plan) => openCalendar({ club, plan });
  window.openCalendarAt = (year, month, day) => {
    calendarClub = null;
    window.MiuUI.modals.open(calendarModal);
    selectedCalendarDay = Number.isInteger(day) ? day : null;
    renderCalendar(year, month, true);
  };
  window.refreshOpenCalendar = () => {
    if (calendarModal.classList.contains('hidden')) return;
    renderCalendar(calendarYear, calendarMonth);
    if (dayEventsModal && !dayEventsModal.classList.contains('hidden') && selectedCalendarDay) {
      const events = getCalendarEvents().filter(event => sameDay(event.parsed, calendarYear, calendarMonth, selectedCalendarDay));
      openDayEventsModal(events, calendarYear, calendarMonth, selectedCalendarDay);
    }
  };
}
