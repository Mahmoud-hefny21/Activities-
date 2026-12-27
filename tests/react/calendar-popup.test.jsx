import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { CalendarPopup } from '../../client/components/content/calendar-popup.jsx';
import { Body } from '../../client/views/pages/help.jsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.body.classList.remove('modal-open');
});

function renderCalendar(fetch) {
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('miuEventPictures', () => []);
  vi.stubGlobal('MiuUI', {
    modals: {
      open: modal => modal.classList.remove('hidden'),
      close: modal => modal.classList.add('hidden')
    }
  });
  const openEvent = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('openEventModal', openEvent);
  render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  render(<CalendarPopup />);
  return openEvent;
}

function ok(data) {
  return { ok: true, json: async () => data };
}

test('opens the popup for this month and preserves month controls and the day event list', async () => {
  const today = new Date();
  const day = 12;
  const date = [today.getFullYear(), String(today.getMonth() + 1).padStart(2, '0'), day].join('-');
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      ok([
        {
          id: 4,
          name: 'Test Club',
          events: [
            { title: 'Club Fair', date },
            { title: 'Meeting', date, time: '14:30', location: 'Hall A' }
          ]
        }
      ])
    )
    .mockResolvedValueOnce(ok([{ id: 9, type: 'event', title: 'University event', date }]));
  const openEvent = renderCalendar(fetch);
  await act(() => window.openSiteCalendar());
  expect(fetch.mock.calls).toEqual([
    ['/api/clubs?media=links', { cache: 'no-cache' }],
    ['/api/university-content', { cache: 'no-cache' }]
  ]);
  const grid = document.getElementById('calendarGrid');
  const calendar = document.getElementById('calendarModal');
  expect(calendar.classList.contains('hidden')).toBe(false);
  expect(calendar.querySelector('.modal-close-rail > #calendarClose').getAttribute('aria-label')).toBe('Close calendar');
  expect(grid.querySelector('[data-shift="-1"]').textContent).toBe('\u2039');
  const cell = grid.querySelector('.calendar-day[data-day="12"]');
  expect([...cell.querySelectorAll('.calendar-event')].map(event => event.textContent)).toEqual([
    'Club Fair',
    'Meeting',
    'University event'
  ]);
  expect(cell.querySelector('.calendar-more').dataset.day).toBe('12');
  expect(cell.querySelector('.calendar-more').textContent).toBe('See 2 more');

  fireEvent.click(cell.querySelector('.calendar-more'));
  const dayModal = document.getElementById('calendarDayEventsModal');
  expect(dayModal.classList.contains('hidden')).toBe(false);
  const options = dayModal.querySelectorAll('.calendar-day-event-option');
  expect(options[1].querySelector('.calendar-day-event-copy > span').textContent).toBe('Test Club \u00b7 2:30 PM \u00b7 Hall A');
  fireEvent.click(options[1]);
  expect(openEvent).toHaveBeenCalledWith(expect.objectContaining({ clubId: 4, eventIndex: 1, title: 'Meeting' }));
  expect(dayModal.classList.contains('hidden')).toBe(true);

  fireEvent.click(grid.querySelector('[data-shift="1"]'));
  expect(grid.querySelector('.calendar-event')).toBeNull();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(calendar.classList.contains('hidden')).toBe(true);
  await act(() => window.openSiteCalendar());
  expect(grid.querySelectorAll('.calendar-event')).toHaveLength(3);
  expect(fetch).toHaveBeenCalledTimes(2);
});

test('shows the original failure feedback and retries both feeds on reopening', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce({ ok: false })
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(ok([]))
    .mockResolvedValueOnce(ok([]));
  renderCalendar(fetch);
  await act(() => window.openSiteCalendar());
  expect(document.querySelector('#calendarGrid [role="status"]').textContent).toBe(
    'Events could not be loaded. Close the calendar and try again.'
  );
  fireEvent.click(document.getElementById('calendarClose'));
  await act(() => window.openSiteCalendar());
  expect(fetch).toHaveBeenCalledTimes(4);
  expect(document.querySelector('#calendarGrid .calendar-days')).not.toBeNull();
  expect(document.querySelector('#calendarGrid .calendar-event')).toBeNull();
});
