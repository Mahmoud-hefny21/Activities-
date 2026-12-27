import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { ToastViewport, showSavedToast } from '../../client/components/shared/saved-toast.jsx';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test('ToastViewport displays compact pill toast, pauses on hover, and auto-dismisses at 3000ms', () => {
  render(<ToastViewport />);
  const region = document.querySelector('.saved-toast-region');
  expect(region.getAttribute('aria-live')).toBe('polite');
  expect(region.getAttribute('aria-atomic')).toBe('true');

  act(() => {
    showSavedToast({ title: 'Settings saved' });
  });
  const pill = document.querySelector('.saved-toast');
  expect(pill).not.toBeNull();
  expect(pill.getAttribute('role')).toBe('status');
  expect(pill.classList.contains('is-error')).toBe(false);
  expect(pill.querySelector('.saved-toast-title').textContent).toBe('Settings saved');

  // Hovering pauses the timer.
  fireEvent.mouseEnter(pill);
  act(() => {
    vi.advanceTimersByTime(5000);
  });
  expect(document.querySelector('.saved-toast')).not.toBeNull();

  // Leaving resumes the 3000ms timer.
  fireEvent.mouseLeave(pill);
  act(() => {
    vi.advanceTimersByTime(2999);
  });
  expect(document.querySelector('.saved-toast')).not.toBeNull();
  act(() => {
    vi.advanceTimersByTime(1);
  });
  expect(document.querySelector('.saved-toast')).toBeNull();
});

test('ToastViewport handles error variant, action button, and real async Undo', async () => {
  render(<ToastViewport />);

  act(() => {
    showSavedToast({ title: 'Could not save', variant: 'error' });
  });
  expect(document.querySelector('.saved-toast').classList.contains('is-error')).toBe(true);

  act(() => {
    showSavedToast({ title: 'Saved', actionLabel: 'View saved', href: '/pages/saved.html' });
  });
  const action = document.querySelector('.saved-toast-action');
  expect(action.textContent).toBe('View saved');
  expect(action.getAttribute('href')).toBe('/pages/saved.html');

  let resolveUndo;
  const undoPromise = new Promise(resolve => {
    resolveUndo = resolve;
  });
  act(() => {
    showSavedToast({
      title: 'Removed from saved',
      undoLabel: 'Undo',
      undoneTitle: 'Restored to saved',
      actionLabel: 'View',
      href: '/pages/saved.html',
      onUndo: () => undoPromise
    });
  });

  // Action button is hidden when onUndo is present.
  expect(document.querySelector('.saved-toast-action')).toBeNull();
  const undoBtn = document.querySelector('.saved-toast-undo');
  expect(undoBtn).not.toBeNull();

  act(() => {
    vi.advanceTimersByTime(2999);
  });
  expect(document.querySelector('.saved-toast')).not.toBeNull();

  // Click Undo: disables button, shows 'Undoing…', pauses auto-dismiss while in-flight.
  fireEvent.click(undoBtn);
  expect(undoBtn.disabled).toBe(true);
  expect(undoBtn.textContent).toContain('Undoing…');
  act(() => {
    vi.advanceTimersByTime(10000);
  });
  expect(document.querySelector('.saved-toast')).not.toBeNull();

  // Resolve Undo: shows follow-up confirmation toast.
  await act(async () => {
    resolveUndo();
    await Promise.resolve();
  });
  expect(document.querySelector('.saved-toast-title').textContent).toBe('Restored to saved');
  expect(document.querySelector('.saved-toast').classList.contains('is-error')).toBe(false);

  // Failed Undo shows error variant toast.
  act(() => {
    showSavedToast({
      title: 'Club archived',
      onUndo: () => Promise.reject(new Error('Restore failed'))
    });
  });
  await act(async () => {
    fireEvent.click(document.querySelector('.saved-toast-undo'));
    await Promise.resolve();
  });
  expect(document.querySelector('.saved-toast').classList.contains('is-error')).toBe(true);
  expect(document.querySelector('.saved-toast-title').textContent).toBe('Restore failed');
});

test.each([
  { title: 'Saved', href: '/pages/saved.html' },
  { title: 'Removed from saved', onUndo: vi.fn() },
  { title: 'Could not save', variant: 'error' }
])('$title disappears at three seconds', options => {
  render(<ToastViewport />);
  act(() => {
    showSavedToast(options);
  });
  act(() => {
    vi.advanceTimersByTime(2999);
  });
  expect(document.querySelector('.saved-toast')).not.toBeNull();
  act(() => {
    vi.advanceTimersByTime(1);
  });
  expect(document.querySelector('.saved-toast')).toBeNull();
});

test('every message asks to be kept above open popups, and leaves the page cleanly from inside one', () => {
  const keep = vi.fn();
  vi.stubGlobal('miuKeepToastOnTop', keep);
  const { unmount } = render(<ToastViewport />);
  expect(keep).not.toHaveBeenCalled();
  act(() => {
    showSavedToast('Saved');
  });
  const region = document.querySelector('.saved-toast-region');
  expect(keep).toHaveBeenLastCalledWith(region);
  act(() => {
    showSavedToast('Saved again');
  });
  expect(keep).toHaveBeenCalledTimes(2);
  const popup = document.body.appendChild(document.createElement('dialog'));
  popup.append(region);
  unmount();
  expect(document.querySelector('.saved-toast-region')).toBeNull();
  popup.remove();
  vi.unstubAllGlobals();
});
