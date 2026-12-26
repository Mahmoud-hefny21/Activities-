import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { ClubBalloons } from '../../client/components/student/club-balloons.jsx';
import { App, Body } from '../../client/views/pages/applicant-login.jsx';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/'); });

const clubs = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, name: `Club ${i + 1}`, image: `https://res.cloudinary.com/x/image/upload/v1/c${i + 1}.png` }));
const answer = (body, ok = true) => vi.stubGlobal('fetch', vi.fn(async url => (String(url) === '/api/clubs' ? { ok, json: async () => body } : { ok: true, status: 401, json: async () => ({ enabled: false }) })));
const names = root => [...root.querySelectorAll('.club-balloon-tag')].map(tag => tag.textContent);

test('each balloon is a different club, and a club without a logo has none', async () => {
  answer([...clubs, { id: 11, name: 'No logo', image: '' }]);
  const { container } = await act(async () => render(<ClubBalloons />));
  expect(names(container)).toHaveLength(4);
  expect(new Set(names(container)).size).toBe(4);
  expect(names(container)).not.toContain('No logo');
  expect(container.querySelector('.login-line').getAttribute('aria-hidden')).toBe('true');
  expect(container.querySelector('.club-balloon').getAttribute('aria-label')).toBe(names(container)[0]);
});

test('only open clubs are shown, and a tap opens the club', async () => {
  answer(clubs.map(club => ({ ...club, status: [2, 5, 6, 8, 9].includes(club.id) ? 'open' : 'closed' })));
  const { container } = await act(async () => render(<ClubBalloons />));
  expect(names(container)).toEqual(['Club 2', 'Club 5', 'Club 6', 'Club 8']);
  expect([...container.querySelectorAll('a.club-balloon')].map(link => link.getAttribute('href'))).toEqual(['/?club=2', '/?club=5', '/?club=6', '/?club=8']);
});

test('without the clubs the sign-in form still works', async () => {
  answer({ message: 'Unavailable' }, false);
  const { container } = render(<Body />);
  await act(async () => render(<App />, { container: container.querySelector('[data-react-root]') }));
  expect(container.querySelector('.club-balloon')).toBeNull();
  for (const id of ['loginTitle', 'studentLoginForm', 'uniId', 'uniPassword', 'loginSubmitBtn', 'loginFeedback', 'googleLoginArea', 'googleLoginButton', 'googleUnavailableButton', 'googleLoginFeedback']) expect(container.querySelector(`#${id}`)).not.toBeNull();
  expect(container.querySelector('.login-password-label a').getAttribute('href')).toBe('/pages/forgot-password.html');
  const password = container.querySelector('#uniPassword');
  fireEvent.change(password, { target: { value: 'sample' } });
  fireEvent.click(container.querySelector('.password-visibility-toggle'));
  expect(password.type).toBe('text');
  expect(password.value).toBe('sample');
  fireEvent.change(container.querySelector('#uniId'), { target: { value: 'test@miuegypt.edu.eg' } });
  fetch.mockResolvedValueOnce({ ok: false, json: async () => ({ message: 'Try again.' }) });
  await act(async () => fireEvent.click(container.querySelector('#loginSubmitBtn')));
  expect(fetch).toHaveBeenLastCalledWith('/api/auth/login', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ email: 'test@miuegypt.edu.eg', password: 'sample' })
  }));
  expect(container.querySelector('#loginFeedback').textContent).toBe('Try again.');
});
