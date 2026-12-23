import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { StaffSidebar } from '../../client/components/staff/staff-sidebar.jsx';
import { Body } from '../../client/views/dashboards/english-dashboard.jsx';
import { Body as EventsBody } from '../../client/views/dashboards/miu-events-dashboard.jsx';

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
  expect(sidebar.querySelector('h3')).toBeNull();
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
  await waitFor(() => expect(reports.querySelector('.sidebar-label')?.textContent).toBe('Event reports'));
});

test('approval dashboards merge related tools into one entry with tabs and a summed badge', async () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  const sidebar = container.querySelector('.committee-sidebar');
  const pending = sidebar.querySelector('[data-dashboard-panel="pendingRequestsSection"]');
  const all = sidebar.querySelector('#openStatusOverviewBtn');
  render(<StaffSidebar />);
  const section = [...sidebar.querySelectorAll('.staff-section-link')].find(item => !item.hidden);
  expect(section.querySelector('.sidebar-label').textContent).toBe('Requests');
  expect(pending.classList.contains('is-in-section') && all.classList.contains('is-in-section')).toBe(true);
  expect(container.querySelector('.staff-tabs')).toBeNull();

  // "All requests" repeats what Pending requests counts, so only the pending number is shown.
  const setBadge = (item, count) => { const badge = item.querySelector('[data-unread-badge]'); badge.hidden = false; badge.textContent = count; };
  await act(async () => { setBadge(pending, '2'); setBadge(all, '9'); });
  await waitFor(() => expect(section.querySelector('[data-unread-badge]').textContent).toBe('2'));

  // The section opens its first tool through that tool's own click, and never reaches the sidebar itself.
  const click = vi.fn(event => { event.preventDefault(); pending.classList.add('is-active'); });
  const onSidebar = vi.fn();
  pending.addEventListener('click', click);
  sidebar.addEventListener('click', event => { if (event.target.closest('.staff-section-link')) onSidebar(); });
  await act(async () => { fireEvent.click(section); });
  expect(click).toHaveBeenCalledOnce();
  expect(onSidebar).not.toHaveBeenCalled();
  await waitFor(() => expect(container.querySelector('.staff-tabs [aria-current]')?.textContent).toBe('Pending requests2'));
  expect(section.getAttribute('aria-current')).toBe('page');

  const allClick = vi.fn(event => event.preventDefault());
  all.addEventListener('click', allClick);
  fireEvent.click([...container.querySelectorAll('.staff-tabs button')].find(tab => tab.textContent.startsWith('All requests')));
  expect(allClick).toHaveBeenCalledOnce();
});

test('the MIU Events sidebar uses the same merged sections as the approval dashboards', () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<EventsBody />) }} />);
  render(<StaffSidebar />);
  const events = [...container.querySelectorAll('.staff-section-link')].find(item => item.textContent.startsWith('Events'));
  expect(events.hidden).toBe(false);
  expect([...container.querySelectorAll('.is-in-section')].map(item => item.textContent.trim())).toEqual(['MIU events & posts', 'Registrations']);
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
