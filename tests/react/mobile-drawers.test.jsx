import { cleanup, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { MobileDrawers } from '../../client/components/shared/mobile-drawers.jsx';
import { Body } from '../../client/views/dashboards/english-dashboard.jsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('mobile dashboard drawers preserve the heading, opening event and focus restoration', () => {
  const mobile = Object.assign(new EventTarget(), { matches: true });
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => mobile)
  );
  const { container } = render(
    <>
      <button type="button" aria-expanded="false">
        Menu
      </button>
      <div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />
    </>
  );
  render(<MobileDrawers />);
  const trigger = container.querySelector('button');
  const sidebar = container.querySelector('.committee-sidebar');
  const overlay = document.querySelector('body > .dashboard-drawer-overlay');
  const close = sidebar.firstElementChild.querySelector('button');
  expect(sidebar.inert).toBe(true);
  expect(sidebar.id).toBe('dashboardDrawer1');
  expect(sidebar.firstElementChild.className).toBe('dashboard-drawer-heading');
  expect(close.getAttribute('aria-label')).toBe('Close dashboard menu');
  expect(close.textContent).toBe('\u00d7');
  expect(overlay.hidden).toBe(true);

  const toggle = () => sidebar.dispatchEvent(new CustomEvent('miu:toggle-drawer', { detail: trigger }));
  toggle();
  expect(trigger.getAttribute('aria-expanded')).toBe('true');
  expect(sidebar.classList.contains('drawer-open')).toBe(true);
  expect(document.activeElement).toBe(close);
  expect(overlay.hidden).toBe(false);

  fireEvent.keyDown(document, { key: 'Escape' });
  expect(document.activeElement).toBe(trigger);
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  expect(overlay.hidden).toBe(true);
  toggle();
  fireEvent.click(overlay);
  expect(sidebar.classList.contains('drawer-open')).toBe(false);

  toggle();
  window.dispatchEvent(new CustomEvent('miu:menu-open', { detail: 'bottom-bar' }));
  expect(sidebar.classList.contains('drawer-open')).toBe(false);
  const rail = document.createElement('div');
  rail.className = 'modal-close-rail';
  sidebar.prepend(rail);
  rail.append(close);
  toggle();
  fireEvent.click(close);
  expect(trigger.getAttribute('aria-expanded')).toBe('false');

  mobile.matches = false;
  mobile.dispatchEvent(new Event('change'));
  expect(sidebar.inert).toBe(false);
});
