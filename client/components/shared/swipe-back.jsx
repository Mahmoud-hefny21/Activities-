// Swipe back for phones and tablets: drag from the left edge and a small arrow follows the finger; let go once it is
// filled to go back (through the same miuGoBack the Back buttons use). The page itself never moves.
import { useLayoutEffect } from 'react';

function connectSwipeBack() {
  const touch = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  if (!touch || !window.miuGoBack || !window.miuCanGoBack) return;
  // iOS Safari (outside the installed app) already has its own native swipe back; adding ours would go back twice.
  const iOS = /iP(hone|ad|od)/.test(navigator.platform) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (iOS && !installed) return;
  const controller = new AbortController();
  const signal = controller.signal;

  const EDGE = 28;             // gesture must start this close to the left edge
  const LOCK = 10;             // movement before deciding horizontal vs vertical
  const FAR = 80;              // letting go past this goes back
  const small = window.matchMedia('(max-width: 1024px)');
  const page = document.body;

  let startX = 0, startY = 0, lastX = 0, lastTime = 0, velocity = 0;
  let state = 'idle';          // idle → pending → dragging

  const arrow = document.createElement('div');
  arrow.className = 'swipe-back-arrow';
  arrow.setAttribute('aria-hidden', 'true');
  arrow.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m15 5-7 7 7 7"/></svg>';
  page.append(arrow);
  const pull = dx => {
    arrow.style.transform = `translate3d(${Math.min(dx, FAR) * .75}px, 0, 0)`;
    arrow.classList.toggle('is-ready', dx > FAR);
  };
  const reset = () => { state = 'idle'; arrow.style.transform = ''; arrow.classList.remove('is-active', 'is-ready'); };

  // Never take over a gesture meant for something else.
  const blocked = (target) => {
    if (document.querySelector('dialog[open], .drawer-open, .bottom-bar-menu:not([hidden]), .event-modal:not(.hidden)')) return true;
    if (target.closest('input, textarea, select, [contenteditable="true"], [data-no-swipe-back], .leaflet-container, canvas, video')) return true;
    // Horizontal scrollers (chips, carousels, galleries) keep their own swipe; cheap checks first.
    for (let el = target; el && el !== page; el = el.parentElement) {
      if (el.scrollWidth > el.clientWidth + 1 && el.scrollLeft > 0 && /(auto|scroll)/.test(getComputedStyle(el).overflowX)) return true;
    }
    return false;
  };

  document.addEventListener('touchstart', (event) => {
    if (state !== 'idle' || event.touches.length !== 1 || !small.matches) return;
    const point = event.touches[0];
    if (point.clientX > EDGE || !window.miuCanGoBack() || blocked(event.target)) return;
    startX = lastX = point.clientX; startY = point.clientY; lastTime = event.timeStamp; velocity = 0;
    state = 'pending';
  }, { passive: true, signal });

  document.addEventListener('touchmove', (event) => {
    if (state === 'idle') return;
    const point = event.touches[0], dx = point.clientX - startX, dy = point.clientY - startY;
    if (state === 'pending') {
      if (Math.abs(dx) < LOCK && Math.abs(dy) < LOCK) return;
      // Mostly vertical, or moving left: this is a scroll, leave it alone.
      if (Math.abs(dy) > Math.abs(dx) || dx <= 0) { state = 'idle'; return; }
      state = 'dragging';
      arrow.style.top = `${startY}px`;
      arrow.classList.add('is-active');
    }
    event.preventDefault();
    const now = event.timeStamp;
    if (now > lastTime) velocity = (point.clientX - lastX) / (now - lastTime);
    lastX = point.clientX; lastTime = now;
    pull(Math.max(0, dx));
  }, { passive: false, signal });

  document.addEventListener('touchend', () => {
    const dx = lastX - startX;
    const goBack = state === 'dragging' && (dx > FAR || (velocity > 0.5 && dx > 40));
    reset();
    if (goBack) window.miuGoBack(location.pathname);
  }, { passive: true, signal });
  document.addEventListener('touchcancel', reset, { passive: true, signal });

  return () => {
    controller.abort();
    arrow.remove();
  };
}

export function SwipeBack() {
  useLayoutEffect(connectSwipeBack, []);
  return null;
}
