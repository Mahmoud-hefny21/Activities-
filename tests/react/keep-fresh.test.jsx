// A list that reads itself again while it is on the screen (client/lib/keep-fresh.js).
import { afterEach, expect, test, vi } from 'vitest';
import { keepFresh } from '../../client/lib/keep-fresh.js';

afterEach(() => vi.useRealTimers());

test('reads again on time and on coming back, never while hidden or after it stops', () => {
  vi.useFakeTimers();
  document.body.innerHTML = '<div id="panel" class="hidden"><ul id="list"></ul></div>';
  const load = vi.fn();
  const stop = keepFresh('list', load, 1000);
  vi.advanceTimersByTime(1000);
  expect(load).toHaveBeenCalledTimes(0);
  document.getElementById('panel').classList.remove('hidden');
  vi.advanceTimersByTime(1000);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(load).toHaveBeenCalledTimes(2);
  stop();
  vi.advanceTimersByTime(5000);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(load).toHaveBeenCalledTimes(2);
});
