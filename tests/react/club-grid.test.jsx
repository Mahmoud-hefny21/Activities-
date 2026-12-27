import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { act, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import { ClubGrid, updateClubGrid } from '../../client/components/clubs/club-grid.jsx';

afterEach(() => vi.unstubAllGlobals());

test('the club loader renders the club grid, card actions and empty state', async () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  render(<ClubGrid />);
  const grid = container.querySelector('#clubGrid');
  const empty = container.querySelector('#emptyClubsState');
  const details = vi.fn();
  const apply = vi.fn();
  vi.stubGlobal('getOrderedClubs', clubs => [...clubs].sort((a, b) => Number(b.pinned) - Number(a.pinned)));
  vi.stubGlobal('getClubCardImageUrl', url => url);
  vi.stubGlobal('getClubStatusLabel', () => 'Applications closed');
  vi.stubGlobal('openClubDetail', details);
  vi.stubGlobal('openApplicationForm', apply);

  const clubs = [
    { id: 2, name: 'Closed', status: 'closed', applicants: 0, pinned: false, image: '/closed.png' },
    {
      id: 1,
      name: 'A & B',
      status: 'open',
      members: 1,
      pinned: true,
      imageFit: 'contain',
      image: 'https://res.cloudinary.com/test/image.png'
    }
  ];
  const fetch = vi
    .fn()
    .mockResolvedValueOnce({ ok: false, status: 404 })
    .mockResolvedValueOnce({ ok: true, status: 200, json: async () => clubs })
    .mockResolvedValueOnce({ ok: true, status: 200, json: async () => [] });
  const source = readFileSync('client/lib/home-data.js', 'utf8').replaceAll('\r', '');
  const loader = source.slice(
    source.indexOf('async function loadClubs('),
    source.indexOf('async function loadUniversityContentInBackground(')
  );
  const gridCode = source.slice(source.indexOf('function renderClubGrid()'), source.indexOf('function getAllEvents()'));
  const { loadClubs } = runInNewContext(loader + gridCode + '\n;({ loadClubs })', {
    fetch,
    state: { clubs: [], activeCategory: 'All', searchQuery: '' },
    window: { updateClubGrid, MiuSearch: { matchesSearch: () => true } },
    clubGrid: grid,
    clubsLoaded: false,
    clubsLoadedAt: 0,
    clubsLoadPromise: null,
    universityContentPrefetchScheduled: true,
    publicDataCacheKeys: { clubs: 'clubs' },
    readPublicDataCache: () => null,
    writePublicDataCache() {},
    samePublicData: (a, b) => JSON.stringify(a) === JSON.stringify(b),
    renderEventsSlideshow() {},
    renderTodayEvents() {}
  });

  await act(async () => {
    await expect(loadClubs()).rejects.toThrow('Could not load club events.');
  });
  expect(grid.childElementCount).toBe(0);
  expect(empty.classList.contains('hidden')).toBe(true);

  await act(() => loadClubs());
  const [first, second] = grid.querySelectorAll('article');
  expect(first.dataset.clubId).toBe('1');
  expect(first.classList.contains('is-pinned')).toBe(true);
  expect(first.querySelector('.club-name').textContent).toBe('A & B Pinned');
  expect(first.querySelector('.clubs-banner-count').textContent).toBe('1 Members');
  expect(second.querySelector('.clubs-banner-count').textContent).toBe('0 Applicants');
  expect(second.querySelector('[data-action="apply-club"]')).toBeNull();
  const image = first.querySelector('.club-image-contain');
  expect(image.getAttribute('crossorigin')).toBe('anonymous');
  fireEvent.error(image);
  expect(first.querySelector('.club-image')).toBeNull();

  fireEvent.click(first.querySelector('.club-name'));
  fireEvent.click(second.querySelector('[data-action="view-club"]'));
  fireEvent.click(first.querySelector('[data-action="apply-club"] span'));
  expect(details.mock.calls).toEqual([[1], [2]]);
  expect(apply.mock.calls).toEqual([[1]]);
  expect(empty.classList.contains('hidden')).toBe(true);

  // New data for the same clubs keeps every card on the page: only the text changes, pictures never reload.
  act(() => updateClubGrid(clubs.map(club => ({ ...club, members: 9 }))));
  expect(grid.children[0]).toBe(first);
  expect(grid.children[1]).toBe(second);
  expect(second.querySelector('.clubs-banner-count').textContent).toBe('9 Members');

  await act(() => loadClubs(true));
  expect(grid.childElementCount).toBe(0);
  expect(empty.classList.contains('hidden')).toBe(false);
  expect(fetch.mock.calls).toEqual(Array.from({ length: 3 }, () => ['/api/clubs?media=links', { cache: 'no-cache' }]));
});
