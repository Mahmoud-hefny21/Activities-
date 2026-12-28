import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { StaffAttention } from '../../client/components/staff/staff-attention.jsx';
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
