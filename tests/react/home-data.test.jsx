import { act, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import { ClubGrid, updateClubGrid } from '../../client/components/clubs/club-grid.jsx';
import { initializeHomeData } from '../../client/lib/home-data.js';

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

test('the home data module renders the public directory and refreshes university events', async () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  render(<ClubGrid />);
  initializeHomeData();
  const update = vi.fn();
  const records = [{ id: 9, name: 'Robotics Club', status: 'open', image: '/robots.png', events: [] }];
  const events = [{ id: 11, type: 'event', title: 'University Open Day', date: '2035-06-03' }];
  const ok = data => ({ ok: true, json: async () => data });
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(ok(events))
    .mockResolvedValueOnce(ok(records))
    .mockResolvedValueOnce(ok(records))
    .mockResolvedValueOnce(ok([]));
  const watch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('siteStartup', { watch });
  vi.stubGlobal('MiuSearch', { matchesSearch: () => true });
  vi.stubGlobal('updateClubGrid', updateClubGrid);
  vi.stubGlobal('updateEventsSlideshow', update);

  await act(() => window.loadClubs());
  expect(container.querySelector('#clubGrid .club-name').textContent).toBe('Robotics Club');
  expect(window.clubsLoaded).toBe(true);
  expect(window.clubsLoadPromise).toBeNull();
  expect(window.getAllEvents()[0]).toMatchObject({ title: 'University Open Day', university: true, eventIndex: 11 });
  expect(watch).toHaveBeenCalledOnce();
  await act(() => watch.mock.calls[0][0]());
  expect(window.getAllEvents()).toEqual([]);
  expect(update).toHaveBeenCalled();
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    '/api/university-content',
    '/api/clubs?media=links',
    '/api/clubs?media=links',
    '/api/university-content'
  ]);
});
