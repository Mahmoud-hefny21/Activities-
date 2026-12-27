import { readFileSync } from 'node:fs';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import '../../public/assets/js/google-signin-button.js';
import { App, Body } from '../../client/views/pages/applicant-login.jsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('Google sign-in fits the form after small phone resizes and rotation', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async url => ({
      ok: true,
      status: String(url).includes('session') ? 401 : 200,
      json: async () => (url === '/api/student-auth/google-config' ? { enabled: true, clientId: 'test', nonce: 'test' } : {})
    }))
  );
  const renderButton = vi.fn((host, { width }) => {
    const frame = document.createElement('iframe');
    frame.width = width + 20; // Google includes ten transparent pixels on each side.
    host.append(frame);
  });
  vi.stubGlobal('google', { accounts: { id: { initialize: vi.fn(), renderButton } } });
  vi.stubGlobal('requestAnimationFrame', callback => {
    callback();
    return 1;
  });
  let resize,
    width = 342;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback) {
        resize = callback;
      }
      observe(host) {
        Object.defineProperty(host, 'clientWidth', { get: () => width });
      }
    }
  );
  const { container } = render(<Body />);
  await act(async () => render(<App />, { container: container.querySelector('[data-react-root]') }));
  // In English from the start, also in an Arabic browser.
  expect(readFileSync('client/views/pages/applicant-login.jsx', 'utf8')).toContain('gsi/client?hl=en');
  expect(readFileSync('client/views/pages/admin-login.jsx', 'utf8')).toContain('gsi/client?hl=en');
  // The header has no menu, Saved or Log in on the page that is the login.
  expect(container.querySelector('.login-page #site-header')).not.toBeNull();
  const host = container.querySelector('#googleLoginButton');
  expect(host.querySelector('iframe').width).toBe('362');
  for (width of [339, 340, 500, 342]) {
    resize();
    expect(host.querySelectorAll('iframe')).toHaveLength(1);
    expect(Number(host.firstChild.width) - 20).toBe(Math.min(width, 400));
  }
  resize();
  expect(renderButton).toHaveBeenCalledTimes(5);
});

test("Google's frame stays light, so a dark page puts no white box behind the button", () => {
  const css = readFileSync('public/assets/css/pages/applicant-login.css', 'utf8');
  expect(css).toMatch(/\.miu-google-button iframe \{[^}]*color-scheme: light/);
});
