import { act, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import { EventsSlideshow, updateEventsSlideshow } from '../../client/components/home/events-slideshow.jsx';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('Upcoming Events renders slides, navigates by button and swipe, and opens the existing event modal', async () => {
  vi.useFakeTimers();
  const wide = Object.assign(new EventTarget(), { matches: true });
  vi.stubGlobal('matchMedia', query => (query === '(min-width: 741px)' ? wide : Object.assign(new EventTarget(), { matches: false })));
  vi.stubGlobal('formatSiteTime', () => '9:00 AM');
  vi.stubGlobal('miuEventPictures', () => [{ src: '/event.png', isLogo: true }]);
  vi.stubGlobal('isMiuEventLogo', () => false);
  const open = vi.fn();
  vi.stubGlobal('openEventModal', open);
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  render(<EventsSlideshow />);
  const track = container.querySelector('#eventsSlideshowTrack');
  const dots = container.querySelector('#eventsSlideshowDots');
  const next = container.querySelector('#slideNext');
  const stat = container.querySelector('#upcomingEventsStat');
  const firstTitle = () => track.querySelector('.event-slide.active h3')?.textContent;
  const event = {
    clubId: 1,
    index: 0,
    clubName: 'Art Club',
    contentType: 'event',
    title: 'Arts & Crafts',
    date: '2035-06-03',
    parsedDate: new Date(2035, 5, 3),
    time: '09:00',
    attendanceEnabled: true
  };
  const other = { ...event, index: 1, title: 'Second Event' };
  const feed = {
    clubId: 0,
    index: 10,
    id: 10,
    university: true,
    contentType: 'feed',
    type: 'feed',
    title: 'MIU Poll',
    interaction: 'poll'
  };
  let items = [];
  const redraw = () => updateEventsSlideshow(items, redraw);
  act(redraw);
  expect(track.querySelector('.events-empty p').textContent).toBe('Nothing new right now.');
  expect([...container.querySelectorAll('#eventsSlideshow header a, .events-empty a')].map(link => link.getAttribute('href'))).toEqual([
    '/pages/miu-hub.html',
    '/pages/events.html',
    '/pages/miu-hub.html',
    '/pages/events.html'
  ]);
  expect(stat.textContent).toBe('0');
  expect(next.hidden).toBe(true);

  items = [event, other, feed];
  act(redraw);
  expect(stat.textContent).toBe('2');
  expect(firstTitle()).toBe('Arts & Crafts');
  expect(track.querySelector('.miu-slide-image').getAttribute('loading')).toBe('eager');
  expect(track.querySelector('.event-attendance-status').textContent).toBe('Attendance taken');
  expect(track.querySelector('.content-type-badge').textContent).toBe('MIU POLL');
  fireEvent.click(track.querySelector('.event-slide.active .event-slide-cta'));
  expect(open).toHaveBeenLastCalledWith({ ...event, eventIndex: 0 });

  fireEvent.click(next);
  expect(firstTitle()).toBe('Second Event');
  const last = dots.querySelector('[data-slide="2"]');
  last.focus();
  fireEvent.click(last);
  expect(firstTitle()).toBe('MIU Poll');
  expect(document.activeElement).toBe(dots.querySelector('[aria-current="true"]'));
  document.activeElement.blur();

  const touch = (type, clientX) => Object.assign(new Event(type, { bubbles: true }), { pointerType: 'touch', clientX, clientY: 0 });
  fireEvent(track, touch('pointerdown', 110));
  fireEvent(track, touch('pointerup', 20));
  expect(firstTitle()).toBe('Arts & Crafts');
  fireEvent.click(track.querySelector('.event-slide.active .event-slide-cta'));
  expect(open).toHaveBeenCalledTimes(1);
  wide.matches = false;
  act(() => wide.dispatchEvent(new Event('change')));
  await act(() => vi.advanceTimersByTimeAsync(2500));
  expect(firstTitle()).toBe('Second Event');
  items = [];
  act(redraw);
  expect(dots.hidden).toBe(true);
  expect(track.querySelector('.events-empty')).not.toBeNull();
});
