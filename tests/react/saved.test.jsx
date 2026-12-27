import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { App } from '../../client/views/pages/saved.jsx';

afterEach(() => {
  delete window.MiuSaved;
});

test('Saved shows the site hero, one row per item, empty notes, and removes every key of an item', async () => {
  const set = vi.fn(async () => {});
  window.MiuSaved = {
    load: async () => {
      window.dispatchEvent(new Event('miu:saved-changed'));
    },
    items: async () => [
      {
        id: 'event:5-0',
        canonical: 'event:5.events.a',
        kind: 'event',
        title: 'Hackathon',
        organizer: 'IEEE',
        date: '2026-12-18',
        href: '/pages/event.html?club=5&event=0'
      },
      {
        id: 'event:5.events.a',
        canonical: 'event:5.events.a',
        kind: 'event',
        title: 'Hackathon',
        organizer: 'IEEE',
        date: '2026-12-18',
        href: '/pages/event.html?club=5&event=0'
      },
      { id: 'event:9-9', kind: 'event', unavailable: true }
    ],
    hasDeviceItems: () => true,
    set
  };
  const { container } = render(<App />);
  await waitFor(() => expect(container.querySelectorAll('.saved-item')).toHaveLength(2));
  expect(container.querySelector('.miu-ref-hero h1').textContent).toBe('Saved');
  expect(screen.getByRole('link', { name: 'Hackathon' }).getAttribute('href')).toBe('/pages/event.html?club=5&event=0');
  expect(container.textContent).toContain('IEEE \u00b7 18 Dec 2026');
  expect(container.textContent).toContain('This item is no longer available.');
  expect([...container.querySelectorAll('.events-empty')].map(note => note.hidden)).toEqual([false, true]);
  expect(container.querySelector('#importDeviceBookmarks').hidden).toBe(false);
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Remove Hackathon' }));
  });
  expect(set.mock.calls).toEqual([
    ['event:5-0', false],
    ['event:5.events.a', false]
  ]);
});
