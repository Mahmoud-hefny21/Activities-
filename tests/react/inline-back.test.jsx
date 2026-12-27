import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

// layout.js is a classic script: take only the function under test.
const source = readFileSync('public/assets/js/layout.js', 'utf8').replaceAll('\r', '');
const start = source.indexOf('const initFloatingBack = () => {');
const initFloatingBack = new Function(source.slice(start, source.indexOf('\n};', start) + 3) + '\nreturn initFloatingBack;')();
const backs = () => document.querySelectorAll('main .page-back-inline');
const ownBack = () => {
  const link = document.createElement('a');
  link.className = 'secondary-btn';
  link.textContent = 'Back';
  return link;
};

beforeEach(() => {
  vi.useFakeTimers();
  window.history.replaceState(null, '', '/clubs');
  document.body.className = '';
  document.body.innerHTML = '<main><h1>Clubs</h1></main>';
  // jsdom has no layout: every connected element counts as visible.
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}]);
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("Back is there at once, survives a page that clears its content, and gives way to the page's own Back", async () => {
  initFloatingBack();
  const main = document.querySelector('main');
  expect(main.firstElementChild.className).toContain('page-back-inline');
  // Small screens use the bottom bar's Back: the class that hides this one is set at the same moment.
  expect(document.body.classList.contains('has-bottom-bar')).toBe(true);

  main.innerHTML = '<h1>Drawn by React</h1>';
  await Promise.resolve();
  expect(backs()).toHaveLength(1);

  main.append(ownBack());
  await Promise.resolve();
  expect(backs()).toHaveLength(0);
  vi.advanceTimersByTime(700);
  expect(backs()).toHaveLength(0);
});

test('a page with its own Back never gets a second one', () => {
  document.querySelector('main').append(ownBack());
  initFloatingBack();
  vi.advanceTimersByTime(700);
  expect(backs()).toHaveLength(0);
});

test('a Back button React draws late still gets its arrow', async () => {
  initFloatingBack();
  vi.advanceTimersByTime(100);
  const link = ownBack();
  document.querySelector('main').append(link);
  await Promise.resolve();
  vi.advanceTimersByTime(50);
  expect(link.textContent).toBe('← Back');
});
