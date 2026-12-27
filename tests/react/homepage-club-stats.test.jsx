import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { renderToStaticMarkup } from 'react-dom/server';
import { act, render } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import { HomepageClubStats } from '../../client/components/home/homepage-club-stats.jsx';
import '../../client/entries/home-page.jsx';

const source = readFileSync('client/lib/home-data.js', 'utf8').replaceAll('\r', '');
const loader = source.slice(
  source.indexOf('async function loadClubs('),
  source.indexOf('async function loadUniversityContentInBackground(')
);
const gridStart = source.indexOf('function renderClubGrid()');
const grid = source.slice(gridStart, source.indexOf('  window.updateFeaturedClubs?.(state.clubs);', gridStart));

test('the club loader updates the unfiltered homepage totals and preserves them on failure', async () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  render(<HomepageClubStats />);
  const ids = ['totalClubsStat', 'openClubsStat', 'fullClubsStat', 'openingSoonClubsStat'];
  const read = () => ids.map(id => container.querySelector('#' + id).textContent);
  const defaults = read();
  expect(defaults).toEqual(ids.map(() => '\u2014'));

  const fetch = vi
    .fn()
    .mockResolvedValueOnce({ ok: false, status: 404 })
    .mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ['open', 'open', 'full', 'opening-soon', 'closed'].map(status => ({ status }))
    })
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ ok: true, status: 200, json: async () => [] });
  const { loadClubs } = runInNewContext(loader + grid + '\n}\n;({ loadClubs })', {
    fetch,
    window,
    state: { clubs: [], activeCategory: '__recruiting__', searchQuery: 'no matches' },
    clubsLoaded: false,
    clubsLoadedAt: 0,
    clubsLoadPromise: null,
    universityContentPrefetchScheduled: true,
    publicDataCacheKeys: { clubs: 'clubs' },
    readPublicDataCache: () => null,
    writePublicDataCache() {},
    samePublicData: (a, b) => JSON.stringify(a) === JSON.stringify(b),
    clubGrid: container.querySelector('#clubGrid'),
    renderEventsSlideshow() {},
    renderTodayEvents() {}
  });

  await act(async () => {
    await expect(loadClubs()).rejects.toThrow('Could not load club events.');
  });
  expect(read()).toEqual(defaults);
  await act(() => loadClubs());
  expect(read()).toEqual(['5', '2', '1', '1']);
  await act(async () => {
    await expect(loadClubs(true)).rejects.toThrow('offline');
  });
  expect(read()).toEqual(['5', '2', '1', '1']);
  await act(() => loadClubs(true));
  expect(read()).toEqual(['0', '0', '0', '0']);
  expect(fetch.mock.calls).toEqual(Array.from({ length: 4 }, () => ['/api/clubs?media=links', { cache: 'no-cache' }]));
});
