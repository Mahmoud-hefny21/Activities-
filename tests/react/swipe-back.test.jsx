import { cleanup, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { SwipeBack } from '../../client/components/shared/swipe-back.jsx';
import { Body } from '../../client/views/index.jsx';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute('style');
});

function mountGesture() {
  vi.stubGlobal('matchMedia', vi.fn(query => ({ matches: !query.includes('display-mode') })));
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

test('tracks an edge gesture and calls the shared Back handler past the threshold', () => {
  const { container, back, gesture } = mountGesture();
  const target = container.querySelector('#homeView');
  touch(target, 'touchstart', 10, 80);
  expect(touch(target, 'touchmove', 180, 85).defaultPrevented).toBe(true);
  expect(document.documentElement.classList.contains('swipe-back-active')).toBe(true);
  touch(target, 'touchend', 180, 85);
  expect(back).toHaveBeenCalledExactlyOnceWith(location.pathname);
  window.dispatchEvent(new Event('pageshow'));
  expect(document.documentElement.classList.contains('swipe-back-active')).toBe(false);
  gesture.unmount();
  touch(target, 'touchstart', 10, 80);
  touch(target, 'touchmove', 180, 85);
  touch(target, 'touchend', 180, 85);
  expect(back).toHaveBeenCalledOnce();
});

test('leaves vertical scrolling, form fields and open dialogs alone', () => {
  const { container, back } = mountGesture();
  const target = container.querySelector('#homeView');
  touch(target, 'touchstart', 10, 80);
  expect(touch(target, 'touchmove', 20, 180).defaultPrevented).toBe(false);
  touch(target, 'touchend', 20, 180);

  const field = container.querySelector('input');
  touch(field, 'touchstart', 10, 80);
  expect(touch(field, 'touchmove', 180, 85).defaultPrevented).toBe(false);
  touch(field, 'touchend', 180, 85);

  container.querySelector('dialog').setAttribute('open', '');
  touch(target, 'touchstart', 10, 80);
  expect(touch(target, 'touchmove', 180, 85).defaultPrevented).toBe(false);
  touch(target, 'touchend', 180, 85);
  expect(back).not.toHaveBeenCalled();
});
