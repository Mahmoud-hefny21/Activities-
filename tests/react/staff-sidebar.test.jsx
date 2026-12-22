import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { StaffSidebar } from '../../client/components/staff/staff-sidebar.jsx';
import { Body } from '../../client/views/dashboards/english-dashboard.jsx';

afterEach(cleanup);

test('staff sidebar groups existing controls and preserves their clicks and badges', async () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  const sidebar = container.querySelector('.committee-sidebar');
  const requests = sidebar.querySelector('[data-dashboard-panel="pendingRequestsSection"]');
  const badge = requests.querySelector('[data-unread-badge]');
  const click = vi.fn(event => event.preventDefault());
  requests.addEventListener('click', click);
  render(<StaffSidebar />);
  expect(sidebar.classList.contains('is-arranged')).toBe(true);
  expect(sidebar.querySelector('.staff-sidebar-group').textContent).toBe('Reviews');
  expect(requests.querySelector('.sidebar-label').textContent).toBe('Pending requests');
  expect(requests.querySelector('.sidebar-icon').getAttribute('aria-hidden')).toBe('true');
  expect(requests.querySelector('[data-unread-badge]')).toBe(badge);
  fireEvent.click(requests);
  expect(click).toHaveBeenCalledOnce();

  const reports = document.createElement('a');
  reports.href = '/pages/report-downloads.html?type=reports';
  reports.className = 'committee-sidebar-link';
  reports.textContent = 'Event reports';
  await act(async () => { sidebar.append(reports); });
  await waitFor(() => expect(reports.previousElementSibling?.textContent).toBe('Reports'));
  expect(reports.querySelector('.sidebar-label').textContent).toBe('Event reports');
});

test('marks overview cards waiting or empty when their counts update', async () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  render(<StaffSidebar />);
  const value = container.querySelector('[data-overview-count="requests"]');
  const card = value.closest('.overview-stat-card');
  expect(card.classList.contains('is-zero')).toBe(false);
  await act(async () => { value.textContent = '2'; });
  await waitFor(() => expect(card.classList.contains('is-waiting')).toBe(true));
  await act(async () => { value.textContent = '0'; });
  await waitFor(() => expect(card.classList.contains('is-zero')).toBe(true));
  expect(card.classList.contains('is-waiting')).toBe(false);
});
