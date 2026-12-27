import { act, fireEvent } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { confirmAction } from '../../client/components/shared/site-dialog.jsx';

afterEach(() => vi.unstubAllGlobals());

test('"are you sure?" opens in the website popup, answers once and leaves nothing behind', async () => {
  const dialog = () => document.querySelector('dialog.site-dialog');
  const ask = async (question, act_) => {
    let answer;
    act(() => {
      answer = confirmAction(question);
    });
    const seen = [
      dialog().querySelector('h4').textContent,
      dialog().querySelector('.site-dialog-body').textContent,
      dialog().querySelector('.primary-btn').textContent
    ];
    act_();
    const value = await answer;
    await act(() => new Promise(resolve => setTimeout(resolve, 5)));
    expect(dialog()).toBeNull();
    return [value, ...seen];
  };
  expect(await ask('Delete this post? It leaves the feed.', () => fireEvent.click(dialog().querySelector('.primary-btn')))).toEqual([
    true,
    'Delete this post?',
    'It leaves the feed.',
    'Delete'
  ]);
  expect(await ask('Delete this post?', () => fireEvent.click(dialog().querySelector('.secondary-btn')))).toEqual([
    false,
    'Delete this post?',
    '',
    'Delete'
  ]);
  expect(await ask('Delete this post?', () => fireEvent.click(dialog().querySelector('.site-dialog-close')))).toEqual([
    false,
    'Delete this post?',
    '',
    'Delete'
  ]);
  // The admin dashboard answers with its own popup.
  vi.stubGlobal(
    'miuConfirmAction',
    vi.fn(async () => true)
  );
  expect(await confirmAction('Delete?')).toBe(true);
  expect(dialog()).toBeNull();
});
