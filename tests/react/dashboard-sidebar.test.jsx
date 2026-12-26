import { cleanup, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { DashboardSidebar } from '../../client/components/shared/dashboard-sidebar.jsx';
import { Body } from '../../client/views/dashboards/english-dashboard.jsx';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  delete window.dashboardPanels;
  delete window.dashboardUnread;
  delete window.dashboardSync;
});

test('the dashboard sidebar preserves navigation, inline panels and actionable unread badges', () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  const get = selector => container.querySelector(selector);
  const overview = get('#committeeOverviewPanel');
  const pending = get('#pendingRequestsSection');
  const status = get('#statusOverviewDialog');
  render(<DashboardSidebar />);
  expect(overview.hidden).toBe(false);
  expect(pending.hidden).toBe(true);
  expect(status.classList.contains('committee-inline-panel')).toBe(true);
  expect(status.parentElement).toBe(get('#committee-overview'));

  const requests = get('a[data-dashboard-panel="pendingRequestsSection"]');
  const badge = requests.querySelector('[data-unread-badge]');
  window.dashboardUnread.update('requests', ['a', 'b', 'a']);
  expect(badge.textContent).toBe('2');
  expect(badge.dataset.badgeState).toBe('new');
  expect(get('[data-attention="requests"]').dataset.badgeState).toBe('new');
  const change = vi.fn();
  window.addEventListener('dashboard:panel-change', change, { once: true });
  vi.stubGlobal('scrollY', 850);
  window.scrollTo.mockClear();
  fireEvent.click(requests);
  expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 0, left: 0, behavior: 'instant' });
  expect(pending.hidden).toBe(false);
  expect(overview.hidden).toBe(true);
  expect(requests.getAttribute('aria-current')).toBe('page');
  expect(change.mock.calls[0][0].detail).toEqual({ panelId: 'pendingRequestsSection' });
  expect(badge.textContent).toBe('2');
  expect(badge.dataset.badgeState).toBe('pending');
  expect(get('[data-attention="requests"]').dataset.badgeState).toBe('pending'); // red, then yellow
  expect(localStorage.getItem('miu-dashboard-unread:english')).toContain('"requests":["a","b"]');
  expect(localStorage.getItem('miu-dashboard-panel:english')).toBe('pendingRequestsSection');

  window.dashboardPanels.show('statusOverviewDialog');
  expect(status.hasAttribute('open')).toBe(true);
  window.dashboardPanels.showOverview();
  expect(status.hasAttribute('open')).toBe(false);
  expect(overview.hidden).toBe(false);
  window.dashboardUnread.update('requests', []);
  expect(badge.hidden).toBe(true);
});

test('a number card gives up focus before its panel is hidden', () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  render(<DashboardSidebar />);
  const overview = container.querySelector('#committeeOverviewPanel');
  const card = overview.querySelector('button.overview-stat-card[data-dashboard-panel]');
  const focusWhenHidden = [];
  const setAttribute = overview.setAttribute.bind(overview);
  overview.setAttribute = (name, value) => {
    if (name === 'aria-hidden') focusWhenHidden.push(overview.contains(document.activeElement));
    setAttribute(name, value);
  };
  card.focus();
  expect(document.activeElement).toBe(card);
  fireEvent.click(card);
  expect(overview.hidden).toBe(true);
  expect(focusWhenHidden).toEqual([false]);
});

test('initial sync feedback shows loading and errors and keeps the last successful count', () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.stubGlobal('formatSiteTime', () => '10:00');
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  render(<DashboardSidebar />);
  const count = container.querySelector('[data-overview-count="requests"]');
  window.dashboardSync.report('requests', 'loading');
  expect(count.textContent).toBe('\u2026');
  window.dashboardSync.report('requests', 'error', 'Offline');
  expect(count.textContent).toBe('!');
  window.dashboardUnread.update('requests', ['one']);
  window.dashboardSync.report('requests', 'success');
  window.dashboardSync.report('requests', 'error');
  expect(count.textContent).toBe('1');
});
