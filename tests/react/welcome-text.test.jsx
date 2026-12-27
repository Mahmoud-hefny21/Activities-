import { act, render } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import { HomepageCopy, loadHomepageSettings } from '../../client/components/home/welcome-text.jsx';
import '../../client/entries/home-page.jsx';

afterEach(() => vi.unstubAllGlobals());

test('loads homepage copy through the classic startup bridge and preserves defaults on empty or failed responses', async () => {
  render(<Body />);
  render(<HomepageCopy />);
  const title = document.getElementById('homePageTitle');
  const subtitle = document.getElementById('homePageSubtitle');
  const defaultTitleMarkup = title.innerHTML;
  const defaultText = subtitle.textContent;
  const success = settings => ({ ok: true, json: async () => settings });
  const fetch = vi
    .fn()
    .mockResolvedValueOnce({ ok: false })
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(success({}))
    .mockResolvedValueOnce(success({ title: '<b>Clubs</b>', subtitle: 'Explore student clubs.' }))
    .mockResolvedValueOnce(
      success({
        title: 'University Clubs',
        subtitle: 'Explore all clubs and apply to the ones that match your interests.'
      })
    );
  vi.stubGlobal('fetch', fetch);
  expect(window.loadHomepageSettings).toBe(loadHomepageSettings);

  await act(() => window.loadHomepageSettings());
  expect(title.innerHTML).toBe(defaultTitleMarkup);
  expect(subtitle.textContent).toBe(defaultText);
  await act(async () => {
    await expect(window.loadHomepageSettings()).rejects.toThrow('offline');
  });
  expect(title.innerHTML).toBe(defaultTitleMarkup);
  expect(subtitle.textContent).toBe(defaultText);

  await act(() => window.loadHomepageSettings());
  expect(title.innerHTML).toBe(defaultTitleMarkup);
  expect(subtitle.textContent).toBe(defaultText);
  await act(() => window.loadHomepageSettings());
  expect(fetch).toHaveBeenCalledTimes(3);

  await act(() => Promise.all([window.loadHomepageSettings(true), window.loadHomepageSettings(true)]));
  expect(fetch).toHaveBeenCalledTimes(4);
  expect(title.textContent).toBe('<b>Clubs</b>');
  expect(title.children).toHaveLength(0);
  expect(subtitle.textContent).toBe('Explore student clubs.');

  await act(() => window.loadHomepageSettings(true));
  expect(fetch.mock.calls).toEqual(Array.from({ length: 5 }, () => ['/api/site/homepage']));
  expect(title.innerHTML).toBe(defaultTitleMarkup);
  expect(subtitle.textContent).toBe(defaultText);
});
