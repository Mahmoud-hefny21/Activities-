(() => {
  const prompts = [];
  const promptKeys = new Set();
  const promptSessionKey = 'miu:startup-prompt-shown';
  let startupPromptShown = false;
  try {
    startupPromptShown = sessionStorage.getItem(promptSessionKey) === '1';
  } catch {}
  let promptTimer;
  // Never restarted while it waits: the home page changes all the time, and a restarted timer would never end.
  const schedulePrompt = () => {
    if (!prompts.length) return;
    promptTimer ||= setTimeout(() => {
      promptTimer = 0;
      openNextPrompt();
    }, 350);
  };
  const openNextPrompt = () => {
    if (
      !prompts.length ||
      document.visibilityState !== 'visible' ||
      document.documentElement.classList.contains('site-startup-pending') ||
      document.querySelector('dialog[open], .modal:not(.hidden), .calendar-modal:not(.hidden), .modal.show, .modal.is-open')
    )
      return;
    const next = prompts.shift();
    if ((!next.requested && startupPromptShown) || (next.eligible && !next.eligible())) {
      promptKeys.delete(next.key);
      schedulePrompt();
      return;
    }
    next.dialog.addEventListener(
      'close',
      () => {
        promptKeys.delete(next.key);
        schedulePrompt();
      },
      { once: true }
    );
    // A prompt that opened by itself is not work in progress: it must not hold back a role change.
    if (!next.requested) next.dialog.dataset.startupPrompt = '';
    next.dialog.showModal();
    window.dispatchEvent(new CustomEvent('miu:startup-prompt-open', { detail: { key: next.key, dialog: next.dialog } }));
    startupPromptShown = true;
    try {
      sessionStorage.setItem(promptSessionKey, '1');
    } catch {}
    next.onOpen?.();
  };
  window.queueSitePrompt = (key, dialog, { eligible, onOpen, requested = false } = {}) => {
    if ((!requested && startupPromptShown) || promptKeys.has(key) || dialog.open) return;
    promptKeys.add(key);
    const prompt = { key, dialog, eligible, onOpen, requested };
    if (requested) prompts.unshift(prompt);
    else prompts.push(prompt);
    schedulePrompt();
  };
  new MutationObserver(schedulePrompt).observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['open', 'class', 'hidden']
  });
  document.addEventListener('visibilitychange', schedulePrompt);
  document.addEventListener('close', schedulePrompt, true);

  const root = document.documentElement;
  // New documents and fresh in-page views always start at the top. Handle
  // Back/Forward separately so the browser can restore its own saved position.
  if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
  let scrollResetFrame = 0;
  window.resetPageScroll = () => {
    window.cancelAnimationFrame(scrollResetFrame);
    // Override the site's smooth scrolling when opening a page or app view.
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    scrollResetFrame = window.requestAnimationFrame(() => {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    });
  };
  const navigationEntry = performance.getEntriesByType('navigation')[0];
  const isHistoryTraversal = navigationEntry?.type === 'back_forward';
  // A swipe back that loads its page again (client/components/shared/swipe-back.jsx) left where that page was.
  let returnPlace = null;
  try {
    returnPlace = JSON.parse(sessionStorage.getItem('miu:swipe-return'));
    sessionStorage.removeItem('miu:swipe-return');
    if (returnPlace?.url !== location.pathname + location.search + location.hash) returnPlace = null;
  } catch {
    /* Storage is optional. */
  }
  const hasPageAnchor = Boolean(location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1))));
  // Fresh loads and reloads always start cleanly at the top (never jumping to the bottom).
  // Browser Back/Forward and #anchor links keep their target position.
  if (!isHistoryTraversal && !hasPageAnchor && !returnPlace) {
    window.resetPageScroll();
    window.addEventListener(
      'pageshow',
      event => {
        if (!event.persisted) window.resetPageScroll();
      },
      { once: true }
    );
  }
  // "Am I signed in?" is asked again when the server could not answer for a moment (a restart, the database reconnecting):
  // every page reads a failed answer as signed out and would ask for a new sign-in.
  const SESSION_CHECK = /^\/api\/(?:site\/account-session|student-auth\/(?:session|profile)|club-auth\/session)$/;
  // Several parts of one page ask for the same thing while it opens. One good answer serves all of them:
  // for a second while it opens, later only while it is on its way;
  // whatever is sent (a save, a sign-out) makes the next question go to the server again.
  const realFetch = window.fetch.bind(window),
    asked = new Map();
  // Many places show an error's words to the person. Without a connection the browser says "Failed to fetch", and an error
  // page from the hosting is HTML, not the site's answer ("Unexpected token '<'"): both become a plain sentence.
  const networkFetch = async (input, init) => {
    let response;
    try {
      response = await realFetch(input, init);
    } catch (error) {
      throw error?.name === 'TypeError' ? new TypeError('Could not connect. Check your internet and try again.', { cause: error }) : error;
    }
    const page =
      response.status >= 400 &&
      /\/api\//.test(response.url || input?.url || input) &&
      /^text\//.test(response.headers?.get?.('Content-Type') || '');
    return page
      ? new Response(JSON.stringify({ message: 'The website did not answer. Try again.' }), {
          status: response.status,
          headers: { 'Content-Type': 'application/json' }
        })
      : response;
  };
  const browserFetch = (input, init) => {
    if ((init?.method || input.method || 'GET').toUpperCase() !== 'GET') {
      asked.clear();
      return networkFetch(input, init).finally(() => asked.clear());
    }
    if (typeof input !== 'string' || !input.startsWith('/api/') || input.includes('stream') || init?.signal || init?.headers)
      return networkFetch(input, init);
    if (!asked.has(input)) {
      const answer = networkFetch(input, init),
        forget = () => {
          if (asked.get(input) === answer) asked.delete(input);
        };
      asked.set(input, answer);
      answer.then(response => (response.ok && performance.now() < 8000 ? setTimeout(forget, 1000) : forget()), forget);
    }
    return asked.get(input).then(response => response.clone());
  };
  const nativeFetch = async (input, init) => {
    let check = false;
    try {
      const url = new URL(input instanceof Request ? input.url : input, window.location.href);
      check =
        url.origin === window.location.origin &&
        SESSION_CHECK.test(url.pathname) &&
        (init?.method || input.method || 'GET').toUpperCase() === 'GET';
    } catch {
      /* The browser reports a wrong address itself. */
    }
    for (const delay of check ? [700, 1500, 3000] : []) {
      try {
        const response = await browserFetch(input, init);
        if (response.status < 500) return response;
      } catch (error) {
        if (error.name === 'AbortError' || window.navigator?.onLine === false) throw error;
      }
      await new Promise(resolve => setTimeout(resolve, delay));
    }
    return browserFetch(input, init);
  };
  let pendingRequests = 0;
  let domReady = document.readyState !== 'loading';
  let revealTimer = 0;
  let startupReleaseTimer = 0;
  let startupDeadlineTimer = 0;
  let indicator = null;
  let startupRing = null;
  let startupCover = null;
  let startupReleased = false;
  const afterStartupQueue = [];
  let activeAfterStartupTasks = 0;
  const MAX_BACKGROUND_TASKS = 4;

  // Safari's engine cannot hold the old page (foundation.css): there the new one shows as soon as it is built.
  const cannotHold = Boolean(window.CSS?.supports?.('-webkit-hyphens', 'none'));
  // Not in a stylesheet: Chrome sometimes shows the page before it has read this there, drops the change and reports an error.
  if (!cannotHold && document.adoptedStyleSheets) {
    const holds = new CSSStyleSheet();
    holds.replaceSync('@view-transition { navigation: auto; }');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, holds];
    void window.getComputedStyle(root).opacity; // read now
  }

  root.classList.add('site-startup-pending');
  // Coming from another page of the site, or with Back: nothing is painted until the new page is ready, so the browser keeps the
  // old one on the screen and the loading screen does not flash between them. A page that is slow still shows it.
  if (
    returnPlace ||
    isHistoryTraversal ||
    (navigationEntry?.type !== 'reload' && String(document.referrer || '').startsWith(window.location.origin + '/'))
  ) {
    root.classList.add('site-startup-quiet');
    window.setTimeout(() => root.classList.remove('site-startup-quiet'), returnPlace ? 2600 : 600);
  }

  function releaseStartupScreen() {
    if (startupReleased) return;
    startupReleased = true;
    window.clearTimeout(startupReleaseTimer);
    window.clearTimeout(startupDeadlineTimer);
    root.classList.remove('site-startup-pending');
    root.classList.remove('site-startup-quiet');
    startupCover?.remove();
    startupCover = null;
    runNextAfterStartupTask();
  }

  function scheduleAfterStartup(task) {
    if (typeof task !== 'function') return;
    afterStartupQueue.push(task);
    if (startupReleased) runNextAfterStartupTask();
  }

  function runNextAfterStartupTask() {
    if (!startupReleased || activeAfterStartupTasks >= MAX_BACKGROUND_TASKS || !afterStartupQueue.length) return;
    activeAfterStartupTasks += 1;
    const task = afterStartupQueue.shift();
    const run = async () => {
      try {
        await task();
      } catch (error) {
        console.warn('Background page data could not be preloaded.', error);
      }
      activeAfterStartupTasks = Math.max(0, activeAfterStartupTasks - 1);
      if (afterStartupQueue.length) window.setTimeout(runNextAfterStartupTask, 80);
    };
    if ('requestIdleCallback' in window) window.requestIdleCallback(() => run(), { timeout: 900 });
    else window.setTimeout(run, 120);
    if (afterStartupQueue.length && activeAfterStartupTasks < MAX_BACKGROUND_TASKS) window.setTimeout(runNextAfterStartupTask, 80);
  }

  // Puts a page that was just opened again where it was left, and calls done() once its content is there (or time is up,
  // or the person already moves the page). place: { y, height } as it was left.
  function settleAt(place, done, limit = 1500) {
    const end = performance.now() + limit,
      moves = ['touchstart', 'wheel', 'keydown'];
    let steady = 0,
      moved = false;
    const stop = () => {
      moved = true;
    };
    moves.forEach(type => window.addEventListener(type, stop, { capture: true, passive: true }));
    const check = () => {
      const height = root.scrollHeight,
        tall = height >= place.y + window.innerHeight - 1;
      if (tall && !moved && Math.abs(window.scrollY - place.y) > 1) window.scrollTo({ top: place.y, left: 0, behavior: 'instant' });
      steady = tall && height >= (place.height || 0) * 0.9 && !pendingRequests ? steady + 1 : 0;
      if (steady < 3 && !moved && performance.now() < end) {
        window.setTimeout(check, 30);
        return;
      }
      moves.forEach(type => window.removeEventListener(type, stop, { capture: true }));
      done?.();
    };
    check();
  }

  let settlingReturn = false;
  function releaseWhenReady() {
    if (returnPlace && !startupReleased) {
      if (domReady && !settlingReturn) {
        settlingReturn = true;
        settleAt(returnPlace, releaseStartupScreen, 2200);
      }
      return;
    }
    window.clearTimeout(startupReleaseTimer);
    if (!domReady || startupReleased) return;
    // Reveal the page after its first paint; API work continues behind it and
    // is reported by the small loading indicator instead of blocking the view.
    // A refresh shows the page once, with its data: it waits for the requests, until the deadline below.
    startupReleaseTimer = window.setTimeout(() => {
      if (navigationEntry?.type === 'reload' && pendingRequests) return;
      window.requestAnimationFrame(() =>
        window.requestAnimationFrame(() => {
          if (domReady) releaseStartupScreen();
        })
      );
    }, 40);
  }

  function armStartupDeadline() {
    if (startupReleased || startupDeadlineTimer) return;
    // Data can continue loading with the small indicator. Never block the
    // whole document indefinitely on a slow or stalled API.
    startupDeadlineTimer = window.setTimeout(releaseStartupScreen, returnPlace ? 2500 : 1500);
  }

  document.addEventListener(
    'DOMContentLoaded',
    () => {
      domReady = true;
      if (cannotHold && root.classList.contains('site-startup-quiet')) {
        releaseStartupScreen();
        if (returnPlace) settleAt(returnPlace, null, 2200);
      }
      ensureIndicators();
      armStartupDeadline();
      releaseWhenReady();
    },
    { once: true }
  );
  if (domReady) {
    armStartupDeadline();
    releaseWhenReady();
  }
  // Authentication views keep their own session gate after the cover releases.

  function requestNeedsIndicator(input) {
    try {
      const source = input instanceof Request ? input.url : input;
      const url = new URL(source, window.location.href);
      if (url.origin !== window.location.origin) return false;
      if (['/components/site-header.html', '/components/site-footer.html'].includes(url.pathname)) return true;
      if (!url.pathname.startsWith('/api/')) return false;
      return !url.pathname.endsWith('/visitor-ping') && !url.pathname.endsWith('/view') && url.pathname !== '/api/pwa/version';
    } catch {
      return false;
    }
  }

  function ensureIndicators() {
    if (!document.body) return false;
    if (!startupReleased && !startupCover) {
      startupCover = document.createElement('div');
      startupCover.className = 'site-startup-cover';
      startupCover.setAttribute('aria-hidden', 'true');
      document.body.append(startupCover);
    }
    if (!startupReleased && !startupRing) {
      startupRing = document.createElement('span');
      startupRing.className = 'site-startup-ring';
      startupRing.setAttribute('aria-hidden', 'true');
      document.body.append(startupRing);
    }
    if (indicator) return true;

    indicator = document.createElement('div');
    indicator.className = 'site-loading-indicator';
    indicator.setAttribute('role', 'status');
    indicator.setAttribute('aria-live', 'polite');
    indicator.innerHTML =
      '<span class="site-loading-mini-logo"><img src="https://res.cloudinary.com/dksecydgj/image/upload/f_auto,q_auto/v1796119905/miu-activities/static/pics/logo-svg.png" alt="" /></span><span>Loading MIU Activities</span>';
    document.body.append(indicator);
    return true;
  }

  function updateIndicators() {
    if (!ensureIndicators()) return;
    indicator.classList.toggle('is-visible', pendingRequests > 0);
  }

  function trackWork(work) {
    pendingRequests += 1;
    window.clearTimeout(revealTimer);
    revealTimer = window.setTimeout(updateIndicators, 160);

    let operation;
    try {
      operation = work();
    } catch (error) {
      operation = Promise.reject(error);
    }
    return Promise.resolve(operation).finally(() => {
      pendingRequests = Math.max(0, pendingRequests - 1);
      window.clearTimeout(revealTimer);
      if (pendingRequests) updateIndicators();
      else if (indicator) indicator.classList.remove('is-visible');
      releaseWhenReady();
    });
  }

  // Pages with asynchronous rendering can hold startup until their whole task
  // completes, rather than only until HTTP headers arrive.
  window.siteStartup = {
    track: task => trackWork(() => task),
    afterStartup: scheduleAfterStartup,
    settleAt,
    watch: task => window.miuLiveData?.watch(task)
  };

  window.fetch = function trackedFetch(input, init) {
    if (init?.siteStartupNonBlocking === true) {
      const { siteStartupNonBlocking: _ignored, ...fetchOptions } = init;
      return nativeFetch(input, fetchOptions);
    }
    if (!requestNeedsIndicator(input)) return nativeFetch(input, init);
    return trackWork(async () => {
      const response = await nativeFetch(input, init);
      // fetch resolves at headers; JSON may still be downloading/parsing.
      // Track consumption without cloning or downloading the payload twice.
      for (const method of ['json', 'text', 'blob', 'arrayBuffer', 'formData']) {
        if (typeof response[method] !== 'function') continue;
        const consume = response[method].bind(response);
        response[method] = (...args) => trackWork(() => consume(...args));
      }
      return response;
    });
  };
})();
