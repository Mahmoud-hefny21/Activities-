import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { ReportDashboardPanels } from '../../client/components/staff/report-dashboard-panels.jsx';
import { Body } from '../../client/views/dashboards/pr-dashboard.jsx';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.querySelector('[data-preloaded-report-downloads]')?.remove();
  window.history.replaceState(null, '', '/');
});

function openAttendance() {
  window.history.replaceState(null, '', '/dashboards/pr-dashboard.html');
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.stubGlobal('siteStartup', { afterStartup: vi.fn() });
  const show = vi.fn();
  vi.stubGlobal('dashboardPanels', { show });
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  render(<ReportDashboardPanels />);
  const link = container.querySelector('a[data-report-mode="attendance"]');
  const panel = container.querySelector('#reportInlinePanel');
  expect(panel.hidden).toBe(true);
  vi.stubGlobal('scrollY', 850);
  window.scrollTo.mockClear();
  fireEvent.click(link);
  expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 0, left: 0, behavior: 'instant' });
  expect(panel.hidden).toBe(false);
  expect(panel.getAttribute('aria-label')).toBe('Event reports and attendance sheets');
  expect(panel.querySelector('button').textContent).toBe('\u2190 Back to dashboard');
  expect(link.getAttribute('aria-current')).toBe('page');
  expect(show).toHaveBeenCalledWith('reportInlinePanel');
  return { panel, link };
}

test('mounts the regular attendance sheet controls and restores sidebar state on Back', async () => {
  const mount = vi.fn((root, kind, audience) => {
    root.textContent = kind + ': ' + audience;
    return Promise.resolve();
  });
  vi.stubGlobal('mountReportDownloads', mount);
  const { panel, link } = openAttendance();
  await waitFor(() => expect(panel.querySelector('.report-preloaded-controls')?.textContent).toBe('attendance: members'));
  expect(mount).toHaveBeenCalledOnce();
  expect(panel.querySelector('.report-preloaded-controls').hidden).toBe(false);

  const back = vi.spyOn(window.history, 'back').mockImplementation(() => {
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  fireEvent.click(panel.querySelector('button'));
  expect(back).toHaveBeenCalledOnce();
  expect(panel.hidden).toBe(true);
  expect(link.hasAttribute('aria-current')).toBe(false);
});

test('retains the Back button and can retry when the React attendance bundle cannot load', async () => {
  const { panel, link } = openAttendance();
  expect(panel.textContent).toContain('Loading\u2026');
  const script = document.querySelector('[data-preloaded-report-downloads]');
  expect(new URL(script.src).searchParams.get('inline')).toBe('1');
  expect(script.type).toBe('module');
  expect(script.getAttribute('src')).toContain('/assets/react/pages/report-downloads.js');
  await act(async () => {
    script.dispatchEvent(new Event('load'));
  });
  expect(panel.textContent).toContain('The dashboard section could not be prepared.');
  expect(panel.querySelector('button').className).toBe('secondary-btn report-panel-back');
  expect(script.isConnected).toBe(false);

  fireEvent.click(link);
  const retry = document.querySelector('[data-preloaded-report-downloads]');
  expect(retry).not.toBe(script);
  expect(new URL(retry.src).searchParams.get('retry')).toBe('1');
  vi.stubGlobal('mountReportDownloads', root => {
    root.textContent = 'Retried attendance';
  });
  await act(async () => {
    retry.dispatchEvent(new Event('load'));
  });
  expect(panel.textContent).toContain('Retried attendance');
});

test('a report closed from the sidebar leaves no extra step: the browser goes on past its entry', async () => {
  vi.stubGlobal('mountReportDownloads', () => Promise.resolve());
  const { panel } = openAttendance();
  await waitFor(() => expect(panel.querySelector('.report-preloaded-controls')).not.toBeNull());
  expect(window.history.state?.miuDashboardInline).toBe(true);
  const entries = window.history.length;
  fireEvent.click(document.querySelector('[data-dashboard-panel]'));
  expect(panel.hidden).toBe(true);

  const back = vi.spyOn(window.history, 'back').mockImplementation(() => {});
  window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
  expect(back).toHaveBeenCalledOnce();
  window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
  expect(back).toHaveBeenCalledOnce();
  expect(window.history.length).toBe(entries);
});
