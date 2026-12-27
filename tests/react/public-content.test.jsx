// Paged public lists (client/components/content/public-content.jsx): what tests/public-content-pagination
// checked for the old content-pagination.js, now for the React hook and page buttons.
import { afterEach, beforeEach, expect, test } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { Pagination, pageNumbers, usePagedContent } from '../../client/components/content/public-content.jsx';
import P from '../../services/content/public-content-pagination.js';

function data(total, requested = 1, size = 10) {
  const pagination = P.metadata(total, requested, size);
  return {
    pagination,
    items: Array.from({ length: Math.max(0, Math.min(size, total - (pagination.page - 1) * size)) }, (_, i) => ({
      id: (pagination.page - 1) * size + i + 1
    }))
  };
}
const settle = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
  });

let calls, renders, fetcher;
beforeEach(() => {
  calls = [];
  renders = [];
  history.replaceState(null, '', '/pages/feed.html');
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  Element.prototype.scrollIntoView = function () {
    this.dataset.scrolled = 'true';
  };
  window.fetch = async (url, init) => {
    calls.push(String(url));
    const result = await fetcher(new URL(url, location.href), init);
    return { ok: true, json: async () => result };
  };
});
afterEach(cleanup);

function Harness({ section = 'feed', expose }) {
  const pager = usePagedContent(section);
  expose(pager);
  if (pager.rows) renders.push({ section, items: pager.rows, meta: pager.meta });
  return (
    <>
      <div data-list={section} ref={pager.listRef} />
      <Pagination pager={pager} label={`${section} pages`} />
    </>
  );
}
async function mount(section = 'feed') {
  const ref = {};
  await act(async () => {
    render(
      <Harness
        section={section}
        expose={pager => {
          ref.pager = pager;
        }}
      />
    );
  });
  await settle();
  return ref;
}
const nav = (label = 'feed pages') => document.querySelector(`nav[aria-label="${label}"]`);
const lastRender = () => renders.at(-1);

test('number controls scale with actual totals and collapse around distant pages', () => {
  expect(pageNumbers(1, 3)).toEqual([1, 2, 3]);
  for (const compact of [false, true]) {
    const result = pageNumbers(500, 10000, compact);
    expect(result[0]).toBe(1);
    expect(result.at(-1)).toBe(10000);
    expect(result).toContain(500);
    expect(result).toContain('…');
    expect(result.length).toBeLessThanOrEqual(7);
  }
});

test('next, previous and direct pages load only requested records and update URL/active state', async () => {
  fetcher = url => data(25, Number(url.searchParams.get('page')));
  const ref = await mount();
  expect(nav().querySelector('button').disabled).toBe(true);
  await act(async () => {
    await ref.pager.load(2, true);
  });
  expect(lastRender().items[0].id).toBe(11);
  expect(nav().querySelector('[aria-current="page"]').textContent).toBe('2');
  expect(location.search).toContain('feedPage=2');
  expect(document.querySelector('[data-list="feed"]').dataset.scrolled).toBe('true');
  await act(async () => {
    await ref.pager.load(3);
  });
  expect(lastRender().items.length).toBe(5);
  expect([...nav().querySelectorAll('button')].at(-1).disabled).toBe(true);
  await act(async () => {
    await ref.pager.load(1);
  });
  expect(lastRender().items[0].id).toBe(1);
});

test('growth, deletion and filter resets refresh page metadata; empty and single pages hide navigation', async () => {
  let total = 11;
  fetcher = url => data(total, Number(url.searchParams.get('page')));
  const ref = await mount();
  await act(async () => {
    await ref.pager.load(2);
  });
  expect(nav().hidden).toBe(false);
  total = 25;
  await act(async () => {
    await ref.pager.load();
  });
  expect(lastRender().meta.totalPages).toBe(3);
  total = 7;
  await act(async () => {
    await ref.pager.load();
  });
  expect(lastRender().meta.page).toBe(1);
  expect(nav().hidden).toBe(true);
  total = 0;
  await act(async () => {
    await ref.pager.setFilter('announcements');
  });
  expect(lastRender().items.length).toBe(0);
  expect(new URL(calls.at(-1), 'https://x').searchParams.get('page')).toBe('1');
  expect(nav().hidden).toBe(true);
});

test('independent sections keep their own URL state', async () => {
  fetcher = url => data(100, Number(url.searchParams.get('page')));
  const feed = await mount('feed');
  const sponsors = await mount('sponsors');
  await act(async () => {
    await feed.pager.load(3);
    await sponsors.pager.load(2);
    await feed.pager.load();
  });
  expect(calls.at(-1)).toMatch(/feed\?page=3/);
  expect(location.search).toContain('feedPage=3');
  expect(location.search).toContain('sponsorsPage=2');
});

test('inflight duplicates share one call; late responses cannot replace newer filters', async () => {
  const resolves = [];
  fetcher = () => new Promise(resolve => resolves.push(resolve));
  const ref = {};
  await act(async () => {
    render(
      <Harness
        expose={pager => {
          ref.pager = pager;
        }}
      />
    );
  });
  const duplicate = ref.pager.load();
  expect(calls.length).toBe(1);
  let two;
  await act(async () => {
    two = ref.pager.setFilter('events');
  });
  await act(async () => {
    resolves[1](data(3));
    await two;
    resolves[0](data(100));
    await duplicate;
  });
  await settle();
  expect(new Set(renders.map(r => r.meta.totalItems))).toEqual(new Set([3]));
});
