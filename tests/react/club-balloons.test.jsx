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
  expect(names(container)).toHaveLength(7);
  expect(new Set(names(container)).size).toBe(7);
  expect(names(container)).not.toContain('No logo');
  expect(container.querySelector('.login-line').getAttribute('aria-hidden')).toBe('true');
  expect(container.querySelector('.club-balloon').getAttribute('aria-label')).toContain(names(container)[0]);
});

test('a tapped balloon flies away and another club takes its place', async () => {
  answer(clubs);
  const { container } = await act(async () => render(<ClubBalloons />));
  const before = names(container);
  fireEvent.click(container.querySelector('.club-balloon'));
  const leaving = container.querySelector('.club-balloon.is-leaving');
  expect(leaving.textContent).toBe(before[0]);
  // jsdom has no AnimationEvent, so React listens for the prefixed name there.
  const end = new Event('AnimationEvent' in window ? 'animationend' : 'webkitAnimationEnd', { bubbles: true });
  Object.defineProperty(end, 'animationName', { value: 'balloon-leave' });
  await act(async () => { leaving.dispatchEvent(end); });
  expect(container.querySelector('.is-leaving')).toBeNull();
  expect(before).not.toContain(names(container)[0]);
  expect(names(container).slice(1)).toEqual(before.slice(1));
});

test('with reduced motion the club changes at once', async () => {
  answer(clubs);
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const { container } = await act(async () => render(<ClubBalloons />));
  const before = names(container);
  fireEvent.click(container.querySelector('.club-balloon'));
  expect(container.querySelector('.is-leaving')).toBeNull();
  expect(before).not.toContain(names(container)[0]);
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
