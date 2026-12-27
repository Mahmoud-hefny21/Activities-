(() => {
  if (!/^https?:$/.test(location.protocol)) return;

  let notice;
  const showOfflineNotice = (message = 'You are offline. Changes cannot be saved; reconnect before submitting forms.') => {
    if (!notice) {
      notice = document.createElement('div');
      notice.setAttribute('role', 'status');
      notice.setAttribute('aria-live', 'polite');
      Object.assign(notice.style, {
        position: 'fixed',
        inset: '12px 12px auto',
        zIndex: '2147483647',
        margin: '0 auto',
        width: 'max-content',
        maxWidth: 'min(560px, calc(100vw - 24px))',
        padding: '12px 16px',
        borderRadius: '12px',
        background: '#172033',
        color: '#fff',
        boxShadow: '0 8px 28px #0003',
        font: '600 14px/1.45 system-ui, sans-serif',
        textAlign: 'center'
      });
      document.body.appendChild(notice);
    }
    notice.textContent = message;
    notice.hidden = false;
  };

  const hideOfflineNotice = () => {
    if (notice) notice.hidden = true;
  };
  window.addEventListener('offline', () => showOfflineNotice());
  window.addEventListener('online', hideOfflineNotice);
  if (!navigator.onLine) showOfflineNotice();

  // Track edits so refresh never silently discards a form in progress.
  const markFormDirty = event => {
    if (event.target instanceof HTMLElement && event.target.form) event.target.form.dataset.miuDirty = 'true';
  };
  document.addEventListener('input', markFormDirty, true);
  document.addEventListener('change', markFormDirty, true);
  // Forms reset after a successful save (or a discard) hold nothing unsaved; without this a refresh
  // after "saved" still asked about unsaved changes.
  document.addEventListener(
    'reset',
    event => {
      if (event.target instanceof HTMLFormElement) event.target.dataset.miuDirty = 'false';
    },
    true
  );

  const canRefresh = () => !hasDirtyForm() || window.confirm('Refresh this page? Any unsaved form changes may be lost.');

  async function refreshPage() {
    if (!canRefresh()) return false;

    if ('serviceWorker' in navigator) {
      try {
        const registration = await navigator.serviceWorker.getRegistration('/');
        if (registration) {
          await Promise.race([registration.update().catch(() => {}), new Promise(resolve => setTimeout(resolve, 1200))]);
        }
      } catch (_) {
        // Reload still works when a service worker update check is unavailable.
      }
    }
    window.miuLiveData?.invalidate();
    await clearCachedPages();
    window.location.reload();
    return true;
  }
  window.miuRefreshPage = refreshPage;

  // Detect a new Vercel deployment even when sw.js itself did not change.
  // Only reload when the deployment marker changes, never on a timer.
  let deploymentVersion = '';
  let checkingDeployment = false;
  let versionPollTimer = 0;
  const hasDirtyForm = () => Boolean(document.querySelector('form[data-miu-dirty="true"]'));
  const clearCachedPages = async () => {
    const controller = navigator.serviceWorker?.controller;
    if (!controller || typeof MessageChannel === 'undefined') return;
    await new Promise(resolve => {
      const channel = new MessageChannel();
      const timeout = setTimeout(resolve, 500);
      channel.port1.onmessage = () => {
        clearTimeout(timeout);
        resolve();
      };
      controller.postMessage({ type: 'MIU_CLEAR_CACHED_PAGES' }, [channel.port2]);
    });
  };
  const checkDeploymentVersion = async () => {
    if (checkingDeployment || !navigator.onLine || document.visibilityState === 'hidden') return;
    checkingDeployment = true;
    try {
      const response = await fetch(`/api/pwa/version?_=${Date.now()}`, {
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' }
      });
      if (!response.ok) return;
      const payload = await response.json();
      if (typeof payload.version !== 'string' || !payload.version) return;
      if (!deploymentVersion) {
        deploymentVersion = payload.version;
        return;
      }
      if (deploymentVersion === payload.version) return;
      if (hasDirtyForm()) return;
      await clearCachedPages();
      deploymentVersion = payload.version;
      window.location.reload();
    } catch {
      // The site remains usable if the deployment check is temporarily unavailable.
    } finally {
      checkingDeployment = false;
    }
  };
  const scheduleVersionCheck = () => {
    clearTimeout(versionPollTimer);
    if (document.visibilityState === 'hidden') return;
    versionPollTimer = setTimeout(async () => {
      await checkDeploymentVersion();
      scheduleVersionCheck();
    }, 60000);
  };
  const initialVersionCheck = () => {
    void checkDeploymentVersion();
    scheduleVersionCheck();
  };
  window.addEventListener('load', initialVersionCheck, { once: true });
  window.addEventListener('focus', () => {
    void checkDeploymentVersion();
    scheduleVersionCheck();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void checkDeploymentVersion();
      scheduleVersionCheck();
    } else {
      clearTimeout(versionPollTimer);
    }
  });
  window.addEventListener('online', () => void checkDeploymentVersion());

  // Native-feeling mobile pull-to-refresh: reuses in-page live refresh hooks first,
  // avoids duplicate requests, and never interferes with scrolling, modals, or drawers.
  if (window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window) {
    const indicator = document.createElement('div');
    indicator.className = 'pwa-refresh-indicator';
    indicator.setAttribute('role', 'status');
    indicator.setAttribute('aria-live', 'polite');
    indicator.innerHTML =
      '<span class="pwa-ptr-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M20 7v5h-5"/><path d="M4.9 9a8 8 0 0 1 13.2-2L20 12M4 17v-5h5"/><path d="M19.1 15a8 8 0 0 1-13.2 2L4 12"/></svg></span><span class="pwa-ptr-label">Pull to refresh</span>';
    document.body.appendChild(indicator);

    const THRESHOLD = 68;
    let startX = 0;
    let startY = 0;
    let pullDistance = 0;
    let trackingPull = false;
    let refreshing = false;
    const labelEl = indicator.querySelector('.pwa-ptr-label');

    const hasOpenOverlay = () =>
      Boolean(
        document.body.classList.contains('modal-open') ||
        document.querySelector(
          'dialog[open], #navLinks.open, .nav-profile-dropdown.open, .bottom-bar-menu.is-open, .event-modal:not(dialog):not(.hidden):not([hidden]), .calendar-modal:not(dialog):not(.hidden):not([hidden]), .mobile-dashboard-drawer.is-open'
        )
      );

    const hasScrolledAncestor = target => {
      let node = target instanceof Element ? target : null;
      while (node && node !== document.body && node !== document.documentElement) {
        const style = window.getComputedStyle(node);
        const overflowY = style.overflowY;
        if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight + 2 && node.scrollTop > 1) {
          return true;
        }
        node = node.parentElement;
      }
      return false;
    };

    const resetPull = () => {
      trackingPull = false;
      pullDistance = 0;
      indicator.classList.remove('is-active', 'is-ready', 'is-refreshing');
      indicator.style.setProperty('--pull-distance', '0px');
      indicator.style.setProperty('--pull-progress', '0');
      if (labelEl) labelEl.textContent = 'Pull to refresh';
    };

    const runSmartRefresh = async () => {
      if (window.miuRefreshPage && window.miuRefreshPage !== refreshPage) {
        if (!canRefresh()) return false;
        await window.miuRefreshPage();
        return 'in-page';
      }
      const isDashboard = Boolean(
        window.dashboardSync ||
        document.querySelector('.committee-dashboard-layout, #headDashboardView.active, #myFormsView.active, [data-reverse-attendance]')
      );
      if (isDashboard || window.miuLiveData?.invalidate) {
        if (!canRefresh()) return false;
        window.dispatchEvent(new CustomEvent('dashboard:refresh'));
        try {
          window.miuLiveData?.invalidate?.();
        } catch (_) {}
        try {
          await window.refreshHeaderAccountState?.();
        } catch (_) {}
        await new Promise(resolve => setTimeout(resolve, 650));
        return 'in-page';
      }
      return await refreshPage();
    };

    document.addEventListener(
      'touchstart',
      event => {
        if (refreshing || event.touches.length !== 1 || window.scrollY > 1 || hasOpenOverlay()) return;
        if (
          event.target.closest(
            '.mobile-dashboard-drawer, dialog, a, button, input, select, textarea, [contenteditable="true"], [data-no-pull-refresh], .feed-stories, .clubs-chips-scroller, .today-events-viewport'
          )
        )
          return;
        if (hasScrolledAncestor(event.target)) return;
        startX = event.touches[0].clientX;
        startY = event.touches[0].clientY;
        trackingPull = true;
      },
      { passive: true }
    );

    document.addEventListener(
      'touchmove',
      event => {
        if (!trackingPull || event.touches.length !== 1) return;
        const deltaX = event.touches[0].clientX - startX;
        const deltaY = event.touches[0].clientY - startY;
        if (deltaY <= 0 || Math.abs(deltaX) > Math.abs(deltaY) * 0.85 || window.scrollY > 1) {
          resetPull();
          return;
        }
        const damped = Math.min(96, Math.pow(deltaY, 0.86));
        pullDistance = damped;
        if (damped < 8) return;
        if (event.cancelable) event.preventDefault();
        const progress = Math.min(1, damped / THRESHOLD);
        indicator.classList.add('is-active');
        indicator.classList.toggle('is-ready', damped >= THRESHOLD);
        indicator.style.setProperty('--pull-distance', `${Math.round(14 + damped * 0.72)}px`);
        indicator.style.setProperty('--pull-progress', progress.toFixed(3));
        if (labelEl) labelEl.textContent = damped >= THRESHOLD ? 'Release to refresh' : 'Pull to refresh';
      },
      { passive: false }
    );

    document.addEventListener(
      'touchend',
      async () => {
        if (!trackingPull) return;
        const shouldRefresh = pullDistance >= THRESHOLD;
        trackingPull = false;
        if (!shouldRefresh) {
          resetPull();
          return;
        }
        refreshing = true;
        indicator.classList.add('is-active', 'is-refreshing');
        indicator.classList.remove('is-ready');
        indicator.style.setProperty('--pull-distance', '64px');
        if (labelEl) labelEl.textContent = 'Refreshing…';
        try {
          const result = await runSmartRefresh();
          if (result === 'in-page' || !result) {
            refreshing = false;
            resetPull();
          }
        } catch (_) {
          refreshing = false;
          resetPull();
        }
      },
      { passive: true }
    );
    document.addEventListener('touchcancel', resetPull, { passive: true });
  }

  // Prevent forms from appearing to submit while no server connection exists.
  document.addEventListener(
    'submit',
    event => {
      if (navigator.onLine) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      showOfflineNotice('Not sent: you are offline. Reconnect, then submit the form again.');
    },
    true
  );

  if ('serviceWorker' in navigator) {
    window.addEventListener(
      'load',
      () => {
        const isLocalDevelopment = ['localhost', '127.0.0.1', '::1'].includes(location.hostname);
        if (isLocalDevelopment) {
          Promise.all([
            navigator.serviceWorker
              .getRegistrations()
              .then(registrations =>
                Promise.all(
                  registrations
                    .filter(registration => new URL(registration.scope).pathname === '/')
                    .map(registration => registration.unregister())
                )
              ),
            caches
              .keys()
              .then(names => Promise.all(names.filter(name => name.startsWith('miu-clubs-static-')).map(name => caches.delete(name))))
          ]).catch(() => {});
          return;
        }
        // A new deployment installs a new worker; reload once so the app shows it without reinstalling.
        const hadController = !!navigator.serviceWorker.controller;
        let reloaded = false;
        // Never throw away a half-filled form: wait until the person leaves the screen, then reload.
        const reloadWhenSafe = () => {
          if (reloaded) return;
          if (!document.querySelector('form[data-miu-dirty="true"]') || document.visibilityState === 'hidden') {
            reloaded = true;
            location.reload();
            return;
          }
          document.addEventListener('visibilitychange', reloadWhenSafe, { once: true });
        };
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          if (!hadController) return;
          reloadWhenSafe();
        });
        navigator.serviceWorker
          .register('/sw.js', { scope: '/', updateViaCache: 'none' })
          .then(registration => {
            const check = () => registration.update().catch(() => {});
            document.addEventListener('visibilitychange', () => {
              if (document.visibilityState === 'visible') check();
            });
            window.addEventListener('online', check);
            check();
            // Hidden tabs skip the 5-minute tick; the visibilitychange handler above catches up when the tab is shown.
            setInterval(
              () => {
                if (!document.hidden) check();
              },
              5 * 60 * 1000
            );
          })
          .catch(error => {
            console.warn('PWA service worker registration failed:', error);
          });
      },
      { once: true }
    );
  }
})();
