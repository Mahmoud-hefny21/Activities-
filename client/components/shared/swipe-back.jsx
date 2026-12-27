// iPhone-style swipe back for phones and tablets: drag from the left edge and the page follows the finger, with the page
// before it underneath; let go past the threshold to go back (through the same miuGoBack the Back buttons use).
// What moves is the browser's own picture of the page (a view transition), so nothing on the page is touched.
// Without view transitions, or without a copy of that page, the gesture still goes back, only without the movement.
import { useLayoutEffect } from 'react';

// How each page looked when it was left, for this tab only. A page only its owner sees (a dashboard, a student's forms)
// is kept with the account it belongs to: it is shown to that account alone and dropped at sign-out (layout.js).
// `by` is who was signed in when it was left: the header shows it, so a page left before signing in is not shown after.
const KEPT = 'miu:swipe-pages';
const PUBLIC = /^\/(?:index\.html|clubs\/?|pages\/(?:miu-hub|feed|events|event|sponsors|booths|help|privacy-policy)\.html)?$/;
const NEVER = /(?:login|sign-in)/i;
const address = () => location.pathname + location.search + location.hash;
const account = () => window.__miuAccountSession?.email || '';
const keptPages = () => {
  try {
    return JSON.parse(sessionStorage.getItem(KEPT)) || [];
  } catch {
    return [];
  }
};
const keptPage = () => {
  const url = window.miuPreviousPage?.();
  return url ? keptPages().find(page => page.url === url && page.by === account()) : undefined;
};
function keepPage(url = address()) {
  const own = !PUBLIC.test(location.pathname) || document.querySelector('.view.active:not(#homeView, #clubView)');
  const who = own ? account() : '';
  if (NEVER.test(location.pathname) || (own && !who) || document.querySelector('.swipe-back-under.is-shown')) return;
  const body = document.body.cloneNode(true);
  body
    .querySelectorAll('script, noscript, iframe, dialog, .view:not(.active), .swipe-back-under, .nav-profile-dropdown')
    .forEach(node => node.remove());
  body.querySelectorAll('input[type="password"], input[type="hidden"]').forEach(input => input.removeAttribute('value'));
  // The fitted logos are large pictures inside the style; the plain file is enough here.
  body.querySelectorAll('img').forEach(img => {
    img.style.removeProperty('content');
    img.dataset.logoReady = '';
  });
  const page = {
    url,
    who,
    by: account(),
    y: window.scrollY,
    height: document.documentElement.scrollHeight,
    root: document.documentElement.className.replace(/\bsite-startup-\w+/g, ''),
    head: [...document.querySelectorAll('link[rel="stylesheet"], style')].map(node => node.outerHTML).join(''),
    body: body.outerHTML
  };
  // The storage is small: when it is full the oldest pages go first.
  for (let pages = [...keptPages().filter(kept => kept.url !== url), page].slice(-8); pages.length; pages = pages.slice(1)) {
    try {
      sessionStorage.setItem(KEPT, JSON.stringify(pages));
      return;
    } catch {
      /* Try with one page less. */
    }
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
  view.write(
    `<!DOCTYPE html><html><head>${page.head}<style>*,*::before,*::after{transition:none!important;animation-delay:0s!important;animation-duration:0s!important}</style></head>${page.body}</html>`
  );
  view.close();
  view.documentElement.className = page.root;
  view.documentElement.dataset.theme = document.documentElement.dataset.theme || '';
  const place = () => under.contentWindow?.scrollTo({ top: page.y, behavior: 'instant' });
  place();
  // On the frame, not inside it: nothing may run in there.
  under.addEventListener('load', place);
  return under;
}

// A page that loads again after the swipe opens where it was left, like the copy that was just shown (site-loading.js).
const RETURN = 'miu:swipe-return';

function connectSwipeBack() {
  const touch = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  if (!touch || !window.miuGoBack || !window.miuCanGoBack) return;
  // The iPhone and iPad have a swipe back of their own, in the browser and in the installed app: with this one too, one swipe
  // would go back two pages. Every step inside a page has its history entry (layout.js), so theirs goes back one step.
  if (/iP(hone|ad|od)/.test(navigator.platform) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return;
  const controller = new AbortController();
  const signal = controller.signal;

  const EDGE = 28; // from here the picture is taken at the first touch
  const LOCK = 10; // movement before deciding horizontal vs vertical
  const small = window.matchMedia('(max-width: 1024px)');
  const page = document.body;
  const root = document.documentElement;
  // One gesture only: Chrome's own swipe back would show its dimmed picture instead of this one. It starts anywhere on the
  // page, so this one does too (Android keeps the edge for itself).
  root.classList.add('swipe-back-ready');
  if (NEVER.test(location.pathname)) return () => root.classList.remove('swipe-back-ready'); // No going back from a sign-in page.

  let startX = 0,
    startY = 0,
    lastX = 0,
    lastTime = 0,
    velocity = 0,
    width = 1;
  let state = 'idle'; // idle → pending → dragging → settling
  let under = null,
    transition = null,
    motions = [],
    progress = 0;
  let behind = 0,
    readyAt = 0; // the browser needs a moment for its picture: the page then catches up with the finger

  const move = part => {
    progress = part;
    motions.forEach(motion => {
      motion.currentTime = part * 1000;
    });
  };
  const CATCH_UP = 160;
  const follow = () => {
    if (state !== 'dragging') return;
    const wanted = Math.max(0, Math.min(1, (lastX - startX) / width));
    if (!motions.length) {
      behind = wanted;
      return;
    }
    const left = Math.max(0, 1 - (performance.now() - readyAt) / CATCH_UP);
    move(Math.max(0, wanted - behind * left ** 2));
    if (left) requestAnimationFrame(follow);
  };
  const begin = () => {
    if (!under) return;
    root.classList.add('swipe-back-active');
    transition = document.startViewTransition(() => {
      under.classList.add('is-shown');
    });
    const current = transition;
    current.ready
      .then(() => {
        if (transition !== current) return;
        const slide = (name, from, to) => {
          const motion = root.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }], {
            duration: 1000,
            fill: 'both',
            pseudoElement: `::view-transition-${name}(root)`
          });
          motion.pause();
          return motion;
        };
        motions = [slide('old', 0, width), slide('new', width * -0.25, 0)];
        move(0);
        readyAt = performance.now();
        requestAnimationFrame(follow);
      })
      .catch(() => {});
    current.finished.catch(() => {});
  };
  const showLive = () => {
    transition?.skipTransition();
    transition = null;
    motions.forEach(motion => motion.cancel());
    motions = [];
    progress = 0;
    root.classList.remove('swipe-back-active');
  };
  // The copy is made while the page rests, so the first touch does not wait for it.
  let ready = null,
    preparing = 0;
  const wanted = () => `${keptPage()?.url} ${root.dataset.theme || ''}`;
  const prepare = () => {
    window.clearTimeout(preparing);
    if (!document.startViewTransition || signal.aborted) return;
    preparing = window.setTimeout(
      () =>
        (window.requestIdleCallback || window.setTimeout)(() => {
          if (state !== 'idle' || signal.aborted || !small.matches || !window.miuCanGoBack()) return;
          const name = wanted();
          if (ready?.name === name && ready.frame.isConnected) return;
          ready?.frame.remove();
          const frame = pageUnder();
          ready = frame && { frame, name };
        }),
      700
    );
  };
  const takeReady = () => {
    const made = ready?.name === wanted() && ready.frame.isConnected ? ready.frame : null;
    if (!made) ready?.frame.remove();
    ready = null;
    return made || pageUnder();
  };
  const reset = () => {
    under?.remove();
    under = null;
    showLive();
    state = 'idle';
    prepare();
  };
  const settle = (to, done) => {
    if (!transition) {
      done();
      return;
    }
    const from = progress,
      start = performance.now(),
      duration = 120 + 160 * Math.abs(to - from);
    const step = () => {
      if (signal.aborted) return;
      const part = Math.min(1, Math.max(0, (performance.now() - start) / duration));
      move(from + (to - from) * (1 - (1 - part) ** 3));
      if (part < 1) requestAnimationFrame(step);
      else done();
    };
    requestAnimationFrame(step);
  };
  // The page was already shown by the copy, so its own fade-in must not play again.
  const finishEntrance = () =>
    document.getAnimations?.().forEach(motion => {
      if (motion.effect?.target !== root && Number.isFinite(motion.effect?.getComputedTiming().endTime)) motion.finish();
    });
  // The still copy stays on top until the real page is there.
  const leave = () => {
    const step = history.state?.miuStep;
    const inPage = step || window.miuInnerView || window.miuDashboardCanGoBack?.() || window.miuViewCanGoBack?.();
    const kept = under && keptPage();
    const arrived = () => {
      const settleAt = kept && window.siteStartup?.settleAt;
      // The bottom bar follows the page before the copy goes (bottom-bar.jsx).
      const show = () => {
        window.dispatchEvent(new Event('miu:swipe-arrived'));
        reset();
      };
      if (settleAt)
        settleAt(kept, () => {
          finishEntrance();
          show();
        });
      else requestAnimationFrame(() => requestAnimationFrame(show));
    };
    if (under) under.classList.add('is-shown');
    showLive();
    if (inPage) {
      // layout.js undoes the step when the browser is on the entry before it.
      if (step) window.addEventListener('popstate', arrived, { once: true, signal });
      window.miuGoBack(location.pathname);
      if (!step) arrived();
      return;
    }
    if (kept)
      window.addEventListener(
        'pagehide',
        () => sessionStorage.setItem(RETURN, JSON.stringify({ url: kept.url, y: kept.y, height: kept.height })),
        { once: true, signal }
      );
    const timer = window.setTimeout(reset, 4000);
    window.addEventListener(
      root.hasAttribute('data-spa') ? 'miu:route-change' : 'popstate',
      () => {
        window.clearTimeout(timer);
        arrived();
      },
      { once: true, signal }
    );
    window.miuGoBack(location.pathname);
  };

  // Never take over a gesture meant for something else.
  const blocked = target => {
    // A dashboard section can be an open <dialog> inside the page (.committee-inline-panel): that is a section, not a popup.
    if (
      document.querySelector(
        'dialog[open]:not(.committee-inline-panel), .drawer-open, .bottom-bar-menu:not([hidden]), .event-modal:not(.hidden)'
      )
    )
      return true;
    // A field being typed in keeps the finger for its text. Over any other field this swipe must answer, or the browser's own
    // one does and leaves the whole page (a touch near a field also counts as on it).
    const field = target.closest('input, textarea, select');
    if (field && (field === document.activeElement || field.type === 'range')) return true;
    if (target.closest('[contenteditable="true"], [data-no-swipe-back], .leaflet-container, canvas, video')) return true;
    // Horizontal scrollers (chips, carousels, galleries) keep their own swipe, and so does a slider that moves with the finger.
    for (let el = target; el && el !== page; el = el.parentElement) {
      if (/^(none|pan-y|pan-up|pan-down)/.test(getComputedStyle(el).touchAction)) return true;
      if (el.scrollWidth > el.clientWidth + 1 && el.scrollLeft > 0 && /(auto|scroll)/.test(getComputedStyle(el).overflowX)) return true;
    }
    return false;
  };

  document.addEventListener(
    'touchstart',
    event => {
      if (state !== 'idle' || event.touches.length !== 1 || !small.matches) return;
      const point = event.touches[0];
      if (!window.miuCanGoBack() || blocked(event.target)) return;
      startX = lastX = point.clientX;
      startY = point.clientY;
      lastTime = event.timeStamp;
      velocity = 0;
      width = window.innerWidth;
      state = 'pending';
      if (document.startViewTransition && startX <= EDGE) under = takeReady();
    },
    { passive: true, signal }
  );

  document.addEventListener(
    'touchmove',
    event => {
      if (state !== 'pending' && state !== 'dragging') return;
      // A second finger, or a part of the page that moves with the finger itself.
      if (state === 'pending' && (event.touches.length > 1 || event.defaultPrevented)) {
        reset();
        return;
      }
      const point = event.touches[0],
        dx = point.clientX - startX,
        dy = point.clientY - startY;
      if (state === 'pending') {
        if (Math.abs(dx) < LOCK && Math.abs(dy) < LOCK) return;
        // Mostly vertical, or moving left: this is a scroll, leave it alone.
        if (Math.abs(dy) > Math.abs(dx) || dx <= 0) {
          reset();
          return;
        }
        // The page already scrolls: the browser no longer lets go of this touch.
        if (!event.cancelable) {
          reset();
          return;
        }
        if (document.startViewTransition) under ||= takeReady();
        state = 'dragging';
        begin();
      }
      if (event.cancelable) event.preventDefault();
      const now = event.timeStamp;
      if (now > lastTime) velocity = (point.clientX - lastX) / (now - lastTime);
      lastX = point.clientX;
      lastTime = now;
      follow();
    },
    { passive: false, signal }
  );

  const release = cancelled => {
    if (state === 'pending') {
      reset();
      return;
    }
    if (state !== 'dragging') return;
    const dx = lastX - startX;
    state = 'settling';
    if (!cancelled && (dx > width * 0.35 || (velocity > 0.5 && dx > 40))) settle(1, leave);
    else settle(0, reset);
  };
  document.addEventListener('touchend', () => release(false), { passive: true, signal });
  document.addEventListener('touchcancel', () => release(true), { passive: true, signal });
  // Every page is kept as it is left: a page load here, a change inside the app (client/app/main.jsx), a club opened from
  // the list (home-navigation.jsx) or another section of a dashboard (dashboard-navigation.js) through miuKeepPage.
  if (document.startViewTransition) {
    let here = location.pathname;
    window.addEventListener(
      'miu:route-change',
      () => {
        here = location.pathname;
        prepare();
      },
      { signal }
    );
    prepare();
    window.miuKeepPage = url => {
      // After the browser's own Back the address is already the other page's.
      if (!small.matches || (root.hasAttribute('data-spa') && here !== location.pathname)) return;
      window.dispatchEvent(new CustomEvent('miu:menu-open', { detail: 'leaving' })); // Open menus are not part of the picture.
      try {
        keepPage(url);
      } catch {
        /* Only the picture under a swipe is lost. */
      }
      prepare();
    };
    window.addEventListener('pagehide', () => window.miuKeepPage?.(), { signal });
    signal.addEventListener('abort', () => {
      delete window.miuKeepPage;
    });
  }
  // Coming back with the browser cache must never show the still copy.
  window.addEventListener(
    'pageshow',
    event => {
      if (event.persisted) reset();
    },
    { signal }
  );

  return () => {
    controller.abort();
    root.classList.remove('swipe-back-ready');
    window.clearTimeout(preparing);
    ready?.frame.remove();
    reset();
  };
}

export function SwipeBack() {
  useLayoutEffect(connectSwipeBack, []);
  return null;
}
