import { act, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import { HomeCalendar, initializeHomeCalendar } from '../../client/components/home/home-calendar.jsx';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.classList.remove('modal-open');
});

test('the home calendar keeps month navigation, club year-plan dates, event actions and deep links', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2035, 5, 3, 12));
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  render(<HomeCalendar />);
  const modal = container.querySelector('#calendarModal');
  const grid = container.querySelector('#calendarGrid');
  const dayModal = container.querySelector('#calendarDayEventsModal');
  const dayList = container.querySelector('#calendarDayEventsList');
  const fetch = vi.fn().mockResolvedValue({ ok: true });
  const scroll = vi.fn();
  const club = { id: 5, name: 'Robotics Club', image: '/robotics.png' };
  const event = { title: 'Robot launch', date: '2035-06-04', time: '09:00', clubId: 5, clubName: club.name };
  const extra = { ...event, title: 'Other club', clubId: 8 };
  const plan = [{ title: 'Workshop', date: '2035-06-04', endDate: '2035-06-05', description: 'Build a rover' }];
  const open = vi.fn();
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('clubsLoaded', false);
  vi.stubGlobal('clubsLoadPromise', null);
  vi.stubGlobal('loadClubs', () => fetch('/api/clubs?media=links'));
  vi.stubGlobal('loadUniversityContentInBackground', () => fetch('/api/university-content'));
  vi.stubGlobal('getAllEvents', () => [event, extra]);
  vi.stubGlobal('miuEventPictures', () => [{ src: '/event.png', isLogo: true }]);
  vi.stubGlobal('formatSiteTime', () => '9:00 AM');
  vi.stubGlobal('openEventModal', open);
  vi.stubGlobal('MiuUI', {
    modals: {
      open: target => target.classList.remove('hidden'),
      close: target => target.classList.add('hidden')
    }
  });
  const existingScroll = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = scroll;
  try {
    initializeHomeCalendar();
    await act(async () => {
      const loading = window.openClubCalendar(club, plan);
      expect(grid.textContent).toBe('Loading events…');
      await loading;
    });
    expect(modal.classList.contains('hidden')).toBe(false);
    expect(container.querySelector('#calendarTitle').textContent).toBe('Robotics Club calendar');
    expect(grid.querySelector('[aria-live]').textContent).toBe('June 2035');
    expect([...grid.querySelectorAll('.calendar-event')].map(item => item.textContent)).toEqual(['Robot launch', 'Workshop', 'Workshop']);
    expect(grid.querySelector('.calendar-event.extra').dataset.day).toBe('4');

    fireEvent.click(grid.querySelector('.calendar-more'));
    expect(dayModal.classList.contains('hidden')).toBe(false);
    expect(document.activeElement.id).toBe('calendarDayEventsClose');
    expect(dayList.querySelector('.is-year-plan').textContent).toBe('WorkshopYear plan \u00b7 Build a rover');
    fireEvent.error(dayList.querySelector('img'));
    expect(dayList.firstElementChild.querySelector('img')).toBeNull();
    fireEvent.click(dayList.querySelector('.is-year-plan'));
    expect(open).not.toHaveBeenCalled();
    fireEvent.click(dayList.firstElementChild);
    expect(dayModal.classList.contains('hidden')).toBe(true);
    expect(open).toHaveBeenCalledWith({ ...event, parsed: new Date(2035, 5, 4) });

    fireEvent.click(grid.querySelector('[data-calendar-shift="1"]'));
    expect(grid.querySelector('[aria-live]').textContent).toBe('July 2035');
    expect(grid.querySelector('.calendar-event')).toBeNull();
    act(() => window.openCalendarAt(2035, 5, 4));
    expect(grid.querySelector('.calendar-day.is-selected').dataset.day).toBe('4');
    expect(container.querySelector('#calendarTitle').textContent).toBe('Events calendar');
    expect(scroll).toHaveBeenCalledWith({ block: 'nearest' });
    expect(grid.querySelectorAll('.calendar-event')).toHaveLength(2);
    fireEvent.click(grid.querySelector('.calendar-more'));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(dayModal.classList.contains('hidden')).toBe(true);
    fireEvent.click(container.querySelector('#calendarClose'));
    expect(modal.classList.contains('hidden')).toBe(true);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/api/clubs?media=links', '/api/university-content']);
  } finally {
    if (existingScroll) HTMLElement.prototype.scrollIntoView = existingScroll;
    else delete HTMLElement.prototype.scrollIntoView;
  }
});
