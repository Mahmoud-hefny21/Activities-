// iPhone-style swipe back for phones and tablets: drag from the left edge and the page follows the finger, with the page
// before it underneath; let go past the threshold to go back (through the same miuGoBack the Back buttons use).
// What moves is the browser's own picture of the page (a view transition), so nothing on the page is touched.
// Without view transitions, or without a copy of that page, the gesture still goes back, only without the movement.
import { useLayoutEffect } from 'react';

// How each page looked when it was left, for this tab only. A page only its owner sees (a dashboard, a student's forms)
// is kept with the account it belongs to: it is shown to that account alone and dropped at sign-out (layout.js).
const KEPT = 'miu:swipe-pages';
const PUBLIC = /^\/(?:index\.html|clubs\/?|pages\/(?:miu-hub|feed|events|event|sponsors|booths|help|privacy-policy)\.html)?$/;
const NEVER = /(?:login|sign-in|reset-password|forgot-password)/i;
const address = () => location.pathname + location.search + location.hash;
const account = () => window.__miuAccountSession?.email || '';
const keptPages = () => { try { return JSON.parse(sessionStorage.getItem(KEPT)) || []; } catch { return []; } };
const keptPage = () => {
  const url = window.miuPreviousPage?.();
  return url ? keptPages().find(page => page.url === url && (!page.who || page.who === account())) : undefined;
};
function keepPage(url = address()) {
  const own = !PUBLIC.test(location.pathname) || document.querySelector('.view.active:not(#homeView, #clubView)');
  const who = own ? account() : '';
  if (NEVER.test(location.pathname) || (own && !who) || document.querySelector('.swipe-back-under.is-shown')) return;
  const body = document.body.cloneNode(true);
  body.querySelectorAll('script, noscript, iframe, dialog, .view:not(.active), .swipe-back-under, .nav-profile-dropdown').forEach(node => node.remove());
  body.querySelectorAll('input[type="password"], input[type="hidden"]').forEach(input => input.removeAttribute('value'));
  // The fitted logos are large pictures inside the style; the plain file is enough here.
  body.querySelectorAll('img').forEach(img => { img.style.removeProperty('content'); img.dataset.logoReady = ''; });
  const page = {
    url, who, y: window.scrollY, root: document.documentElement.className.replace(/\bsite-startup-\w+/g, ''),
    head: [...document.querySelectorAll('link[rel="stylesheet"], style')].map(node => node.outerHTML).join(''), body: body.outerHTML
  };
  // The storage is small: when it is full the oldest pages go first.
  for (let pages = [...keptPages().filter(kept => kept.url !== url), page].slice(-8); pages.length; pages = pages.slice(1)) {
    try { sessionStorage.setItem(KEPT, JSON.stringify(pages)); return; } catch { /* Try with one page less. */ }
  }
}

// The page underneath: a still copy in a frame of its own (its own stylesheets, no scripts).
function pageUnder() {
  const page = keptPage();
  if (!page) return null;
  const under = document.createElement('iframe');
  under.className = 'swipe-back-under';
  under.setAttribute('aria-hidden', 'true');
  under.setAttribute('sandbox', 'allow-same-origin');
  under.tabIndex = -1;
  document.body.append(under);
  const view = under.contentDocument;
  view.open();
  view.write(`<!DOCTYPE html><html><head>${page.head}</head>${page.body}</html>`);
  view.close();
  view.documentElement.className = page.root;
  view.documentElement.dataset.theme = document.documentElement.dataset.theme || '';
  const place = () => under.contentWindow?.scrollTo({ top: page.y, behavior: 'instant' });
  place();
  under.contentWindow.addEventListener('load', place);
  return under;
}

// A page that loads again after the swipe opens where it was left, like the copy that was just shown.
const RETURN = 'miu:swipe-return';
function returnToPlace(signal) {
  let place = null;
  try { place = JSON.parse(sessionStorage.getItem(RETURN)); sessionStorage.removeItem(RETURN); } catch { /* Storage is optional. */ }
  if (!place?.y || place.url !== address()) return;
  const until = performance.now() + 1500;
  let touched = false;
  document.addEventListener('touchstart', () => { touched = true; }, { once: true, passive: true, signal });
  const settle = () => {
    if (signal.aborted || touched) return;
    if (document.documentElement.scrollHeight >= place.y + window.innerHeight) window.scrollTo({ top: place.y, behavior: 'instant' });
    else if (performance.now() < until) requestAnimationFrame(settle);
  };
  requestAnimationFrame(settle);
}

