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
window.formatSiteTime = value => {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '' : value.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  }
  const text = String(value ?? '').trim();
  const match = text.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i);
  if (!match) return value ?? '';

  let hours = Number(match[1]);
  const minutes = match[2];
  const meridiem = match[3]?.toUpperCase();
  if (minutes > 59 || hours > (meridiem ? 12 : 23) || (meridiem && hours < 1)) return value;
  const suffix = meridiem || (hours >= 12 ? 'PM' : 'AM');
  if (meridiem) hours %= 12;
  hours = hours % 12 || 12;
  return `${hours}:${minutes} ${suffix}`;
};
// Keep the page's Back control reachable: once it scrolls under the header, a floating copy appears.
const initFloatingBack = () => {
  const backSelector =
    '[data-history-back], .club-profile-back, .event-back-link, #backHomeBtn, #myFormsBackHomeBtn, a.secondary-btn, button.secondary-btn';
  const isBackLabel = el => el.hasAttribute('data-history-back') || /^(?:←\s*)?Back(?:\b|$)/i.test(el.textContent.trim());
  const floating = document.createElement('button');
  floating.type = 'button';
  floating.className = 'floating-back-control';
  floating.hidden = true;
  floating.innerHTML = '<span aria-hidden="true">←</span> Back';
  document.body.append(floating);
  let target = null;
  // Pages without their own Back control still get one; it goes to the previous page.
  floating.addEventListener('click', () => (target ? target.click() : window.miuGoBack?.('/')));
  const isHome = () => location.pathname === '/' && Boolean(document.querySelector('#homeView.active'));

  const headerOffset = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sticky-site-header-height')) || 72;
  const findBack = except =>
    [...document.querySelectorAll(backSelector)].find(
      el =>
        el !== floating &&
        el !== except &&
        el.getClientRects().length &&
        isBackLabel(el) &&
        !el.closest('#site-header, header.site-header, dialog, .modal, .event-modal, .login-foot')
    );

  // Give every Back control on the page the same look: pill style with a leading arrow.
  const matchBackStyle = () =>
    document.querySelectorAll(backSelector).forEach(el => {
      if (
        el === floating ||
        el.classList.contains('page-back-control') ||
        !isBackLabel(el) ||
        el.closest('#site-header, header.site-header, dialog, .modal, .event-modal, .login-foot')
      )
        return;
      el.classList.add('page-back-control');
      if (!el.textContent.includes('←') && !el.querySelector('svg')) el.prepend('← ');
    });
  let queued = false;
  const update = () => {
    queued = false;
    matchBackStyle();
    target = findBack() || null;
    const hidden = !target || target.getBoundingClientRect().bottom > headerOffset();
    if (floating.hidden !== hidden) floating.hidden = hidden;
    if (target) floating.setAttribute('aria-label', target.getAttribute('aria-label') || target.textContent.trim().replace(/^←\s*/, ''));
  };
  const queue = () => {
    if (!queued) {
      queued = true;
      requestAnimationFrame(update);
    }
  };
  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', queue);
  document.addEventListener('click', () => setTimeout(queue, 50));
  // Pages without their own Back control get one at the top of the content (Home excepted).
  let inlineBackTimer;
  const addInlineBack = () => {
    if (findBack() || isHome() || location.pathname === '/' || /^\/admin\/?$/.test(location.pathname)) return;
    // Sign-in, password and error pages have no Back button.
    if (
      /(?:applicant-login|admin-login|club-login|\/login|404|500|offline)(?:\.html)?$/.test(location.pathname) ||
      document.querySelector('.home-action, .retry-action, .error-reference')
    )
      return;
    const main = document.querySelector('main') || document.querySelector('.page-shell, .container');
    if (!main) return;
    // These pages all get the bottom bar on small screens; saying so now keeps this button hidden there from the start.
    document.body.classList.toggle('has-bottom-bar', window.matchMedia('(max-width: 1024px)').matches);
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'secondary-btn page-back-inline';
    back.setAttribute('data-history-back', '');
    back.textContent = '← Back';
    main.prepend(back);
    queue();
  };
  // Added before the page shows, so nothing moves down later. While the page is still drawing, the button is
  // put back if React cleared it, and removed if the page brings its own Back.
  const settleInlineBack = () => {
    const added = document.querySelector('.page-back-inline');
    if (!added) addInlineBack();
    else if (findBack(added)) {
      added.remove();
      queue();
    }
  };
  const drawing = new MutationObserver(() => {
    settleInlineBack();
    queue();
  });
  const placeInlineBack = () => {
    settleInlineBack();
    drawing.observe(document.body, { childList: true, subtree: true });
    clearTimeout(inlineBackTimer);
    inlineBackTimer = setTimeout(() => {
      drawing.disconnect();
      settleInlineBack();
    }, 600);
  };
  placeInlineBack();
  update();
  // React app page change: the new page decides again whether it needs the added Back button.
  return () => {
    clearTimeout(inlineBackTimer);
    document.querySelectorAll('.page-back-inline').forEach(control => control.remove());
    placeInlineBack();
    queue();
  };
};
document.addEventListener('DOMContentLoaded', () => {
  // Only one menu open at a time: an opening menu announces itself and every other menu closes.
  // The bottom bar and dashboard drawer listen for the same 'miu:menu-open' event.
  const announceMenuOpen = name => window.dispatchEvent(new CustomEvent('miu:menu-open', { detail: name }));
  const onOtherMenuOpen = (name, close) =>
    window.addEventListener('miu:menu-open', event => {
      if (event.detail !== name) close();
    });
  // A page that is left closes its menus at once, so Back and the swipe never return to an open one.
  window.addEventListener('pagehide', () => announceMenuOpen('leaving'));
  window.MiuUI.initModalControls();
  // Pages of the React app (<html data-spa>) render the header and footer themselves and call
  // MiuLayout.routeChanged() after each in-app page change.
  const spa = document.documentElement.hasAttribute('data-spa');
  const floatingBackRouteChanged = initFloatingBack();

  const navigationScript = document.createElement('script');
  navigationScript.src = '/assets/js/dashboard-navigation.js?v=20261227step1';
  document.head.append(navigationScript);
  const drawerStyles = document.createElement('link');
  drawerStyles.rel = 'stylesheet';
  drawerStyles.href = '/assets/css/mobile-sidebars.css?v=20261225members1';
  const drawerScript = document.createElement('script');
  drawerScript.type = 'module';
  drawerScript.src = '/assets/react/mobile-drawers.js?v=20261207drawer1';
  let drawerStarted = false;
  let barStarted = false;
  const bottomBarScript = document.createElement('script');
  bottomBarScript.type = 'module';
  bottomBarScript.src = '/assets/react/bottom-bar.js?v=20261225bar5';
  // The bottom bar starts after the drawer script so dashboards can open their menu from it.
  const swipeBackScript = document.createElement('script');
  swipeBackScript.type = 'module';
  swipeBackScript.src = '/assets/react/swipe-back.js?v=20261227step1';
  const startBottomBar = () => {
    if (barStarted) return;
    barStarted = true;
    document.head.append(bottomBarScript);
    document.head.append(swipeBackScript);
  };
  drawerScript.addEventListener('load', startBottomBar, { once: true });
  drawerScript.addEventListener('error', startBottomBar, { once: true });
  const loadMobileDrawers = () => {
    if (drawerStarted) return;
    drawerStarted = true;
    document.head.append(drawerScript);
  };
  drawerStyles.addEventListener('load', loadMobileDrawers, { once: true });
  drawerStyles.addEventListener('error', loadMobileDrawers, { once: true });
  document.head.append(drawerStyles);
  window.MiuUI.initPasswordControls();

  // "Online now" counts whoever was here in the last six minutes, so one ping in four minutes is enough, for all tabs together.
  const PING_EVERY = 4 * 60_000;
  const pingSiteVisitor = () => {
    if (document.visibilityState !== 'visible') return;
    const who = document.cookie.length + (localStorage.getItem('miu:header-session') || '');
    try {
      const last = JSON.parse(localStorage.getItem('miu:last-ping') || '[]');
      if (last[0] === who && Date.now() - last[1] < PING_EVERY - 5000 && Date.now() >= last[1]) return;
      localStorage.setItem('miu:last-ping', JSON.stringify([who, Date.now()]));
    } catch {
      /* storage is optional */
    }
    fetch('/api/site/visitor-ping', { method: 'POST', credentials: 'same-origin', keepalive: true }).catch(() => {});
  };
  pingSiteVisitor();
  window.setInterval(pingSiteVisitor, PING_EVERY);
  document.addEventListener('visibilitychange', pingSiteVisitor);

  window.MiuUI.initFormValidation();

  const inject = async (id, url) => {
    const el = document.getElementById(id);
    if (!el) return;
    try {
      // A busy server can fail once: retry the header/footer a few times instead of leaving the page without them.
      let res;
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          res = await fetch(url, { siteStartupNonBlocking: true });
          if (res.ok) break;
        } catch {
          res = null;
        }
        await new Promise(resolve => setTimeout(resolve, 700 * (attempt + 1)));
      }
      if (res?.ok) {
        el.innerHTML = await res.text();
        if (id === 'site-header') startHeader();
      }
    } catch (error) {
      // leave placeholder if component cannot be loaded
    }
  };

  const startHeader = () => {
    initHeader();
    if (!document.querySelector('script[data-miu-push-client]')) {
      const pushClient = document.createElement('script');
      pushClient.src = '/assets/js/onesignal-notifications.js?v=20261226popups2';
      pushClient.async = true;
      pushClient.dataset.miuPushClient = 'true';
      document.head.appendChild(pushClient);
    }
  };

  // 1. Highlight active navigation link
  const markActiveNav = () => {
    const path = window.location.pathname;
    document.querySelectorAll('#navLinks .nav-link').forEach(link => {
      const href = link.getAttribute('href');
      if (href === '/' && (path === '/' || path === '/index.html')) {
        link.classList.add('active');
      } else if (href !== '/' && path.startsWith(href)) {
        link.classList.add('active');
      } else {
        link.classList.remove('active');
      }
    });
  };

  const initHeader = () => {
    const refreshPageButton = document.getElementById('headerRefreshBtn');
    refreshPageButton?.addEventListener('click', async () => {
      refreshPageButton.disabled = true;
      refreshPageButton.setAttribute('aria-busy', 'true');
      refreshPageButton.title = 'Refreshing page';
      try {
        const didRefresh = window.miuRefreshPage ? await window.miuRefreshPage() : (window.location.reload(), true);
        if (didRefresh) return;
      } catch (_) {
        // Fall through and allow another refresh attempt.
      }
      refreshPageButton.disabled = false;
      refreshPageButton.removeAttribute('aria-busy');
      refreshPageButton.title = 'Refresh page';
    });

    markActiveNav();

    // 2. Mobile Menu Toggle
    const mobileToggle = document.getElementById('mobileMenuToggle');
    const navMenu = document.getElementById('navLinks');
    if (mobileToggle && navMenu) {
      let navBackdrop = document.getElementById('mobileNavBackdrop');
      if (!navBackdrop) {
        navBackdrop = document.createElement('div');
        navBackdrop.id = 'mobileNavBackdrop';
        navBackdrop.className = 'mobile-nav-backdrop';
        navBackdrop.setAttribute('aria-hidden', 'true');
        document.body.appendChild(navBackdrop);
      }
      const setNavOpen = isOpen => {
        navMenu.classList.toggle('open', isOpen);
        navBackdrop.classList.toggle('open', isOpen);
        mobileToggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        mobileToggle.querySelector('.icon-menu')?.classList.toggle('hidden', isOpen);
        mobileToggle.querySelector('.icon-close')?.classList.toggle('hidden', !isOpen);
        if (isOpen) announceMenuOpen('nav');
      };
      navBackdrop.addEventListener('click', () => setNavOpen(false));
      mobileToggle.addEventListener('click', () => setNavOpen(!navMenu.classList.contains('open')));
      const closeMobileNav = () => {
        setNavOpen(false);
        mobileToggle.focus({ preventScroll: true });
      };
      window.matchMedia('(max-width: 1024px)').addEventListener('change', event => {
        if (!event.matches) setNavOpen(false);
      });
      const closeNavButton = navMenu.querySelector('[data-close-mobile-nav]');
      if (closeNavButton) closeNavButton.parentElement.hidden = false;
      closeNavButton?.addEventListener('click', closeMobileNav);
      document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && navMenu.classList.contains('open')) closeMobileNav();
      });
      navMenu.querySelectorAll('.nav-link').forEach(link => link.addEventListener('click', () => setNavOpen(false)));
      onOtherMenuOpen('nav', () => {
        if (navMenu.classList.contains('open')) setNavOpen(false);
      });
      // Tapping anywhere outside the open menu closes it.
      document.addEventListener('click', event => {
        if (navMenu.classList.contains('open') && !navMenu.contains(event.target) && !mobileToggle.contains(event.target))
          setNavOpen(false);
      });
    }

    // 3. Replace Sign In with the right account destination for an active session.
    const authBtn = document.getElementById('headerAuthBtn');
    const studentSignoutBtn = document.getElementById('headerStudentSignoutBtn');
    const studentProfileMenu = document.getElementById('headerStudentProfileMenu');
    const studentProfileTrigger = document.getElementById('headerStudentProfileTrigger');
    const studentProfileDropdown = document.getElementById('headerStudentProfileDropdown');
    const studentProfileLink = document.getElementById('headerStudentProfileLink');
    const studentProfileName = document.getElementById('headerStudentName');
    const studentProfileEmail = document.getElementById('headerStudentEmail');
    const studentProfileAvatar = document.getElementById('headerStudentAvatar');
    const accountPhotoButton = document.getElementById('headerAccountPhotoButton');
    const accountPhotoDeleteButton = document.getElementById('headerAccountPhotoDeleteButton');
    const accountPhotoInput = document.getElementById('headerAccountPhotoInput');
    const accountPhotoStatus = document.getElementById('headerAccountPhotoStatus');
    // Without a photo: the first letter of the email.
    const accountInitial = (account = currentHeaderSession) =>
      Array.from(String(account?.email || '').trim() || String(account?.name || '').trim())[0]?.toUpperCase() || 'A';
    const renderAccountPhoto = photo => {
      if (accountPhotoDeleteButton) accountPhotoDeleteButton.hidden = !photo?.url;
      if (accountPhotoButton) accountPhotoButton.textContent = photo?.url ? 'Change photo' : 'Add photo';
      // The header circle shows the photo too (falls back to the letter / person icon).
      const headerInitial = document.querySelector('#headerStudentProfileTrigger .nav-profile-initial');
      if (headerInitial) {
        headerInitial.classList.toggle('has-photo', Boolean(photo?.url));
        headerInitial.style.backgroundImage = photo?.url ? `url("${String(photo.url).replace(/["\\]/g, '')}")` : '';
      }
      if (!studentProfileAvatar) return;
      studentProfileAvatar.textContent = accountInitial();
      if (!photo?.url) return;
      const image = document.createElement('img');
      image.src = photo.url;
      image.alt = '';
      image.addEventListener(
        'error',
        () => {
          studentProfileAvatar.textContent = accountInitial();
        },
        { once: true }
      );
      studentProfileAvatar.replaceChildren(image);
    };
    accountPhotoButton?.addEventListener('click', () => accountPhotoInput?.click());
    accountPhotoDeleteButton?.addEventListener('click', async () => {
      accountPhotoButton.disabled = true;
      accountPhotoDeleteButton.disabled = true;
      accountPhotoStatus.hidden = false;
      accountPhotoStatus.textContent = 'Deleting photo…';
      try {
        const response = await fetch('/api/site/account-photo', { method: 'DELETE' });
        const photo = await response.json();
        if (!response.ok) throw new Error(photo?.message || 'Could not delete your photo.');
        renderAccountPhoto(photo);
        window.dispatchEvent(new CustomEvent('miu:account-photo-changed', { detail: photo }));
        accountPhotoStatus.textContent = 'Photo deleted.';
      } catch (error) {
        accountPhotoStatus.textContent = error.message;
      } finally {
        accountPhotoButton.disabled = false;
        accountPhotoDeleteButton.disabled = false;
      }
    });
    // Also used by the "Complete your profile" popup (client/components/student/details-prompt.jsx).
    window.saveAccountPhoto = async file => {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
        throw new Error('Choose a PNG, JPG, or WebP photo up to 10 MB.');
      }
      if (!window.uploadImageToCloudinary)
        await new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = '/assets/js/cloudinary-upload.js?v=20261123formats1';
          script.onload = resolve;
          script.onerror = () => reject(new Error('Could not load photo upload. Please retry.'));
          document.head.append(script);
        });
      const uploaded = await window.uploadImageToCloudinary(file, 'applicant');
      const response = await fetch('/api/site/account-photo', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(uploaded)
      });
      const photo = await response.json();
      if (!response.ok) throw new Error(photo?.message || 'Could not save your photo.');
      renderAccountPhoto(photo);
      window.dispatchEvent(new CustomEvent('miu:account-photo-changed', { detail: photo }));
      return photo;
    };
    accountPhotoInput?.addEventListener('change', async () => {
      const file = accountPhotoInput.files[0];
      if (!file) return;
      accountPhotoButton.disabled = true;
      if (accountPhotoDeleteButton) accountPhotoDeleteButton.disabled = true;
      accountPhotoStatus.hidden = false;
      accountPhotoStatus.textContent = 'Saving photo…';
      try {
        await window.saveAccountPhoto(file);
        accountPhotoStatus.textContent = 'Photo saved.';
      } catch (error) {
        accountPhotoStatus.textContent = error.message;
      } finally {
        accountPhotoButton.disabled = false;
        if (accountPhotoDeleteButton) accountPhotoDeleteButton.disabled = false;
        accountPhotoInput.value = '';
      }
    });
    const accountDashboardLink = document.getElementById('headerAccountDashboardLink');
    const dashboardChoices = document.getElementById('headerDashboardChoices');
    const dashboardChoiceList = document.getElementById('headerDashboardChoiceList');
    const dashboardSwitchStatus = document.getElementById('headerDashboardSwitchStatus');
    const studentFormsLink = document.getElementById('headerStudentFormsLink');
    const attendanceUsherTaskLink = document.getElementById('headerAttendanceUsherTaskLink');
    let currentHeaderSession = null;
    let headerAccountRequestId = 0;
    const switchDashboard = async (role, label, button = null, scope = {}) => {
      if (button) button.disabled = true;
      if (dashboardSwitchStatus) dashboardSwitchStatus.textContent = `Opening ${label}...`;
      try {
        const response = await fetch('/api/club-auth/switch-dashboard', {
          method: 'POST',
          credentials: 'same-origin',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ role, ...scope })
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.message || 'Could not switch dashboards.');
        const target = new URL(result.redirect, window.location.origin);
        if (target.origin !== window.location.origin || !target.pathname.startsWith('/'))
          throw new Error('This dashboard link is not valid.');
        closeStudentProfileMenu();
        window.location.assign(`${target.pathname}${target.search}${target.hash}`);
      } catch (error) {
        if (dashboardSwitchStatus) dashboardSwitchStatus.textContent = error.message;
        if (button) button.disabled = false;
      }
    };
    const openStudentDashboard = event => {
      if (!currentHeaderSession?.hasStudentDashboard || currentHeaderSession.type === 'student') return;
      event.preventDefault();
      void switchDashboard('student', 'Student dashboard');
    };
    studentProfileLink?.addEventListener('click', openStudentDashboard);
    accountDashboardLink?.addEventListener('click', openStudentDashboard);
    // While the account menu is open the page behind it is dimmed and cannot be clicked:
    // a tap outside only closes the menu. Focus moves into the menu and back to its button.
    const profileBackdrop = document.createElement('div');
    profileBackdrop.className = 'nav-profile-backdrop';
    profileBackdrop.hidden = true;
    document.body.append(profileBackdrop);
    // "Current" only inside a dashboard or one of its own pages, not on Home and the other public pages.
    const markCurrentDashboard = () => {
      const inside =
        new URLSearchParams(location.search).has('myForms') ||
        /^\/(?:admin|dashboards|club-dashboard|pages\/(?:club-content|year-plan|[a-z-]+-form|[a-z-]*report[a-z-]*|workflow|attendance-(?:qr|scanner)|miu-attendance|my-attendance-task))(?:[/.]|$)/.test(
          location.pathname
        );
      document.querySelectorAll('#headerDashboardChoiceList [data-in-use]').forEach(button => {
        if (inside) button.setAttribute('aria-current', 'page');
        else button.removeAttribute('aria-current');
      });
    };
    const profileMenuItems = () =>
      [...(studentProfileDropdown?.querySelectorAll('a[href], button:not(:disabled), summary') || [])].filter(
        item => !item.hidden && item.getClientRects().length
      );
    let profileOpener = studentProfileTrigger;
    const closeStudentProfileMenu = ({ restoreFocus = false } = {}) => {
      if (!studentProfileDropdown || !studentProfileTrigger) return;
      const wasOpen = !studentProfileDropdown.hidden;
      const focusInside = studentProfileDropdown.contains(document.activeElement);
      studentProfileDropdown.hidden = true;
      profileBackdrop.hidden = true;
      studentProfileTrigger.setAttribute('aria-expanded', 'false');
      if (wasOpen && (restoreFocus || focusInside)) profileOpener?.focus();
    };
    const toggleStudentProfileMenu = event => {
      const open = studentProfileDropdown?.hidden;
      if (!studentProfileDropdown) return;
      if (!open) {
        closeStudentProfileMenu({ restoreFocus: true });
        return;
      }
      profileOpener = event.currentTarget;
      studentProfileDropdown.hidden = false;
      markCurrentDashboard();
      profileBackdrop.hidden = false;
      profileOpener.setAttribute('aria-expanded', 'true');
      announceMenuOpen('account');
      const items = profileMenuItems();
      items[0]?.focus();
      void window.refreshHeaderAccountState?.();
    };
    studentProfileTrigger?.addEventListener('click', toggleStudentProfileMenu);
    onOtherMenuOpen('account', closeStudentProfileMenu);
    profileBackdrop.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      closeStudentProfileMenu({ restoreFocus: true });
    });
    document.addEventListener('click', event => {
      if (studentProfileMenu && !studentProfileMenu.contains(event.target)) closeStudentProfileMenu();
    });
    studentProfileDropdown?.querySelectorAll('a').forEach(link => link.addEventListener('click', () => closeStudentProfileMenu()));
    document.addEventListener('keydown', event => {
      if (!studentProfileDropdown || studentProfileDropdown.hidden) return;
      if (event.key === 'Escape') {
        closeStudentProfileMenu({ restoreFocus: true });
        return;
      }
      if (event.key !== 'Tab') return;
      const items = profileMenuItems();
      if (!items.length) return;
      if (event.shiftKey && document.activeElement === items[0]) {
        event.preventDefault();
        items.at(-1).focus();
      } else if (!event.shiftKey && document.activeElement === items.at(-1)) {
        event.preventDefault();
        items[0].focus();
      }
    });
    if (authBtn) {
      const headerSessionCacheKey = 'miu:header-session';
      // Is anything saved in this account? Asked once a visit: it may have been saved on another device.
      const showSaved = async session => {
        const who = session.authenticated ? session.email || session.type : '';
        if (!who) return window.miuShowSaved?.(false);
        try {
          if (sessionStorage.getItem('miu:saved-asked') === who) return;
          const response = await fetch('/api/saved', { cache: 'no-store' });
          if (!response.ok) return;
          window.miuShowSaved?.((await response.json()).keys?.length > 0);
          sessionStorage.setItem('miu:saved-asked', who);
        } catch (_) {
          /* The next page asks again. */
        }
      };
      const renderHeaderAccountState = async (cachedSession = null) => {
        const requestId = ++headerAccountRequestId;
        const fromCache = Boolean(cachedSession);
        if (attendanceUsherTaskLink && !fromCache) attendanceUsherTaskLink.hidden = true;
        try {
          const session = cachedSession || (await window.__miuAccountSessionRequest());
          if (!session) return;
          if (!fromCache) {
            try {
              // Only a non-identifying hint is kept: no name, email, club or dashboard list at rest.
              if (session.authenticated)
                localStorage.setItem(
                  headerSessionCacheKey,
                  JSON.stringify({
                    authenticated: true,
                    type: session.type,
                    role: session.role,
                    hasStudentDashboard: Boolean(session.hasStudentDashboard)
                  })
                );
              else localStorage.removeItem(headerSessionCacheKey);
            } catch (_) {}
          }
          currentHeaderSession = session;
          if (!fromCache) {
            void window.loadInbox?.();
            void showSaved(session);
          }
          if (!fromCache) {
            window.__miuAccountSession = session;
            window.dispatchEvent(new CustomEvent('miu:push-account-session-changed', { detail: session }));
          }
          const destinations = {
            admin: { label: 'Admin Dashboard', href: '/admin' },
            president: { label: 'Club President Dashboard', href: '/club-dashboard' },
            vice_president: { label: 'Club Vice President Dashboard', href: '/club-dashboard' },
            head: { label: 'Committee Head Dashboard', href: '/club-dashboard' },
            pr: { label: 'Public Relations Dashboard', href: '/dashboards/pr-dashboard.html' },
            english: { label: 'English Department Dashboard', href: '/dashboards/english-dashboard.html' },
            security: { label: 'Security Office Dashboard', href: '/dashboards/security-dashboard.html' },
            sso: { label: 'Student Support Office Dashboard', href: '/dashboards/sso-dashboard.html' },
            supervisor: { label: 'Faculty Advisor Dashboard', href: '/dashboards/supervisor-dashboard.html' },
            dean: { label: 'Dean of Student Life Dashboard', href: '/dashboards/dean-dashboard.html' },
            software_development: { label: 'Admin Dashboard', href: '/admin' },
            miu_events: { label: 'University Events Dashboard', href: '/dashboards/miu-events-dashboard.html' },
            student: { label: 'My profile', href: '/?myForms=1' }
          };
          for (const choice of session.dashboards || []) {
            if (!/^custom_[a-z_]{1,30}$/.test(choice.role)) continue;
            destinations[choice.role] = {
              label: choice.label,
              href: '/dashboards/custom-role.html?role=' + encodeURIComponent(choice.role)
            };
          }
          const accountKey = session.type === 'club' ? session.role : session.type;
          const account = session?.authenticated
            ? Object.hasOwn(destinations, accountKey)
              ? destinations[accountKey]
              : fromCache
                ? { label: 'My account', href: '/' }
                : null
            : null;

          if (account) {
            try {
              localStorage.setItem('miu:signed-in-before', '1');
            } catch (_) {}
            authBtn.href = account.href;
            authBtn.title = session.name ? `Signed in as ${session.name}` : account.label;
            authBtn.setAttribute('aria-label', account.label);
            const span = authBtn.querySelector('span');
            if (span) span.textContent = account.label;
          } else {
            authBtn.href = '/pages/applicant-login.html';
            authBtn.removeAttribute('title');
            // First visit says "Sign In"; once this device has signed in before, it says "Login".
            let label = 'Sign in';
            try {
              if (localStorage.getItem('miu:signed-in-before') === '1') label = 'Log in';
            } catch (_) {}
            authBtn.setAttribute('aria-label', label);
            const span = authBtn.querySelector('span');
            if (span) span.textContent = label;
          }
          const isAuthenticated = Boolean(account && session?.authenticated);
          const isStudent = session?.type === 'student' && isAuthenticated;
          const studentWelcome = document.getElementById('studentDashboardWelcome');
          if (studentWelcome) {
            // First name only; a name taken from the email (mahmoud2406700) loses its digits.
            const word = isStudent
              ? String(session.name || '')
                  .trim()
                  .split(/[\s._@-]+/)[0]
                  .replace(/\d+/g, '')
              : '';
            const firstName = word && word.charAt(0).toUpperCase() + word.slice(1);
            studentWelcome.textContent = firstName ? `Welcome, ${firstName}` : 'Welcome back';
          }
          const hasStudentDashboard = Boolean(session?.hasStudentDashboard || isStudent);
          const personalQrLink = document.getElementById('headerPersonalAttendanceLink');
          if (personalQrLink) personalQrLink.hidden = !hasStudentDashboard;
          const scannerLink = document.getElementById('headerAttendanceScannerLink');
          // The server says whether the role in use takes attendance; a student sees the scanner only after accepting a task.
          if (scannerLink) scannerLink.hidden = !session?.canScan;
          const studentDashboardHref = '/?myForms=1';
          if (studentProfileLink)
            studentProfileLink.href = hasStudentDashboard
              ? studentDashboardHref + '&section=profile'
              : account?.href || '/pages/applicant-login.html';
          if (studentProfileMenu) studentProfileMenu.hidden = !isAuthenticated;
          if (authBtn) authBtn.hidden = isAuthenticated;
          if (studentSignoutBtn) studentSignoutBtn.hidden = !isAuthenticated;
          if (accountDashboardLink && account) {
            accountDashboardLink.href = hasStudentDashboard ? studentDashboardHref : account.href;
            accountDashboardLink.textContent = hasStudentDashboard ? destinations.student.label : account.label;
            accountDashboardLink.title = accountDashboardLink.textContent;
            accountDashboardLink.dataset.role = hasStudentDashboard ? 'student' : session.type === 'admin' ? 'admin' : session.role || '';
            accountDashboardLink.hidden = false;
          }
          if (dashboardChoiceList) {
            const focusedChoice = Array.from(dashboardChoiceList.children).indexOf(document.activeElement);
            dashboardChoiceList.replaceChildren();
            const choices = Array.isArray(session.dashboards) ? session.dashboards.filter(item => destinations[item.role]) : [];
            if (hasStudentDashboard && choices.length && !choices.some(item => item.role === 'student')) {
              choices.unshift({ role: 'student', label: destinations.student.label });
            }
            if (dashboardChoices) dashboardChoices.hidden = choices.length === 0;
            // The role list already includes the current/student dashboard.
            // Keep the standalone link only as a fallback for accounts without it.
            if (accountDashboardLink && account) accountDashboardLink.hidden = choices.length > 0;
            // A long list (the administrator opens every club role) is grouped: one collapsible row per club.
            const grouped = choices.length > 12;
            const clubGroups = new Map();
            const clubRoles = ['president', 'vice_president', 'head'];
            choices.forEach(choice => {
              const button = document.createElement('button');
              button.type = 'button';
              button.className = 'nav-profile-item nav-profile-dashboard-option';
              button.setAttribute('role', 'menuitem');
              button.dataset.role = choice.role;
              const shortLabels = {
                president: 'President',
                vice_president: 'Vice President',
                head: 'Committee Head',
                software_development: 'Software Development',
                miu_events: 'University Events',
                pr: 'Public Relations',
                sso: 'Student Support Office',
                dean: 'Dean of Student Life',
                english: 'English Department',
                security: 'Security Office',
                supervisor: 'Faculty Advisor'
              };
              const scopeLabels = [choice.clubName, choice.committee].filter(Boolean);
              const inGroup = grouped && choice.clubName && clubRoles.includes(choice.role);
              button.textContent = [
                shortLabels[choice.role] || (/^custom_/i.test(choice.label || '') ? 'Custom dashboard' : choice.label),
                ...(inGroup ? [choice.committee] : scopeLabels)
              ]
                .filter(Boolean)
                .join(' · ');
              button.title = [destinations[choice.role].label, ...scopeLabels].join(' · ');
              const advisorClub =
                session.role === 'supervisor' && window.location.pathname === destinations.supervisor.href
                  ? new URLSearchParams(window.location.search).get('club')
                  : null;
              const activeClub = advisorClub ? Number(advisorClub) : session.clubId;
              const currentStaffDashboard =
                !isStudent &&
                choice.role === session.role &&
                (activeClub === undefined || choice.clubId === activeClub) &&
                (choice.committee || '') === (session.committee || '');
              if (currentStaffDashboard || (choice.role === 'student' && isStudent)) button.dataset.inUse = '';
              button.addEventListener('click', () =>
                switchDashboard(
                  choice.role,
                  choice.label,
                  button,
                  choice.role === 'student' ? {} : { clubId: choice.clubId, committee: choice.committee }
                )
              );
              if (!inGroup) {
                dashboardChoiceList.append(button);
                return;
              }
              let group = clubGroups.get(choice.clubName);
              if (!group) {
                group = document.createElement('details');
                group.className = 'nav-profile-dashboard-group';
                const summary = document.createElement('summary');
                summary.className = 'nav-profile-item nav-profile-dashboard-option';
                summary.textContent = choice.clubName;
                group.append(summary);
                clubGroups.set(choice.clubName, group);
              }
              if ('inUse' in button.dataset) group.open = true;
              group.append(button);
            });
            clubGroups.forEach(group => dashboardChoiceList.append(group));
            markCurrentDashboard();
            if (focusedChoice >= 0 && !studentProfileDropdown?.hidden) {
              const nextChoice = dashboardChoiceList.children[Math.min(focusedChoice, choices.length - 1)];
              (nextChoice || profileMenuItems()[0])?.focus();
            }
          }
          if (studentFormsLink) studentFormsLink.hidden = !isStudent;
          // Students work their attendance tasks in the student dashboard; only staff accounts get this header link.
          if (attendanceUsherTaskLink && isAuthenticated && !isStudent && !fromCache) {
            fetch('/api/miu-attendance-task', { credentials: 'same-origin', cache: 'no-store', siteStartupNonBlocking: true })
              .then(response => (response.ok ? response.json() : null))
              .then(result => {
                if (requestId === headerAccountRequestId) attendanceUsherTaskLink.hidden = !Boolean(result?.task);
                if (requestId === headerAccountRequestId && result?.task?.accepted && scannerLink) scannerLink.hidden = false;
              })
              .catch(() => {
                if (requestId === headerAccountRequestId) attendanceUsherTaskLink.hidden = true;
              });
          }
          const notificationToggle = document.getElementById('headerNotificationToggle');
          const notificationStatus = document.getElementById('headerNotificationStatus');
          // Push only works on the address OneSignal is set up for: onesignal-notifications.js asks the server and says so here.
          const pushHost = window.miuPushAvailable === true;
          if (notificationToggle)
            notificationToggle.hidden = !(pushHost && isAuthenticated && ['student', 'club', 'admin'].includes(session.type));
          if (!pushHost && notificationStatus) notificationStatus.hidden = true;
          if (!isStudent && notificationStatus) notificationStatus.hidden = true;
          if (isAuthenticated) {
            const accountName = String(session.name || account.label || 'My account').trim();
            const accountIdentity = String(session.email || accountName);
            if (studentProfileName) {
              const at = accountIdentity.indexOf('@');
              if (at > 0)
                studentProfileName.replaceChildren(
                  accountIdentity.slice(0, at + 1),
                  document.createElement('wbr'),
                  accountIdentity.slice(at + 1)
                );
              else studentProfileName.textContent = accountIdentity;
            }
            if (studentProfileEmail) studentProfileEmail.textContent = '';
            renderAccountPhoto(null);
            if (!fromCache)
              window
                .loadAccountPhoto()
                .then(photo => {
                  if (requestId === headerAccountRequestId) renderAccountPhoto(photo);
                })
                .catch(() => {});
            if (studentProfileTrigger) {
              studentProfileTrigger.setAttribute('aria-label', `Account menu for ${accountName}`);
              const initial = studentProfileTrigger.querySelector('.nav-profile-initial');
              // The cached first paint has no name; keep the circle blank instead of flashing a placeholder letter.
              if (initial && !fromCache) initial.textContent = accountInitial(session);
            }
          }
          if (!isAuthenticated) closeStudentProfileMenu();
        } catch (error) {
          // Keep the last known header state if the session endpoint is temporarily unavailable.
        }
      };

      const refreshHeaderAccountState = () => renderHeaderAccountState();
      window.refreshHeaderAccountState = refreshHeaderAccountState;
      window.addEventListener('miu:account-session-changed', refreshHeaderAccountState);
      // New messages: the numbers that client/components/shared/chats.jsx shows.
      const loadInbox = async () => {
        if (!currentHeaderSession?.authenticated || document.hidden || !document.querySelector('[data-open-chats], [data-open-support]'))
          return;
        const response = await fetch('/api/chats/inbox', { cache: 'no-store', siteStartupNonBlocking: true }).catch(() => null);
        if (!response?.ok) return;
        window.miuInbox = await response.json();
        window.dispatchEvent(new Event('miu:inbox'));
      };
      window.loadInbox = loadInbox;
      setInterval(loadInbox, 60000);
      document.addEventListener('visibilitychange', loadInbox);
      try {
        const cached = JSON.parse(localStorage.getItem(headerSessionCacheKey) || 'null');
        const validHint =
          cached?.authenticated === true &&
          ['student', 'club', 'admin'].includes(cached.type) &&
          /^[a-z_]{1,40}$/.test(String(cached.role || ''));
        if (validHint) {
          renderHeaderAccountState({
            authenticated: true,
            type: cached.type,
            role: cached.role,
            hasStudentDashboard: cached.hasStudentDashboard === true,
            dashboards: []
          });
        } else if (cached) localStorage.removeItem(headerSessionCacheKey);
      } catch (_) {}
      refreshHeaderAccountState();
    }
    studentSignoutBtn?.addEventListener('click', async () => {
      studentSignoutBtn.disabled = true;
      try {
        const logoutPath =
          currentHeaderSession?.type === 'student'
            ? '/api/student-auth/logout'
            : currentHeaderSession?.type === 'admin'
              ? '/api/admin/logout'
              : '/api/club-auth/logout';
        try {
          localStorage.removeItem('miu:header-session');
        } catch (_) {}
        if (['student', 'club', 'admin'].includes(currentHeaderSession?.type)) await window.miuPushNotifications?.logout();
        const response = await fetch(logoutPath, { method: 'POST', cache: 'no-store' });
        if (!response.ok) {
          const result = await response.json().catch(() => ({}));
          throw new Error(result.message || 'Could not sign out right now. Please try again.');
        }
        sessionStorage.removeItem('miu-last-app-view');
        sessionStorage.removeItem('miu:swipe-pages');
        sessionStorage.removeItem('miu:saved-asked');
        closeStudentProfileMenu();
        await window.refreshHeaderAccountState?.();
        // Back never leads into the account that was left.
        try {
          sessionStorage.setItem('miu:page-navigation', '{"signedOut":true}');
        } catch (_) {}
        window.location.replace('/');
      } catch (error) {
        window.alert(error.message || 'Could not sign out right now. Please try again.');
        studentSignoutBtn.disabled = false;
      }
    });
  };

  // Close open modals on Escape key press
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      const activeModal = document.querySelector('.modal:not(.hidden), .calendar-modal:not(.hidden), dialog[open]');
      if (activeModal) {
        if (typeof activeModal.close === 'function' && activeModal.tagName === 'DIALOG') {
          activeModal.close();
        } else {
          activeModal.classList.add('hidden');
        }
      }
    }
  });

  if (spa) startHeader();
  else {
    inject('site-header', '/components/site-header.html?v=20261226photo1');
    inject('site-footer', '/components/site-footer.html?v=20261202saved1');
  }
  const workflowShortcuts = document.createElement('script');
  workflowShortcuts.src = '/assets/js/workflow-shortcuts.js?v=20261223club1';
  document.head.appendChild(workflowShortcuts);

  // "Find Your Club" quiz: the launcher icon is drawn here immediately; the quiz itself
  // (questions, matching, dialog) loads in the background and only runs when opened.
  const greetedKey = 'miu:quiz:greeted';
  // Signing in counts as a new visit: the message comes out once more on the home page.
  if (/(?:applicant-login|admin-login|club-login|\/login)(?:\.html)?$/.test(location.pathname))
    try {
      sessionStorage.removeItem(greetedKey);
    } catch (_) {}
  const quizSrc = '/assets/react/quiz.js?v=20261224clubs4';
  // Only on pages students and visitors use (home + student dashboard, hub, feed, events, ...),
  // never on staff dashboards, studios, scanners or sign-in/error screens.
  const studentQuizPages = new Set([
    '/',
    '/index.html',
    '/clubs',
    '/pages/saved.html',
    '/pages/miu-hub.html',
    '/pages/feed.html',
    '/pages/events.html',
    '/pages/event.html',
    '/pages/sponsors.html',
    '/pages/booths.html',
    '/pages/help.html',
    '/pages/privacy-policy.html'
  ]);
  const singlePurposePage = () =>
    !studentQuizPages.has(location.pathname) || document.querySelector('.home-action, .retry-action, .error-reference');
  let quizPromise = null;
  const loadQuiz = () =>
    (quizPromise ||= new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.type = 'module';
      script.src = quizSrc;
      script.onload = () => (window.MiuQuiz ? resolve(window.MiuQuiz) : reject(new Error('Quiz unavailable')));
      script.onerror = () => {
        quizPromise = null;
        reject(new Error('Quiz script failed to load: ' + quizSrc));
      };
      document.head.appendChild(script);
    }));
  const openQuiz = () =>
    loadQuiz()
      .then(quiz => quiz.open())
      .catch(error => console.error(error.message));
  const syncQuizLauncher = () => {
    if (singlePurposePage()) {
      document.querySelector('.quiz-launcher')?.remove();
      return;
    }
    if (!document.querySelector('.quiz-launcher')) {
      // Match the bottom bar's final layout now so the icon never slides when the bar arrives.
      document.body.classList.toggle('has-bottom-bar', window.matchMedia('(max-width: 1024px)').matches);
      const wrap = document.createElement('div');
      wrap.className = 'quiz-launcher';
      const isHome = ['/', '/index.html'].includes(location.pathname) && !/[?&](?:club|view|explore)=/.test(location.search);
      // The message comes out once: when the site is opened, not at every home visit or refresh.
      let greeted = false;
      try {
        greeted = sessionStorage.getItem(greetedKey) === '1';
      } catch (_) {}
      if (!isHome || greeted) wrap.classList.add('quiz-launcher-quiet');
      else {
        wrap.classList.add('quiz-launcher-waiting');
        let introStarted = false;
        const startIntro = () => {
          if (introStarted) return;
          introStarted = true;
          try {
            sessionStorage.setItem(greetedKey, '1');
          } catch (_) {}
          requestAnimationFrame(() => wrap.classList.remove('quiz-launcher-waiting'));
        };
        if (document.readyState === 'complete') startIntro();
        else addEventListener('load', startIntro, { once: true });
        setTimeout(startIntro, 4000);
      }
      const petals = ['#BE000B', '#AC010A', '#9C0108', '#060505', '#000000', '#7F1D1D', '#BE000B']
        .map(
          (fill, i) =>
            `<g transform="rotate(${(i * 51.43).toFixed(2)} 12 12)"><ellipse cx="12" cy="4.8" rx="2.2" ry="3.4" fill="${fill}" transform="rotate(-20 12 4.8)"/></g>`
        )
        .join('');
      wrap.innerHTML =
        `<button type="button" class="quiz-launcher-circle" aria-label="Find your club" title="Find your club"><svg viewBox="0.14 -0.3 24 24" aria-hidden="true" focusable="false">${petals}</svg></button>` +
        `<div class="quiz-launcher-bubble" role="region" aria-label="Can't Find your Club yet?"><span class="quiz-launcher-bubble-text">Can't Find your Club yet?</span></div>`;
      wrap.querySelector('.quiz-launcher-circle').addEventListener('click', openQuiz);
      wrap.querySelector('.quiz-launcher-bubble').addEventListener('click', openQuiz);
      // Sits in the page right before the footer; CSS sticky keeps it above the footer without scroll handlers.
      const footerSlot = document.querySelector('body > #site-footer');
      if (footerSlot) footerSlot.before(wrap);
      else document.body.append(wrap);
      liftQuizLauncher();
      // Warm the quiz up once the page is idle so the first tap opens instantly.
      const warmQuiz = () =>
        window.requestIdleCallback
          ? requestIdleCallback(() => loadQuiz().catch(() => {}), { timeout: 4000 })
          : setTimeout(() => loadQuiz().catch(() => {}), 1500);
      if (document.readyState === 'complete') warmQuiz();
      else addEventListener('load', warmQuiz, { once: true });
    }
  };
  syncQuizLauncher();

  window.MiuLayout.routeChanged = () => {
    markActiveNav();
    syncQuizLauncher();
    floatingBackRouteChanged();
  };
});

