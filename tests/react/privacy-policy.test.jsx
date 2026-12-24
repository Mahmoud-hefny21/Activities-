import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render, waitFor } from '@testing-library/react';
import { App, Body } from '../../client/views/pages/privacy-policy.jsx';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test('has the mission, the vision and the policy without any script', () => {
  const { container } = render(<Body />);
  const titles = [...container.querySelectorAll('h2, h3')].map(node => node.textContent);
  expect(titles).toEqual(expect.arrayContaining(['Our Mission', 'Our Vision', 'Privacy Policy', 'Your Rights', 'Contact']));
});

test('shows the clubs’ live numbers and logos, and nothing when they cannot be read', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => [
    { id: 1, name: 'IEEE', members: 1200, status: 'open', image: '/a.png' }, { id: 2, name: 'MSP', members: 5, status: 'full', image: '/b.png' }] })));
  const { container, unmount } = render(<App />);
  await waitFor(() => expect([...container.querySelectorAll('strong')].map(node => node.textContent)).toEqual(['2', '1,205', '1']));
  expect(container.querySelector('.about-logos a').getAttribute('href')).toBe('/?club=1');
  unmount();
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
  const offline = render(<App />);
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(offline.container.textContent).toBe('');
});
