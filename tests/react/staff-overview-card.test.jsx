import { cleanup, render, waitFor } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { StaffOverviewCard } from '../../client/components/staff/staff-overview-card.jsx';
import { Body } from '../../client/views/dashboards/english-dashboard.jsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderOverview(response) {
  const fetch = vi.fn().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetch);
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  render(<StaffOverviewCard />);
  return { fetch, host: container.querySelector('.committee-overview-stats') };
}

test.each([
  [[{ awaitingYou: true }, { awaitingYou: false }], 1, 'Waiting for your decision'],
  [[], 0, 'Nothing waiting for you']
])('retains the reports overview link and count for %j', async (reports, count, hint) => {
  const { fetch, host } = renderOverview({ ok: true, json: async () => ({ reports }) });
  await waitFor(() => expect(host.lastElementChild.getAttribute('data-post-event-card')).toBe(''));
  const card = host.lastElementChild;
  expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/post-event-reports/overview', { cache: 'no-store', siteStartupNonBlocking: true });
  expect(card.getAttribute('href')).toBe('/pages/post-event-reports.html');
  expect(card.className).toBe(count ? 'overview-stat-card has-items' : 'overview-stat-card');
  expect([...card.children].map(node => [node.tagName, node.textContent])).toEqual([
    ['SPAN', 'Post-event reports'], ['STRONG', String(count)], ['SMALL', hint]
  ]);
});

test('leaves the overview available when the reports request fails', async () => {
  const { fetch, host } = renderOverview({ ok: false });
  await waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  expect(host.querySelector('[data-post-event-card]')).toBeNull();
  expect(host.querySelector('.overview-stat-card')).not.toBeNull();
});
