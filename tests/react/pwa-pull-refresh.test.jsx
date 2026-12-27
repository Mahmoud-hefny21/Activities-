import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { JSDOM } from 'jsdom';
import { expect, test, vi } from 'vitest';

const script = readFileSync(resolve('public/assets/js/pwa-register.js'), 'utf8');

function pullToRefresh(window, target) {
  for (const [type, clientY] of [
    ['touchstart', 0],
    ['touchmove', 160],
    ['touchend', null]
  ]) {
    const event = new window.Event(type, { bubbles: true, cancelable: true });
    event.touches = clientY === null ? [] : [{ clientX: 0, clientY }];
    target.dispatchEvent(event);
  }
}

test('pull refresh works beside a closed registration dialog and stops while the dialog is open', async () => {
  const { window } = new JSDOM('<main><dialog class="event-modal"></dialog></main>', {
    url: 'https://example.test/',
    runScripts: 'outside-only'
  });
  try {
    window.matchMedia = () => ({ matches: true });
    window.eval(script);
    const refresh = vi.fn(async () => true);
    window.miuRefreshPage = refresh;
    const main = window.document.querySelector('main');
    const dialog = main.querySelector('dialog');
    dialog.setAttribute('open', '');
    pullToRefresh(window, main);
    expect(refresh).not.toHaveBeenCalled();
    dialog.removeAttribute('open');
    pullToRefresh(window, main);
    await vi.waitFor(() => expect(window.document.querySelector('.pwa-refresh-indicator').classList.contains('is-active')).toBe(false));
    pullToRefresh(window, main);
    expect(refresh).toHaveBeenCalledTimes(2);
  } finally {
    window.close();
  }
});

test('standalone attendance pages refresh in place', () => {
  const { window } = new JSDOM('<main data-reverse-attendance="scanner"></main>', {
    url: 'https://example.test/pages/attendance-scanner.html',
    runScripts: 'outside-only'
  });
  try {
    window.matchMedia = () => ({ matches: true });
    window.eval(script);
    const refresh = vi.fn();
    window.addEventListener('dashboard:refresh', refresh);
    pullToRefresh(window, window.document.querySelector('main'));
    expect(refresh).toHaveBeenCalledTimes(1);
  } finally {
    window.close();
  }
});
