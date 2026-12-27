// Shared page navigation: keep Back separate from the explicit Home links.
(() => {
  // Header and notification UI can initialize at the same time. Share only
  // the in-flight read so each caller keeps the current session semantics.
  window.__miuAccountSessionRequest = () => {
    if (window.__miuAccountSessionRequestPromise) return window.__miuAccountSessionRequestPromise;
    const request = fetch('/api/site/account-session', { cache: 'no-store', siteStartupNonBlocking: true })
      .then(async response => (response.ok ? response.json() : null))
      .then(session => {
        if (session) window.__miuAccountSession = session;
        // Signed out, or another account: the pictures of the last account's pages kept for the swipe back go.
        try {
          const kept = JSON.parse(sessionStorage.getItem('miu:swipe-pages') || '[]'),
            mine = kept.filter(page => !page.who || page.who === session?.email);
          if (mine.length < kept.length) sessionStorage.setItem('miu:swipe-pages', JSON.stringify(mine));
        } catch {
          /* Storage is optional. */
        }
        return session;
      })
      .finally(() => {
        if (window.__miuAccountSessionRequestPromise === request) window.__miuAccountSessionRequestPromise = null;
      });
    window.__miuAccountSessionRequestPromise = request;
    return request;
  };

  window.loadAccountPhoto = async () => {
    const response = await fetch('/api/site/account-photo', { cache: 'no-store' });
    if (response.status === 401) return null;
    if (!response.ok) throw new Error('Could not load your account photo.');
    return response.json();
  };
  let spreadsheets;
  window.downloadFormattedExcel = async (rows, filename, title) => {
    spreadsheets ||= window.MiuSheets
      ? Promise.resolve()
      : new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = '/assets/js/spreadsheet-export.js?v=20261226noselect1';
          script.onload = resolve;
          script.onerror = () => {
            spreadsheets = null;
            reject(new Error('Could not load Excel export. Please retry.'));
          };
          document.head.append(script);
        });
    await spreadsheets;
    const workbook = await window.MiuSheets.newWorkbook();
    window.MiuSheets.formatSheet(workbook, rows, title);
    await window.MiuSheets.save(workbook, filename);
  };
  let qrCodeLibraryPromise = null;
  window.ensureQRCode = () => {
    if (typeof window.QRCode === 'function') return Promise.resolve();
    if (qrCodeLibraryPromise) return qrCodeLibraryPromise;
    qrCodeLibraryPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js';
      script.async = true;
      script.onload = () => (typeof window.QRCode === 'function' ? resolve() : reject(new Error('QR generator did not load.')));
      script.onerror = () => reject(new Error('QR generator could not be reached. Check your connection and try again.'));
      document.head.append(script);
    }).catch(error => {
      qrCodeLibraryPromise = null;
      throw error;
    });
    return qrCodeLibraryPromise;
  };

  const safePrevious = value => {
    if (typeof value !== 'string' || !value.trim()) return '';
    try {
      const url = new URL(value, location.origin);
      // Never send Back to a link that reopens the application form.
      url.searchParams.delete('apply');
      if (url.origin !== location.origin || url.href === location.href || /(?:login|sign-in)/i.test(url.pathname)) return '';
      return url.pathname + url.search + url.hash;
    } catch {
      return '';
    }
  };
  let previous = document.referrer ? safePrevious(document.referrer) : '';
  let navStack = [];
  let returning = ''; // The address Back is opening as a new page, when the browser's history does not have it next.
  try {
    const current = location.pathname + location.search + location.hash;
    const saved = JSON.parse(sessionStorage.getItem('miu:page-navigation') || 'null');
    if (Array.isArray(saved?.stack)) navStack = saved.stack.map(safePrevious).filter(Boolean).slice(-30);
    // Through the sign-in page: Back leads to the page before it, never to the one just left.
    const signIn = /(?:login|sign-in)/i.test(document.referrer.split('?')[0]);
    if (saved?.signedOut) previous = '';
    else if (saved?.returning === current) previous = navStack.at(-1) || '';
    else if (saved?.current === current) previous = safePrevious(saved.previous) || previous;
    // Opened with the browser's Back: the page before this one, never the page just left.
    else if (window.performance?.getEntriesByType?.('navigation')?.[0]?.type === 'back_forward') previous = navStack.at(-1) || previous;
    else if (signIn) previous = navStack.at(-1) || '';
    else previous = previous || (saved?.current ? safePrevious(saved.current) : '');
    if (previous && navStack[navStack.length - 1] !== previous) navStack.push(previous);
    navStack = navStack.slice(-30);
    sessionStorage.setItem('miu:page-navigation', JSON.stringify({ current, previous, stack: navStack }));
  } catch {
    /* Private browsing can disable storage. */
  }
  // In the React app (pages/... that share one page load), a page change is a router navigation:
  // the page left becomes "previous", and Back goes there without reloading.
  let previousIsHistoryEntry = Boolean(document.referrer && safePrevious(document.referrer) === previous);
  window.MiuLayout = window.MiuLayout || {};
  window.MiuLayout.recordNavigation = (from, viaPush) => {
    const current = location.pathname + location.search + location.hash;
    const fromSafe = safePrevious(from);
    if (viaPush && returning !== current) {
      if (fromSafe && navStack[navStack.length - 1] !== fromSafe) navStack.push(fromSafe);
      navStack = navStack.slice(-30);
      previous = fromSafe;
      previousIsHistoryEntry = Boolean(previous);
    } else {
      // Returning via browser history (POP): step the stack back instead of pointing forward to the page just left.
      while (navStack.length && navStack[navStack.length - 1] === current) navStack.pop();
      previous = navStack.length ? navStack[navStack.length - 1] : '';
      previousIsHistoryEntry = Boolean(previous && history.length > 1 && !returning);
    }
    returning = '';
    try {
      sessionStorage.setItem('miu:page-navigation', JSON.stringify({ current, previous, stack: navStack }));
    } catch {
      /* Private browsing can disable storage. */
    }
  };
  const go = url => (window.miuNavigate ? window.miuNavigate(url) : location.assign(url));
  // Every step inside a page (a section of a dashboard, a club opened from the list, one open report) has a history entry of
  // its own, so the phone's own Back, swipe or button, undoes one step like the site's Back instead of leaving the page.
  const stepBack = () => {
    if (window.miuInnerView) {
      window.miuInnerView.back();
      return true;
    }
    return Boolean(window.miuDashboardGoBack?.() || window.miuViewGoBack?.() || window.miuPanelGoBack?.());
  };
  const stepNow = () => window.history?.state?.miuStep;
  let step = stepNow() || 0;
  window.miuAddStep = () => {
    if (stepNow() === undefined) history.replaceState({ ...history.state, miuStep: 0 }, '');
    step = stepNow() + 1;
    history.pushState({ ...history.state, miuStep: step }, '');
  };
  window.addEventListener?.('popstate', () => {
    const now = stepNow();
    if (now === undefined || now === step) return;
    // Forward: what was closed is not opened again.
    if (now > step) {
      history.go(step - now);
      return;
    }
    const back = step - now;
    step = now;
    // An entry with nothing left to undo is no step the visitor sees, so Back goes on.
    for (let done = 0; done < back; done++)
      if (!stepBack()) {
        if (!done) history.back();
        return;
      }
  });
  // True only when Back leads to a real earlier page (or dashboard section), never to a fallback page.
  // miuInnerView: something opened inside the page or section (one report of the list). Back closes it first.
  // { url: the name its swipe picture is kept under, back() }
  window.miuCanGoBack = () =>
    Boolean(stepNow() || window.miuInnerView || window.miuDashboardCanGoBack?.() || window.miuViewCanGoBack?.() || previous);
  window.miuPreviousPage = () =>
    window.miuInnerView
      ? window.miuInnerView.url
      : window.miuDashboardCanGoBack?.()
        ? window.miuDashboardPrevious?.() || ''
        : window.miuViewCanGoBack?.()
          ? location.pathname + location.search + location.hash
          : previous;
  window.miuGoBack = (fallback = '/') => {
    if (stepNow()) {
      history.back();
      return;
    }
    if (stepBack()) return;
    if (previous) {
      if (previousIsHistoryEntry && history.length > 1) history.back();
      else {
        // Opened as a new page, but it is still a step back: without this the two pages would lead to each other for ever.
        returning = previous;
        try {
          sessionStorage.setItem(
            'miu:page-navigation',
            JSON.stringify({ returning, stack: navStack.filter((url, index) => index < navStack.length - 1 || url !== previous) })
          );
        } catch {
          /* Storage is optional. */
        }
        go(previous);
      }
    } else go(fallback);
  };
  if (typeof document.querySelectorAll === 'function') {
    document.querySelectorAll('[data-history-back]').forEach(control => {
      if (!control.closest('.login-foot') && !control.closest('[hidden], .view:not(.active)')) {
        control.classList.add('page-back-control');
      }
    });
  }
  document.addEventListener(
    'click',
    event => {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const control = event.target.closest('[data-history-back], a, button');
      if (
        !control ||
        control.hasAttribute('data-fq-back') ||
        (!control.hasAttribute('data-history-back') && !/^(?:[←‹«]\s*)?(?:Back|Exit)(?:\b|$)/i.test(control.textContent.trim()))
      )
        return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (control.closest('.report-panel-back')) window.miuInnerView = null; // It says "Back to dashboard".
      window.miuGoBack(control.getAttribute('href') || '/');
    },
    true
  );
})();
