import { cleanup, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { SwipeBack } from '../../client/components/shared/swipe-back.jsx';
import { Body } from '../../client/views/index.jsx';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  sessionStorage.clear();
  delete document.startViewTransition;
  delete document.documentElement.animate;
  window.history.replaceState({}, '', '/');
});

function mountGesture() {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(query => ({ matches: !query.includes('display-mode') }))
  );
  vi.stubGlobal('innerWidth', 400);
  vi.stubGlobal('miuCanGoBack', () => true);
  const back = vi.fn();
  vi.stubGlobal('miuGoBack', back);
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  const gesture = render(<SwipeBack />);
  return { container, back, gesture };
}

function touch(target, type, x, y) {
  const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
    touches: [{ clientX: x, clientY: y }]
  });
  target.dispatchEvent(event);
  return event;
}

// The browser's view transition, as far as the gesture uses it.
function stubTransition() {
  const skip = vi.fn(),
    motions = [];
  document.startViewTransition = vi.fn(update => {
    update();
    return { ready: Promise.resolve(), finished: Promise.resolve(), skipTransition: skip };
  });
  document.documentElement.animate = vi.fn((frames, options) => {
    const motion = { pause: vi.fn(), cancel: vi.fn(), currentTime: 0, frames, options };
    motions.push(motion);
    return motion;
  });
  return { skip, motions };
}
const under = () => document.querySelector('.swipe-back-under');

test('the page follows the finger over the page before it, and goes back past the threshold', async () => {
  const { motions } = stubTransition();
  vi.stubGlobal('miuPreviousPage', () => '/pages/events.html');
  sessionStorage.setItem(
    'miu:swipe-pages',
    JSON.stringify([{ url: '/pages/events.html', by: '', y: 0, root: '', head: '', body: '<body><h1>Events before</h1></body>' }])
  );
  const { container, back, gesture } = mountGesture();
  const target = container.querySelector('#homeView');

  // Letting go early brings the page back and leaves nothing behind.
  touch(target, 'touchstart', 10, 80);
  expect(touch(target, 'touchmove', 45, 85).defaultPrevented).toBe(true);
  expect(under().contentDocument.body.textContent).toBe('Events before');
  expect(document.documentElement.classList.contains('swipe-back-active')).toBe(true);
  await vi.waitFor(() =>
    expect(motions.map(motion => motion.options.pseudoElement)).toEqual(['::view-transition-old(root)', '::view-transition-new(root)'])
  );
  await vi.waitFor(() => expect(motions[0].currentTime).toBe(87.5)); // It catches up with the finger.
  touch(target, 'touchend', 45, 85);
  await vi.waitFor(() => expect(under()).toBeNull());
  expect(document.documentElement.classList.contains('swipe-back-active')).toBe(false);
  expect(back).not.toHaveBeenCalled();

  touch(target, 'touchstart', 10, 80);
  touch(target, 'touchmove', 250, 85);
  touch(target, 'touchend', 250, 85);
  await vi.waitFor(() => expect(back).toHaveBeenCalledExactlyOnceWith(location.pathname));
  expect(document.body.style.transform).toBe('');
  // The still copy waits for the real page.
  expect(under().classList.contains('is-shown')).toBe(true);
  window.dispatchEvent(new Event('popstate'));
  await vi.waitFor(() => expect(under()).toBeNull());
  gesture.unmount();
  touch(target, 'touchstart', 10, 80);
  touch(target, 'touchmove', 250, 85);
  touch(target, 'touchend', 250, 85);
  expect(back).toHaveBeenCalledOnce();
});

