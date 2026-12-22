import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { AdminCardLayout } from '../../client/components/admin-card-layout.jsx';
import tools from '../../client/lib/admin-dashboard-tools.mjs';
import { closeAdmin, openAdmin } from './admin-page.jsx';

const storageKey = 'miu:admin-card-order:v1:fixture';
const defaults = tools.groups.map(group => group.id);
afterEach(closeAdmin);
const setup = async () => {
  const { container } = await openAdmin('', {});
  const $ = id => container.querySelector('#' + id);
  return { grid: $('widgetGrid'), toggle: $('arrangeCards'), reset: $('resetCardOrder'), status: $('cardOrderStatus'), order: () => [...$('widgetGrid').children].map(card => card.dataset.tool) };
};

test('arranging restores the saved order, moves cards with the arrow keys and resets the default priorities', async () => {
  const { grid, toggle, reset, status, order } = await setup();
  const saved = [defaults[2], ...defaults.filter(id => id !== defaults[2])];
  localStorage.setItem(storageKey, JSON.stringify(saved));
  const child = await act(async () => render(<AdminCardLayout />));
  expect(toggle.disabled).toBe(false);
  expect(order()).toEqual(saved);
  fireEvent.click(toggle);
  expect(grid.classList.contains('is-arranging')).toBe(true);
  expect(toggle.getAttribute('aria-pressed')).toBe('true');
  expect(toggle.textContent).toBe('Done arranging');
  expect(reset.hidden).toBe(false);
  expect(grid.firstElementChild.tabIndex).toBe(0);
  fireEvent.keyDown(grid.firstElementChild, { key: 'ArrowRight' });
  expect(order()).toEqual(defaults.slice(0, 1).concat(defaults[2], defaults.slice(1, 2), defaults.slice(3)));
  expect(document.activeElement.dataset.tool).toBe(defaults[2]);
  expect(JSON.parse(localStorage.getItem(storageKey)).slice(0, defaults.length)).toEqual(order());
  expect(status.textContent).toBe('Your card order is saved on this browser.');
  fireEvent.click(reset);
  expect(order()).toEqual(defaults);
  expect(status.textContent).toBe('Default priorities restored.');
  child.unmount();
});

test('the arrange controls stay disabled when the dashboard is offline', async () => {
  const { toggle, status } = await setup();
  vi.stubGlobal('adminDashboardData', { ready: Promise.reject(new Error('Offline')) });
  await act(async () => { render(<AdminCardLayout />); });
  expect(toggle.disabled).toBe(true);
  expect(status.hidden).toBe(false);
  expect(status.textContent).toBe('Reconnect and refresh to arrange your cards.');
});
