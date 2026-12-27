import { act, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import { TodayEvents, updateTodayEvents } from '../../client/components/home/today-events.jsx';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('Happening Today renders the local-day events with their original navigation and controls', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2035, 5, 3, 12));
  vi.stubGlobal('startOfLocalDay', value => new Date(value.getFullYear(), value.getMonth(), value.getDate()));
  vi.stubGlobal('parseEventDate', value => new Date(value + 'T00:00:00'));
  vi.stubGlobal('formatSiteTime', () => '9:00 AM');
  vi.stubGlobal('miuEventPictures', event => (event.university ? [{ isLogo: true, src: '/miu.png' }] : []));
  vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: false }));
  const modal = vi.fn();
  vi.stubGlobal('openEventModal', modal);
  const club = { title: 'Arts & Crafts', date: '2035-06-03', time: '09:00', clubId: 10, eventIndex: 0 };
  const university = { title: 'Public event', date: club.date, clubId: 0, university: true, id: 20, eventIndex: 20 };
  let events = [];
  vi.stubGlobal('getAllEvents', () => events);

  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  render(<TodayEvents />);
  const strip = container.querySelector('#todayEvents');
  act(updateTodayEvents);
  expect(strip.classList.contains('hidden')).toBe(true);
  expect(strip.childElementCount).toBe(0);

  events = [club, { ...club, date: '2035-06-04' }, university];
  act(updateTodayEvents);
  expect(strip.classList.contains('hidden')).toBe(false);
  const viewport = strip.querySelector('#todayEventsTrack');
  expect(viewport.getAttribute('aria-labelledby')).toBe('todayEventsLabel');
  const chips = [...viewport.querySelectorAll('.today-event-chip')];
  expect(chips.map(chip => chip.getAttribute('href'))).toEqual(['/pages/event.html?club=10&event=0', '/pages/event.html?university=20']);
  expect(chips[0].querySelector('.today-event-title').textContent).toBe('Arts & Crafts');
  expect(chips[0].querySelector('.today-event-time').textContent).toBe('9:00 AM');
  expect(chips[1].querySelector('.university-brand-image').getAttribute('src')).toBe('/miu.png');
  fireEvent.click(chips[0]);
  expect(modal).toHaveBeenCalledWith({ ...club, parsed: new Date(2035, 5, 3) });

  Object.defineProperties(viewport, { clientWidth: { value: 100 }, scrollWidth: { value: 300 } });
  viewport.scrollTo = vi.fn();
  fireEvent.scroll(viewport);
  expect(strip.querySelectorAll('.today-events-dots button')).toHaveLength(2);
  fireEvent.keyDown(viewport, { key: 'End' });
  expect(viewport.scrollTo).toHaveBeenLastCalledWith({ left: 300, behavior: 'instant' });
  fireEvent.click(strip.querySelector('.today-events-dots button:last-child'));
  expect(viewport.scrollTo).toHaveBeenLastCalledWith({ left: 200, behavior: 'smooth' });

  const pause = strip.querySelector('.today-events-pause');
  fireEvent.click(pause);
  expect(pause.getAttribute('aria-label')).toBe('Play event timeline');
  viewport.scrollLeft = 42;
  act(updateTodayEvents);
  expect(strip.querySelector('#todayEventsTrack').scrollLeft).toBe(42);
  expect(strip.querySelector('.today-events-pause').getAttribute('aria-pressed')).toBe('true');
  events = [];
  act(updateTodayEvents);
  expect(strip.childElementCount).toBe(0);
  expect(strip.classList.contains('hidden')).toBe(true);
});
