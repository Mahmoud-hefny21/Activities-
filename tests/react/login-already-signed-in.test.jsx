import { act, cleanup, render } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { App } from '../../client/views/pages/applicant-login.jsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

async function visit(search, sessionStatus, staff = false) {
  window.history.replaceState(null, '', `/pages/applicant-login.html${search}`);
  const replace = vi.fn();
  const location = { ...window.location, replace };
  vi.stubGlobal('location', location);
  vi.stubGlobal(
    'fetch',
    vi.fn(async url =>
      String(url).includes('/account-session')
        ? { ok: true, json: async () => ({ authenticated: staff }) }
        : String(url).includes('/session')
          ? { ok: sessionStatus === 200, status: sessionStatus, json: async () => ({ email: 'a@miuegypt.edu.eg' }) }
          : { ok: true, json: async () => ({ enabled: false }) }
    )
  );
  await act(async () => {
    render(<App />);
  });
  return replace;
}

test('signed-in student is sent on', async () => {
  expect(await visit('?redirect=%2Fevents', 200)).toHaveBeenCalledWith('/events');
});

test('signed-out visitor stays on the login page', async () => {
  expect(await visit('?redirect=%2Fevents', 401)).not.toHaveBeenCalled();
});

test('a student session never bounces to a club page and back', async () => {
  expect(await visit('?redirect=%2Fclub-dashboard', 200)).not.toHaveBeenCalled();
});

test('a signed-in administrator or staff member is not asked to sign in again', async () => {
  expect(await visit('', 401, true)).toHaveBeenCalledWith('/');
});

test('staff stay when a page sent them here for another account', async () => {
  expect(await visit('?redirect=%2Fevents', 401, true)).not.toHaveBeenCalled();
  cleanup();
  expect(await visit('?student=1', 401, true)).not.toHaveBeenCalled();
});

test('Back onto the sign-in page leaves it again when staff are signed in', async () => {
  vi.stubGlobal('performance', { ...performance, now: () => Date.now(), getEntriesByType: () => [{ type: 'back_forward' }] });
  expect(await visit('?redirect=%2Fadmin', 401, true)).toHaveBeenCalledWith('/');
});