function connectSwipeBack() {
  const touch = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  if (!touch || !window.miuGoBack || !window.miuCanGoBack) return;
  // iOS Safari (outside the installed app) already has its own native swipe back; adding ours would go back twice.
  const iOS = /iP(hone|ad|od)/.test(navigator.platform) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (iOS && !installed) return;
  const controller = new AbortController();
  const signal = controller.signal;

  returnToPlace(signal);

  const EDGE = 28;             // gesture must start this close to the left edge
  const LOCK = 10;             // movement before deciding horizontal vs vertical
  const small = window.matchMedia('(max-width: 1024px)');
  const page = document.body;
  const root = document.documentElement;

  let startX = 0, startY = 0, lastX = 0, lastTime = 0, velocity = 0, width = 1;
  let state = 'idle';          // idle → pending → dragging → settling
  let under = null, transition = null, motions = [], progress = 0;

  const move = part => { progress = part; motions.forEach(motion => { motion.currentTime = part * 1000; }); };
  const begin = () => {
    if (!under) return;
    root.classList.add('swipe-back-active');
    transition = document.startViewTransition(() => { under.classList.add('is-shown'); });
    const current = transition;
    current.ready.then(() => {
      if (transition !== current) return;
      const slide = (name, from, to) => {
        const motion = root.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }], { duration: 1000, fill: 'both', pseudoElement: `::view-transition-${name}(root)` });
        motion.pause();
        return motion;
      };
      motions = [slide('old', 0, width), slide('new', width * -.25, 0)];
      move(progress);
    }).catch(() => {});
    current.finished.catch(() => {});
  };
  const showLive = () => { motions = []; progress = 0; transition?.skipTransition(); transition = null; root.classList.remove('swipe-back-active'); };
  const reset = () => { under?.remove(); under = null; showLive(); state = 'idle'; };
  const settle = (to, done) => {
    if (!transition) { done(); return; }
    const from = progress, start = performance.now(), duration = 120 + 160 * Math.abs(to - from);
    const step = () => {
      if (signal.aborted) return;
      const part = Math.min(1, Math.max(0, (performance.now() - start) / duration));
      move(from + (to - from) * (1 - (1 - part) ** 3));
      if (part < 1) requestAnimationFrame(step); else done();
    };
    requestAnimationFrame(step);
  };
  // The still copy stays on top until the real page is there.
  const leave = () => {
    const inPage = window.miuDashboardCanGoBack?.() || window.miuViewCanGoBack?.();
    const arrived = () => requestAnimationFrame(() => requestAnimationFrame(reset));
    if (under) under.classList.add('is-shown');
    showLive();
    if (inPage) { window.miuGoBack(location.pathname); arrived(); return; }
    const kept = keptPage();
    if (kept) window.addEventListener('pagehide', () => sessionStorage.setItem(RETURN, JSON.stringify({ url: kept.url, y: kept.y })), { once: true, signal });
    const timer = window.setTimeout(reset, 4000);
    window.addEventListener(root.hasAttribute('data-spa') ? 'miu:route-change' : 'popstate', () => { window.clearTimeout(timer); arrived(); }, { once: true, signal });
    window.miuGoBack(location.pathname);
  };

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
    width = window.innerWidth; state = 'pending';
    if (document.startViewTransition) under = pageUnder();
  }, { passive: true, signal });

  document.addEventListener('touchmove', (event) => {
    if (state !== 'pending' && state !== 'dragging') return;
    const point = event.touches[0], dx = point.clientX - startX, dy = point.clientY - startY;
    if (state === 'pending') {
      if (Math.abs(dx) < LOCK && Math.abs(dy) < LOCK) return;
      // Mostly vertical, or moving left: this is a scroll, leave it alone.
      if (Math.abs(dy) > Math.abs(dx) || dx <= 0) { reset(); return; }
      state = 'dragging'; begin();
    }
    event.preventDefault();
    const now = event.timeStamp;
    if (now > lastTime) velocity = (point.clientX - lastX) / (now - lastTime);
    lastX = point.clientX; lastTime = now;
    move(Math.max(0, Math.min(1, dx / width)));
  }, { passive: false, signal });

  const release = cancelled => {
    if (state === 'pending') { reset(); return; }
    if (state !== 'dragging') return;
    const dx = lastX - startX;
    state = 'settling';
    if (!cancelled && (dx > width * .35 || (velocity > 0.5 && dx > 40))) settle(1, leave);
    else settle(0, reset);
  };
  document.addEventListener('touchend', () => release(false), { passive: true, signal });
  document.addEventListener('touchcancel', () => release(true), { passive: true, signal });
  // Every page is kept as it is left: a page load here, a change inside the app (client/app/main.jsx), a club opened from
  // the list (home-navigation.jsx) or another section of a dashboard (dashboard-navigation.js) through miuKeepPage.
  if (document.startViewTransition) {
    let here = location.pathname;
    window.addEventListener('miu:route-change', () => { here = location.pathname; }, { signal });
    window.miuKeepPage = url => {
      // After the browser's own Back the address is already the other page's.
      if (!small.matches || (root.hasAttribute('data-spa') && here !== location.pathname)) return;
      try { keepPage(url); } catch { /* Only the picture under a swipe is lost. */ }
    };
    window.addEventListener('pagehide', () => window.miuKeepPage?.(), { signal });
    signal.addEventListener('abort', () => { delete window.miuKeepPage; });
  }
  // Coming back with the browser cache must never show the still copy.
  window.addEventListener('pageshow', event => { if (event.persisted) reset(); }, { signal });

  return () => {
    controller.abort();
    reset();
  };
}

export function SwipeBack() {
  useLayoutEffect(connectSwipeBack, []);
  return null;
}
