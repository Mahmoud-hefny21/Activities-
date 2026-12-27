import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { act, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import { ClubFilters, updateClubFilters } from '../../client/components/clubs/club-filters.jsx';

afterEach(() => vi.unstubAllGlobals());

test('club filters preserve category selection, search, reset and scroll behavior', async () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  render(<ClubFilters />);
  const chips = container.querySelector('#categoryChips');
  const filter = container.querySelector('#clubFilterToggleBtn');
  const clear = container.querySelector('#clearFiltersBtn');
  const search = container.querySelector('#clubSearchInput');
  const previous = container.querySelector('.clubs-chips-scroller .is-prev');
  const next = container.querySelector('.clubs-chips-scroller .is-next');

  const clubs = [
    { name: 'Art Club', category: 'Arts & Design', status: 'open' },
    { name: 'Stage Club', category: 'Arts & Design', status: 'closed' },
    { name: 'Robotics', category: 'Technology', status: 'open' }
  ];
  const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => clubs });
  const state = { clubs: [], activeCategory: 'All', searchQuery: '' };
  const draw = vi.fn();
  const source = readFileSync('client/lib/home-data.js', 'utf8').replaceAll('\r', '');
  const loader = source.slice(
    source.indexOf('async function loadClubs('),
    source.indexOf('async function loadUniversityContentInBackground(')
  );
  const gridStart = source.indexOf('function renderClubGrid()');
  const grid = source.slice(gridStart, source.indexOf('  window.updateClubGrid?.(filteredClubs);', gridStart));
  const { loadClubs } = runInNewContext(loader + grid + '\n  draw(filteredClubs);\n}\n;({ loadClubs })', {
    fetch,
    state,
    draw,
    window: { updateClubFilters, MiuSearch: { matchesSearch: (query, name) => name.toLowerCase().includes(query) } },
    clubGrid: container.querySelector('#clubGrid'),
    clubsLoaded: false,
    clubsLoadedAt: 0,
    clubsLoadPromise: null,
    universityContentPrefetchScheduled: true,
    publicDataCacheKeys: { clubs: 'clubs' },
    readPublicDataCache: () => null,
    writePublicDataCache() {},
    renderEventsSlideshow() {},
    renderTodayEvents() {}
  });
  expect(chips.childElementCount).toBe(0);
  await act(() => loadClubs());
  expect(chips.childElementCount).toBe(4);
  expect(chips.querySelector('.active').textContent).toBe('All clubs');
  fireEvent.click(chips.querySelector('[data-cat="Arts & Design"]'));
  expect(draw).toHaveBeenLastCalledWith(clubs.slice(0, 2));
  expect(chips.querySelector('.active').getAttribute('aria-pressed')).toBe('true');
  expect(filter.classList.contains('is-active')).toBe(true);
  expect(filter.getAttribute('aria-pressed')).toBe('false');

  fireEvent.input(search, { target: { value: '  STAGE ' } });
  expect(state.searchQuery).toBe('stage');
  expect(draw).toHaveBeenLastCalledWith([clubs[1]]);
  fireEvent.click(filter);
  expect(filter.getAttribute('aria-pressed')).toBe('true');
  expect(draw).toHaveBeenLastCalledWith([]);
  fireEvent.click(clear);
  expect(search.value).toBe('');
  expect(filter.classList.contains('is-active')).toBe(false);
  expect(draw).toHaveBeenLastCalledWith(clubs);

  Object.defineProperties(chips, { clientWidth: { value: 100 }, scrollWidth: { value: 300 } });
  chips.scrollBy = vi.fn();
  fireEvent.scroll(chips);
  expect(previous.hidden).toBe(true);
  expect(next.hidden).toBe(false);
  fireEvent.click(next);
  expect(chips.scrollBy).toHaveBeenCalledWith({ left: 70, behavior: 'smooth' });
  fireEvent.wheel(chips, { deltaY: 200, deltaX: 0 });
  fireEvent.scroll(chips);
  expect(chips.scrollLeft).toBe(200);
  expect(previous.hidden).toBe(false);
  expect(next.hidden).toBe(true);
  expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/clubs?media=links', { cache: 'no-cache' });
});