test('the copy stays until the page before is back in its place, and a page left before signing in is not shown after', async () => {
  stubTransition();
  let arrive;
  const settleAt = vi.fn((place, done) => {
    arrive = done;
  });
  vi.stubGlobal('siteStartup', { settleAt });
  vi.stubGlobal('miuPreviousPage', () => '/pages/events.html');
  sessionStorage.setItem(
    'miu:swipe-pages',
    JSON.stringify([{ url: '/pages/events.html', by: '', y: 470, height: 1300, root: '', head: '', body: '<body>Sign In</body>' }])
  );
  const { container, back } = mountGesture();
  const target = container.querySelector('#homeView');
  touch(target, 'touchstart', 10, 80);
  touch(target, 'touchmove', 250, 85);
  touch(target, 'touchend', 250, 85);
  await vi.waitFor(() => expect(back).toHaveBeenCalledOnce());
  window.dispatchEvent(new Event('popstate'));
  expect(settleAt.mock.calls[0][0]).toMatchObject({ y: 470, height: 1300 });
  expect(under()).not.toBeNull();
  const bar = vi.fn(() => expect(under()).not.toBeNull()); // The bottom bar changes while the copy still covers it.
  window.addEventListener('miu:swipe-arrived', bar, { once: true });
  arrive();
  expect(bar).toHaveBeenCalledOnce();
  expect(under()).toBeNull();

  vi.stubGlobal('__miuAccountSession', { email: 'president@example.test' });
  touch(target, 'touchstart', 10, 80);
  expect(under()).toBeNull();
  touch(target, 'touchend', 10, 80);
});

test('a sign-in page has no swipe back', () => {
  for (const path of ['/pages/applicant-login.html', '/admin/login']) {
    history.replaceState(null, '', path);
    const { container, back, gesture } = mountGesture();
    const target = container.querySelector('#homeView');
    for (const [type, x] of [
      ['touchstart', 10],
      ['touchmove', 390],
      ['touchend', 390]
    ])
      touch(target, type, x, 80);
    expect(back).not.toHaveBeenCalled();
    gesture.unmount();
  }
  history.replaceState(null, '', '/');
});

test('it starts anywhere on the page as the only swipe, but not on a slider, with two fingers, or where the page handles the move', () => {
  const { container, back, gesture } = mountGesture();
  expect(document.documentElement.classList.contains('swipe-back-ready')).toBe(true);
  const target = container.querySelector('#homeView'),
    slider = target.appendChild(document.createElement('div'));
  slider.style.touchAction = 'pan-y';
  const drag = from => {
    touch(from, 'touchstart', 150, 80);
    touch(from, 'touchmove', 390, 85);
    touch(from, 'touchend', 390, 85);
  };
  drag(slider);
  target.addEventListener('touchmove', event => event.preventDefault(), { once: true });
  drag(target);
  touch(target, 'touchstart', 150, 80);
  target.dispatchEvent(
    Object.assign(new Event('touchmove', { bubbles: true, cancelable: true }), {
      touches: [
        { clientX: 390, clientY: 85 },
        { clientX: 20, clientY: 85 }
      ]
    })
  );
  touch(target, 'touchend', 390, 85);
  expect(back).not.toHaveBeenCalled();
  drag(target);
  expect(back).toHaveBeenCalledOnce();
  gesture.unmount();
  expect(document.documentElement.classList.contains('swipe-back-ready')).toBe(false);
});

test('the iPhone keeps its own swipe, also in the installed app: with a second one a swipe went back two pages', () => {
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue('iPhone');
  const { container, back } = mountGesture();
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: true }))
  );
  render(<SwipeBack />);
  const target = container.querySelector('#homeView');
  touch(target, 'touchstart', 10, 80);
  touch(target, 'touchmove', 250, 85);
  touch(target, 'touchend', 250, 85);
  expect(back).not.toHaveBeenCalled();
  expect(document.documentElement.classList.contains('swipe-back-ready')).toBe(false);
});

test('a touch the browser already scrolls with is left alone', () => {
  const { container, back } = mountGesture();
  const target = container.querySelector('#homeView');
  touch(target, 'touchstart', 10, 80);
  const move = Object.assign(new Event('touchmove', { bubbles: true, cancelable: false }), { touches: [{ clientX: 200, clientY: 85 }] });
  const stop = vi.spyOn(move, 'preventDefault');
  target.dispatchEvent(move);
  touch(target, 'touchend', 200, 85);
  expect(stop).not.toHaveBeenCalled();
  expect(back).not.toHaveBeenCalled();
});

test('without a copy of the page before it nothing slides, and the gesture still goes back', () => {
  stubTransition();
  const { container, back } = mountGesture();
  const target = container.querySelector('#homeView');
  touch(target, 'touchstart', 10, 80);
  touch(target, 'touchmove', 250, 85);
  touch(target, 'touchend', 250, 85);
  expect(back).toHaveBeenCalledOnce();
  expect(document.startViewTransition).not.toHaveBeenCalled();
});

