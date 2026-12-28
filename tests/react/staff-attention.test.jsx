import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { AttentionList, StaffAttention } from '../../client/components/staff/staff-attention.jsx';
import { Body } from '../../client/views/dashboards/english-dashboard.jsx';

afterEach(cleanup);

test('the staff attention list tracks the overview and opens the same card', async () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  render(<StaffAttention />);
  const stats = container.querySelector('.committee-overview-stats');
  const section = stats.nextElementSibling;
  const list = section.querySelector('ul');
  expect(section.className).toBe('president-todo staff-todo');
  expect(section.getAttribute('aria-labelledby')).toBe('staffTodoTitle');
  expect(section.querySelector('h3').textContent).toBe('Needs your attention');
  expect(list.getAttribute('aria-live')).toBe('polite');
  expect(list.children.length).toBe(0);

  const count = stats.querySelector('[data-overview-count="requests"]');
  const click = vi.fn();
  count.closest('button').addEventListener('click', click);
  await act(async () => {
    count.textContent = '2';
  });
  await waitFor(() => expect(list.querySelector('.is-warning strong')?.textContent).toBe('Requests to review'));
  expect(list.querySelector('.is-warning span').textContent).toBe('2 waiting \u00b7 Open English review queue');
  fireEvent.click(list.querySelector('.president-todo-action'));
  expect(click).toHaveBeenCalledOnce();

  await act(async () => {
    count.textContent = '0';
    stats.querySelector('[data-overview-count="restarts"]').textContent = '37'; // approved already: nothing waits
  });
  await waitFor(() => expect(list.querySelector('.is-done strong')?.textContent).toBe('All caught up'));
  expect(list.querySelector('.president-todo-action')).toBeNull();
  await act(async () => {
    stats.replaceChildren();
  });
  await waitFor(() => expect(section.hidden).toBe(true));
});

test('a request another office wants back, and a refusal, are listed; opening the refusal marks it read', async () => {
  const items = [
    { label: 'Public Relations asks to take this request back', title: 'Club: Night', link: '/#asked' },
    { id: 'n1', label: 'English Department declined your request', title: 'Club: Fair', link: '/#declined' }
  ];
  const fetch = vi.fn(async () => ({ ok: true, json: async () => items }));
  vi.stubGlobal('fetch', fetch);
  const { container } = render(<AttentionList waiting={[]} loaded />);
  await waitFor(() => expect(container.querySelectorAll('.is-warning').length).toBe(2));
  expect(container.querySelector('.is-warning').textContent).toBe('Public Relations asks to take this request backClub: NightOpen');
  fireEvent.click(container.querySelectorAll('.president-todo-action')[1]);
  await waitFor(() => expect(location.hash).toBe('#declined'));
  expect(fetch).toHaveBeenCalledWith('/api/workflow/notifications/n1/read', { method: 'POST' });
  vi.unstubAllGlobals();
});

test('a long list opens from its number card on a phone and from See more on a wide screen', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: false }))
  );
  const waiting = ['A', 'B', 'C', 'D', 'E'].map(label => ({ label, value: '1', note: '', open() {} }));
  const { container, rerender } = render(<AttentionList waiting={waiting} loaded />);
  const list = container.querySelector('ul'),
    card = container.querySelector('.overview-stat-card'),
    more = container.querySelector('.staff-todo-more');
  expect(card.querySelector('strong').textContent).toBe('5');
  expect(more.textContent).toBe('See more (2)');
  expect(list.classList.contains('is-shown')).toBe(false);
  fireEvent.click(more);
  expect(list.classList.contains('is-shown')).toBe(true);
  fireEvent.click(card);
  expect(list.classList.contains('is-shown')).toBe(false);
  rerender(<AttentionList waiting={waiting.slice(0, 3)} loaded />);
  expect(container.querySelector('.staff-todo-more')).toBeNull();
  vi.unstubAllGlobals();
});
