import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render, waitFor } from '@testing-library/react';
import { App, Body } from '../../client/views/pages/privacy-policy.jsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('has the mission, the vision and the policy without any script', () => {
  const { container } = render(<Body />);
  const titles = [...container.querySelectorAll('h2, h3')].map(node => node.textContent);
  expect(titles).toEqual(expect.arrayContaining(['Our mission', 'Our vision', 'Privacy Policy', 'Your rights']));
  expect(container.querySelector('a[href^="tel:"]').textContent).toBe('Call 19648');
  expect(container.querySelector('a[href^="mailto:"]')).toBeNull();
});

test('shows the clubs’ live numbers, pictures and logos, and only the text when they cannot be read', async () => {
  let refresh;
  vi.stubGlobal('siteStartup', {
    watch: task => {
      refresh = task;
      return () => {};
    }
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      json: async () => [
        {
          id: 1,
          name: 'IEEE',
          members: 1200,
          status: 'open',
          image: '/a.png',
          events: [
            { title: 'Old', date: '2020-01-01', image: '/old.png' },
            { title: 'Next', date: '2999-01-01', image: '/next.png' },
            { title: 'No picture', date: '2999-01-02' }
          ]
        },
        { id: 2, name: 'MSP', members: 5, status: 'full', image: 'https://res.cloudinary.com/x/image/upload/v1/b.png' }
      ]
    }))
  );
  // Opened by a link to the policy: it is brought back into view once the clubs are in above it.
  window.history.replaceState(null, '', '#policy');
  const scrolled = (Element.prototype.scrollIntoView = vi.fn());
  const { container, unmount } = render(<App />);
  await waitFor(
    () => expect([...container.querySelectorAll('.miu-home-stat strong')].map(node => node.textContent)).toEqual(['2', '1,200+', '100+']),
    { timeout: 4000 }
  );
  expect(scrolled.mock.contexts.map(node => node.id)).toEqual(['policy']);
  expect(container.querySelector('.about-logos a').getAttribute('href')).toBe('/?club=1');
  expect([...container.querySelectorAll('.about-photos img')].map(node => node.getAttribute('src'))).toEqual(['/next.png', '/old.png']);
  // Cloudinary logos come in the cards' size; any other address stays as it is.
  expect([...container.querySelectorAll('.about-logos img')].map(node => node.getAttribute('src'))).toEqual([
    '/a.png',
    expect.stringMatching(/\/upload\/f_auto,q_auto,w_320,c_limit\/v1\/b\.png$/)
  ]);
  // A club added while the page is open appears by itself; a refresh that fails keeps what is shown.
  fetch.mockResolvedValueOnce({
    ok: true,
    json: async () => [
      { id: 1, name: 'IEEE', image: '/a.png' },
      { id: 2, name: 'MSP', image: '/b.png' },
      { id: 3, name: 'New Club', image: '/c.png' }
    ]
  });
  await refresh();
  await waitFor(() => expect(container.querySelectorAll('.about-logos li')).toHaveLength(3));
  await waitFor(() => expect(container.querySelector('.miu-home-stat strong').textContent).toBe('3'));
  expect(container.querySelector('.about-logos').textContent).toContain('New Club');
  // More than 100 past events on the website: their real number replaces the owner's "100+".
  fetch.mockResolvedValueOnce({
    ok: true,
    json: async () => [
      { id: 1, name: 'IEEE', events: Array.from({ length: 103 }, () => ({ title: 'Past', date: '2020-01-01' })) },
      { id: 2, name: 'MSP' },
      { id: 3, name: 'New Club' }
    ]
  });
  await refresh();
  await waitFor(() => expect([...container.querySelectorAll('.miu-home-stat strong')].at(-1).textContent).toBe('103+'));
  fetch.mockResolvedValueOnce({ ok: false });
  await refresh();
  expect(container.querySelectorAll('.about-logos li')).toHaveLength(3);
  unmount();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new Error('offline');
    })
  );
  const offline = render(<App />);
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(offline.container.querySelector('.about-numbers')).toBeNull();
  expect(offline.container.querySelector('.about-photos')).toBeNull();
  expect(offline.container.textContent).toContain('Our mission');
});
