import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { initializeBottomBar } from '../../client/components/shared/bottom-bar.jsx';
import { Body as Home } from '../../client/views/index.jsx';
import { Body as EnglishDashboard } from '../../client/views/dashboards/english-dashboard.jsx';

let stop;
beforeEach(() => {
  const media = Object.assign(new EventTarget(), { matches: true });
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => media)
  );
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});
afterEach(() => {
  if (stop) act(stop);
  stop = undefined;
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/');
});

function mount(body, path) {
  history.replaceState(null, '', path);
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(body) }} />);
  act(() => {
    stop = initializeBottomBar();
  });
  const bar = document.querySelector('.bottom-bar');
  return { container, bar };
}

test('the home bar keeps the same actions and leaves destinations already in it out of Menu', async () => {
  const { bar } = mount(<Home />, '/');
  expect(bar.getAttribute('aria-label')).toBe('Quick navigation');
  expect([...bar.querySelectorAll('.bottom-bar-label')].map(item => item.textContent)).toEqual([
    'Home',
    'MIU Hub',
    'Events',
    'Feed',
    'Menu'
  ]);
  expect(bar.querySelector('a[aria-current="page"]').getAttribute('href')).toBe('/');
  const trigger = bar.querySelector('[data-site-menu]');
  fireEvent.click(trigger);
  const menu = document.getElementById('bottomBarMenu');
  expect(menu.hidden).toBe(false);
  expect(trigger.getAttribute('aria-expanded')).toBe('true');
  expect(menu.querySelector('a[href="/"]')).toBeNull();
  expect(menu.querySelector('a[href="/#calendar"]').textContent).toBe('Calendar');
  await waitFor(() => expect(document.activeElement).toBe(menu.querySelector('.bottom-bar-menu-close')));
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(document.activeElement).toBe(trigger);
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  await waitFor(() => expect(menu.hidden).toBe(true));
});

test('the button of the open page is lit at once after a page change or a swipe back', async () => {
  const { bar } = mount(<main />, '/pages/miu-hub.html');
  const lit = () => bar.querySelector('a[aria-current="page"]').textContent;
  expect(lit()).toBe('MIU Hub');
  history.replaceState(null, '', '/pages/events.html');
  act(() => {
    window.dispatchEvent(new Event('miu:swipe-arrived'));
  });
  expect(lit()).toBe('Events');
  history.replaceState(null, '', '/pages/feed.html');
  await act(async () => {
    window.dispatchEvent(new CustomEvent('miu:route-change'));
  });
  expect(lit()).toBe('Feed');
});

test('a bar that slid away comes back when the page turns into a dashboard', async () => {
  const { container, bar } = mount(<main />, '/');
  bar.classList.add('is-away');
  document.body.classList.add('bottom-bar-away');
  act(() => {
    container.insertAdjacentHTML('beforeend', renderToStaticMarkup(<EnglishDashboard />));
    container.querySelector('main').className = 'opened';
  });
  await waitFor(() => expect(bar.dataset.kind).toBe('dashboard'));
  expect(bar.classList.contains('is-away')).toBe(false);
  expect(document.body.classList.contains('bottom-bar-away')).toBe(false);
});

test('dashboard navigation mirrors sidebar clicks, badge changes and active state', async () => {
  const { container, bar } = mount(<EnglishDashboard />, '/dashboards/english-dashboard.html');
  expect(bar.dataset.kind).toBe('dashboard');
  const pending = container.querySelector('a[data-dashboard-panel="pendingRequestsSection"]');
  const count = pending.querySelector('[data-unread-badge]');
  const button = [...bar.querySelectorAll('button')].find(button => button.textContent === 'Pending');
  const click = vi.fn(event => event.preventDefault());
  pending.addEventListener('click', click);
  const badge = button.querySelector('.bottom-bar-badge');
  expect(badge.hidden).toBe(true);
  await act(async () => {
    count.hidden = false;
    count.textContent = '3';
    pending.classList.add('is-active');
  });
  expect(button.classList.contains('is-active')).toBe(true);
  expect(badge.hidden).toBe(false);
  expect(badge.textContent).toBe('3');
  fireEvent.click(button);
  expect(click).toHaveBeenCalledOnce();
  const trigger = [...bar.querySelectorAll('button')].find(button => button.textContent === 'Menu');
  fireEvent.click(trigger);
  expect(document.querySelector('#bottomBarMenu .bottom-bar-menu-badge').textContent).toBe('3');
});

test('the bar returns to the bottom when the iPhone keyboard leaves the page shifted, and stays put while typing', () => {
  vi.useFakeTimers();
  try {
    const view = Object.assign(new EventTarget(), { scale: 1, offsetTop: 317, height: window.innerHeight });
    vi.stubGlobal('visualViewport', view);
    const { bar } = mount(<Home />, '/');
    const input = document.body.appendChild(document.createElement('input'));
    input.focus();
    view.dispatchEvent(new Event('resize'));
    vi.advanceTimersByTime(1000);
    expect(window.scrollTo).not.toHaveBeenCalled();
    input.blur();
    vi.advanceTimersByTime(100);
    expect(window.scrollTo).toHaveBeenCalled();
    expect(bar.style.getPropertyValue('--bar-shift')).toBe('317px');
    view.offsetTop = 0;
    view.dispatchEvent(new Event('scroll'));
    vi.advanceTimersByTime(100);
    expect(bar.style.getPropertyValue('--bar-shift')).toBe('0px');
    input.remove();
  } finally {
    vi.useRealTimers();
  }
});

test('a page that is left closes its menu at once, so Back never finds it open', () => {
  const { bar } = mount(<Home />, '/');
  const trigger = bar.querySelector('[data-site-menu]'),
    menu = document.getElementById('bottomBarMenu');
  fireEvent.click(trigger);
  expect(menu.hidden).toBe(false);
  window.dispatchEvent(new CustomEvent('miu:menu-open', { detail: 'leaving' }));
  expect(menu.hidden).toBe(true);
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  // A link in the menu leaves the page too.
  fireEvent.click(trigger);
  const link = menu.querySelector('a[href="/clubs"]');
  link.addEventListener('click', event => event.preventDefault());
  fireEvent.click(link);
  expect(menu.hidden).toBe(true);
});

test('a page of a dashboard keeps its bar, and drops it for another account', async () => {
  const labels = () => [...document.querySelectorAll('.bottom-bar .bottom-bar-label')].map(item => item.textContent);
  window.__miuAccountSession = { email: 'office@miuegypt.edu.eg' };
  mount(<EnglishDashboard />, '/dashboards/english-dashboard.html');
  const dashboard = labels();
  window.dispatchEvent(new Event('pagehide'));
  act(stop);
  cleanup();
  let session = { email: 'office@miuegypt.edu.eg' };
  window.__miuAccountSessionRequest = async () => session;
  mount(<p>Reports</p>, '/pages/post-event-reports.html');
  await act(async () => {});
  expect(labels()).toEqual(dashboard);
  act(stop);
  cleanup();
  session = { email: 'student@miuegypt.edu.eg' };
  mount(<p>Reports</p>, '/pages/post-event-reports.html');
  await waitFor(() => expect(labels()).toContain('MIU Hub'));
  expect(localStorage.getItem('miu:dashboard-sidebar')).toBeNull();
  delete window.__miuAccountSession;
  delete window.__miuAccountSessionRequest;
});