// Calendar opens as a popup over the current page instead of leaving for Home.
// The home page keeps its own built-in calendar.
(() => {
  const onHome = () => location.pathname === '/' || location.pathname === '/index.html';
  let loader = null;
  const loadCalendar = () =>
    loader ||
    (loader = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.type = 'module';
      script.src = '/assets/react/calendar-popup.js?v=20261207popup1';
      script.onload = resolve;
      script.onerror = () => {
        loader = null;
        reject(new Error('Calendar could not load.'));
      };
      document.body.append(script);
    }));
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href="/#calendar"]');
    if (
      !link ||
      onHome() ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    loadCalendar()
      .then(() => window.openSiteCalendar())
      .catch(() => {
        location.href = '/#calendar';
      });
  });
})();

// AI launcher: while the footer is on screen, lift the button by the visible footer height so it
// sits just above the footer instead of on top of it. Only runs when the page scrolls or resizes.
const liftQuizLauncher = (() => {
  let frame = 0;
  const update = () => {
    frame = 0;
    const launcher = document.querySelector('.quiz-launcher');
    if (!launcher) return;
    const footer = document.getElementById('site-footer') || document.querySelector('footer');
    const visible = footer ? Math.max(0, window.innerHeight - footer.getBoundingClientRect().top) : 0;
    // Kept on the button itself: on <html> every scroll step would restyle the whole page.
    launcher.style.setProperty('--quiz-footer-offset', `${Math.round(visible)}px`);
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(update);
  };
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule, { passive: true });
  window.addEventListener('load', schedule);
  return schedule;
})();
