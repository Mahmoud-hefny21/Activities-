import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import { InstallWelcome } from '../../client/components/shared/install-welcome.jsx';

let queue;
const storageKey = 'miu-install-welcome-seen';

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })));
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  queue = vi.fn();
  vi.stubGlobal('queueSitePrompt', queue);
  localStorage.removeItem(storageKey);
});

afterEach(() => {
  cleanup();
  document.documentElement.classList.remove('site-startup-pending');
  localStorage.removeItem(storageKey);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function renderWelcome() {
  render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  render(<InstallWelcome />);
}

function sendPrompt(prompt) {
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt, userChoice: Promise.resolve({ outcome: 'accepted' })
  });
  window.dispatchEvent(event);
  return event;
}

async function waitForWelcome() {
  await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
}

test('queues the original dialog after startup and uses the browser install prompt', async () => {
  document.documentElement.classList.add('site-startup-pending');
  renderWelcome();
  const prompt = vi.fn().mockResolvedValue(undefined);
  expect(sendPrompt(prompt).defaultPrevented).toBe(true);
  await waitForWelcome();
  expect(queue).not.toHaveBeenCalled();

  document.documentElement.classList.remove('site-startup-pending');
  await waitForWelcome();
  const dialog = document.body.querySelector(':scope > .notification-welcome-dialog');
  expect(dialog.getAttribute('aria-labelledby')).toBe('installWelcomeTitle');
  expect([...dialog.children].map(child => child.tagName)).toEqual(['DIV', 'H2', 'P', 'P', 'DIV']);
  expect(dialog.querySelector('h2').textContent).toBe('Install MIU Activities');
  const enable = dialog.querySelector('.notification-welcome-enable');
  expect(enable.textContent).toBe('Install app');
  expect(dialog.querySelector('.notification-welcome-later').textContent).toBe('Maybe later');
  expect(queue).toHaveBeenCalledWith('install', dialog, expect.any(Object));
  const { eligible, onOpen } = queue.mock.calls[0][2];
  expect(eligible()).toBe(true);
  onOpen();
  expect(eligible()).toBe(false);
  dialog.close = vi.fn();

  await act(async () => { fireEvent.click(enable); });
  expect(prompt).toHaveBeenCalledOnce();
  expect(dialog.close).toHaveBeenCalledOnce();
  expect(dialog.querySelector('[role="status"]').textContent).toBe('MIU Activities is being installed on your device.');
});

test('shows the original failure message when the browser rejects the prompt', async () => {
  renderWelcome();
  sendPrompt(vi.fn().mockRejectedValue(new Error('Browser prompt unavailable')));
  await waitForWelcome();
  const dialog = queue.mock.calls[0][1];
  const enable = dialog.querySelector('.notification-welcome-enable');
  await act(async () => { fireEvent.click(enable); });
  expect(enable.hidden).toBe(true);
  expect(dialog.querySelector('[role="status"]').textContent).toBe('Installation could not start. Try the install option in your browser menu.');
});

test('leaves the page unchanged when there is no browser prompt and the device is not iOS', async () => {
  renderWelcome();
  await waitForWelcome();
  expect(queue).not.toHaveBeenCalled();
  expect(document.getElementById('installWelcomeTitle')).toBeNull();
});

test('keeps the iOS instructions and dismissal when the share sheet is unavailable', async () => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('iPhone');
  renderWelcome();
  await waitForWelcome();
  const dialog = queue.mock.calls[0][1];
  const enable = dialog.querySelector('.notification-welcome-enable');
  const later = dialog.querySelector('.notification-welcome-later');
  expect(enable.textContent).toBe('How to install');
  fireEvent.click(enable);
  expect(enable.hidden).toBe(true);
  expect(later.textContent).toBe('Got it');
  expect(dialog.querySelector('[role="status"]').textContent).toBe('On iPhone or iPad, open this site in Safari, tap Share, then Add to Home Screen, and tap Add.');
  dialog.close = vi.fn();
  fireEvent.click(later);
  expect(dialog.close).toHaveBeenCalledOnce();
});
