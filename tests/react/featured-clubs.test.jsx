import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { act, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import { FeaturedClubs } from '../../client/components/home/featured-clubs.jsx';
import '../../client/entries/home-page.jsx';

function media(matches) {
  return Object.assign(new EventTarget(), {
    matches,
    set(value) {
      this.matches = value;
      this.dispatchEvent(new Event('change'));
    }
  });
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('Featured Clubs keeps desktop arrows, mobile rotation, swipe, focus and empty behavior', async () => {
  const wide = media(true);
  const reduced = media(false);
  vi.stubGlobal('matchMedia', query => (query === '(min-width: 741px)' ? wide : reduced));
  vi.stubGlobal('getOrderedClubs', clubs => [...clubs].sort((a, b) => a.rank - b.rank));
  vi.stubGlobal('getClubCardImageUrl', url => url);
  vi.stubGlobal('getClubStatusLabel', () => 'Applications closed');
  vi.useFakeTimers();

  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  render(<FeaturedClubs />);
  const section = container.querySelector('#featuredClubs');
  const track = section.querySelector('#featuredClubsTrack');
  const dotList = section.querySelector('#featuredClubsDots');
  const previous = section.querySelector('#featuredPrev');
  const next = section.querySelector('#featuredNext');
  const names = () => [...track.querySelectorAll('.miu-featured-details')].map(link => link.textContent);
  const open = [
    { id: 4, name: 'Four', status: 'open', rank: 4 },
    { id: 2, name: 'Two', status: 'open', rank: 2 },
    { id: 3, name: 'Three', status: 'open', rank: 3 },
    { id: 1, name: 'One', status: 'open', rank: 1, image: '/broken.png', members: 1 }
  ];
  const closed = { id: 5, name: 'Closed', status: 'closed', rank: 0, applicants: 0 };
  expect(section.hidden).toBe(true);
  const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => open });
  const source = readFileSync('client/lib/home-data.js', 'utf8').replaceAll('\r', '');
  const loader = source.slice(
    source.indexOf('async function loadClubs('),
    source.indexOf('async function loadUniversityContentInBackground(')
  );
  const state = { clubs: [] };
  const { loadClubs } = runInNewContext(loader + '\n;({ loadClubs })', {
    fetch,
    state,
    clubsLoaded: false,
    clubsLoadedAt: 0,
    clubsLoadPromise: null,
    universityContentPrefetchScheduled: true,
    publicDataCacheKeys: { clubs: 'clubs' },
    readPublicDataCache: () => null,
    writePublicDataCache() {},
    renderClubGrid() {
      window.updateFeaturedClubs(state.clubs);
    },
    renderEventsSlideshow() {},
    renderTodayEvents() {}
  });
  await act(() => loadClubs());
  expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/clubs?media=links', { cache: 'no-cache' });
  expect(section.hidden).toBe(false);
  expect(names()).toEqual(['One', 'Two', 'Three']);
  expect(track.querySelector('.miu-featured-count').textContent).toBe('1 Member');
  expect(track.querySelector('.miu-featured-apply').getAttribute('href')).toBe('/?apply=1');
  fireEvent.error(track.querySelector('img'));
  expect(track.querySelector('img')).toBeNull();
  expect(next.hidden).toBe(false);
  const two = track.children[1];
  fireEvent.click(previous);
  expect(names()).toEqual(['Four', 'One', 'Two']);
  // A club that stays visible keeps its card, so its picture does not load again.
  expect(track.children[2]).toBe(two);
  fireEvent.click(next);
  expect(names()).toEqual(['One', 'Two', 'Three']);

  const thirdDot = dotList.querySelector('[data-featured="2"]');
  thirdDot.focus();
  fireEvent.click(thirdDot);
  expect(document.activeElement).toBe(dotList.querySelector('[aria-current="true"]'));
  expect(names()).toEqual(['Three', 'Four', 'One']);
  act(() => wide.set(false));
  expect(names()).toEqual(['Three']);
  dotList.querySelector('[aria-current="true"]').focus();
  await act(() => vi.advanceTimersByTimeAsync(2000));
  expect(names()).toEqual(['Three']);
  document.activeElement.blur();
  await act(() => vi.advanceTimersByTimeAsync(2000));
  expect(names()).toEqual(['Four']);
  act(() => reduced.set(true));
  await act(() => vi.advanceTimersByTimeAsync(2000));
  expect(names()).toEqual(['Four']);
  const pointer = (type, clientX) => Object.assign(new Event(type, { bubbles: true }), { clientX });
  fireEvent(track, pointer('pointerdown', 95));
  fireEvent(track, pointer('pointerup', 20));
  expect(names()).toEqual(['One']);
  expect(track.dataset.swipeReady).toBe('true');

  // Every club is shown, also when all of them are closed.
  act(() => window.updateFeaturedClubs([closed, ...open].map(club => ({ ...club, status: 'closed' }))));
  expect(dotList.children).toHaveLength(5);
  act(() => window.updateFeaturedClubs([closed]));
  expect(names()).toEqual(['Closed']);
  expect(track.querySelector('.miu-featured-status').textContent).toBe('Applications closed');
  expect(track.querySelector('.miu-featured-count').textContent).toBe('0 Applicants');
  expect(track.querySelector('.miu-featured-apply')).toBeNull();
  expect(dotList.hidden).toBe(true);
  expect(next.hidden).toBe(true);
  act(() => window.updateFeaturedClubs([]));
  expect(section.hidden).toBe(true);
  expect(names()).toEqual([]);
});