test('keeps every page as it is left, and an account page only for that account', () => {
  stubTransition();
  const { container } = mountGesture();
  const kept = () => JSON.parse(sessionStorage.getItem('miu:swipe-pages') || '[]').map(page => [page.url, page.who]);
  const leaveFrom = url => {
    window.history.replaceState({}, '', url);
    window.dispatchEvent(new Event('pagehide'));
  };
  container.append(Object.assign(document.createElement('input'), { type: 'password' }));
  container.querySelector('input[type=password]').setAttribute('value', 'typed');
  leaveFrom('/dashboards/dean-dashboard.html');
  leaveFrom('/admin/login');
  expect(kept()).toEqual([]);
  leaveFrom('/clubs');
  vi.stubGlobal('__miuAccountSession', { email: 'dean@example.test' });
  leaveFrom('/dashboards/dean-dashboard.html');
  expect(kept()).toEqual([
    ['/clubs', ''],
    ['/dashboards/dean-dashboard.html', 'dean@example.test']
  ]);
  expect(sessionStorage.getItem('miu:swipe-pages')).not.toContain('typed');

  // Someone else signs in: the dashboard's picture is not shown to them.
  window.history.replaceState({}, '', '/clubs');
  vi.stubGlobal('miuPreviousPage', () => '/dashboards/dean-dashboard.html');
  vi.stubGlobal('__miuAccountSession', { email: 'other@example.test' });
  const target = container.querySelector('#homeView');
  touch(target, 'touchstart', 10, 80);
  expect(under()).toBeNull();
  touch(target, 'touchend', 10, 80);
  vi.stubGlobal('__miuAccountSession', { email: 'dean@example.test' });
  touch(target, 'touchstart', 10, 80);
  expect(under()).not.toBeNull();
  touch(target, 'touchend', 10, 80);
  expect(under()).toBeNull();
});

test('leaves vertical scrolling, the field being typed in and open popups alone', () => {
  const { container, back } = mountGesture();
  const target = container.querySelector('#homeView');
  touch(target, 'touchstart', 10, 80);
  expect(touch(target, 'touchmove', 20, 180).defaultPrevented).toBe(false);
  touch(target, 'touchend', 20, 180);

  const field = container.querySelector('input');
  field.focus();
  touch(field, 'touchstart', 10, 80);
  expect(touch(field, 'touchmove', 180, 85).defaultPrevented).toBe(false);
  touch(field, 'touchend', 180, 85);

  container.querySelector('dialog').setAttribute('open', '');
  touch(target, 'touchstart', 10, 80);
  expect(touch(target, 'touchmove', 180, 85).defaultPrevented).toBe(false);
  touch(target, 'touchend', 180, 85);
  expect(back).not.toHaveBeenCalled();
});

test('goes back over a field nobody types in, and in a dashboard section that is an open dialog', async () => {
  const { container, back } = mountGesture();
  const dialog = container.querySelector('dialog');
  dialog.setAttribute('open', '');
  dialog.classList.add('committee-inline-panel');
  const field = container.querySelector('input');
  field.blur();
  touch(field, 'touchstart', 10, 80);
  expect(touch(field, 'touchmove', 600, 85).defaultPrevented).toBe(true);
  touch(field, 'touchend', 600, 85);
  await vi.waitFor(() => expect(back).toHaveBeenCalled());
});

test('the picture of a page never shows a menu that was open when it was left', () => {
  stubTransition();
  const { container } = mountGesture();
  const menu = container.appendChild(Object.assign(document.createElement('div'), { className: 'open-menu' }));
  const close = event => {
    if (event.detail !== 'bottom-bar') menu.hidden = true;
  };
  window.addEventListener('miu:menu-open', close);
  window.history.replaceState({}, '', '/clubs');
  window.miuKeepPage();
  window.removeEventListener('miu:menu-open', close);
  expect(JSON.parse(sessionStorage.getItem('miu:swipe-pages'))[0].body).toContain('class="open-menu" hidden');
});
