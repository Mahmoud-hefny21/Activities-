(function () {
  const toggle = document.getElementById('headerNotificationToggle');
  const status = document.getElementById('headerNotificationStatus');
  const emailToggle = document.getElementById('headerEmailNotificationToggle');
  const emailStatus = document.getElementById('headerEmailNotificationStatus');
  if (!toggle || !status || !emailToggle || !emailStatus) return;

  let oneSignalInstance = null;
  let initialization = null;
  let activeExternalId = '';
  let activeEmail = '';
  let emailEnabled = false;
  let emailSupported = true;
  let sdkUnavailable = false;
  let notificationConfigMissing = false;
  let sdkUnavailableMessage = '';
  let settingsLoading = false;
  let settingsError = '';
  let sessionRevision = 0;
  let currentSession = null;
  const reminderKey = 'miu-notification-reminder-at';
  const reminderDelay = 7 * 24 * 60 * 60 * 1000;
  let reminderAt = 0;
  let automaticAttempted = false;
  let permissionPending = false;
  let notificationOptions;
  try { reminderAt = Number(localStorage.getItem(reminderKey)) || 0; } catch {}

  function remindLater() {
    reminderAt = Date.now() + reminderDelay;
    try { localStorage.setItem(reminderKey, String(reminderAt)); } catch {}
    notificationOptions?.remove();
  }

  function notificationDue() {
    return Boolean(currentSession?.authenticated && oneSignalInstance?.Notifications.isPushSupported()
      && !oneSignalInstance.User.PushSubscription.optedIn
      && (typeof Notification === 'undefined' || Notification.permission !== 'denied')
      && Date.now() >= reminderAt);
  }

  async function requestWelcomePermission() {
    if (!notificationDue() || permissionPending) return;
    automaticAttempted = true;
    permissionPending = true;
    try {
      // Run optIn directly in the tap handler for browsers that require a user gesture.
      await oneSignalInstance.User.PushSubscription.optIn();
      if (!oneSignalInstance.User.PushSubscription.optedIn
        && (typeof Notification === 'undefined' || Notification.permission === 'default')) remindLater();
    } catch {
      remindLater();
    } finally {
      permissionPending = false;
      if (!notificationDue()) notificationOptions?.remove();
      render();
    }
  }

  function showNotificationOptions(dialog) {
    if (!notificationDue() || !dialog?.open || notificationOptions?.isConnected) return;
    notificationOptions = document.createElement('section');
    notificationOptions.className = 'startup-notification-options';
    notificationOptions.setAttribute('aria-label', 'Notifications');
    notificationOptions.innerHTML = `<p>Get alerts for club events and announcements.</p>
      <div class="account-photo-prompt-actions">
        <button type="button" data-notification-enable>Enable notifications</button>
        <button type="button" data-notification-later>Not now</button>
      </div>`;
    notificationOptions.querySelector('[data-notification-enable]').addEventListener('click', requestWelcomePermission);
    notificationOptions.querySelector('[data-notification-later]').addEventListener('click', remindLater);
    (dialog.querySelector('.site-dialog-body') || dialog).append(notificationOptions);
    dialog.addEventListener('close', () => {
      if (dialog.contains(notificationOptions)) notificationOptions.remove();
    }, { once: true });
  }

  function maybeShowNotificationWelcome() {
    showNotificationOptions(document.querySelector('.site-dialog[data-prompt][open], .notification-welcome-dialog[open]'));
  }

  window.addEventListener('miu:startup-prompt-open', event => showNotificationOptions(event.detail.dialog));
  document.addEventListener('click', event => {
    if (!event.isTrusted || automaticAttempted || !notificationDue()) return;
    if (event.target.closest?.('dialog, a[href], input, textarea, select, #headerNotificationToggle')) return;
    void requestWelcomePermission();
  }, true);

  function withTimeout(promise, milliseconds, code) {
    let timer;
    return Promise.race([
      promise,
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(code)), milliseconds); })
    ]).finally(() => clearTimeout(timer));
  }

  function announce(message, visible = false) {
    status.textContent = message;
    status.hidden = !message || !visible || toggle.hidden;
  }

  function render() {
    if (sdkUnavailable) {
      toggle.disabled = notificationConfigMissing;
      toggle.textContent = notificationConfigMissing ? 'Notifications unavailable' : 'Retry notifications';
      announce(sdkUnavailableMessage || 'Notification service could not be loaded. Try again in a moment.', true);
      emailToggle.disabled = true;
      emailToggle.textContent = 'Email updates unavailable';
      emailStatus.textContent = 'Email updates are not configured for this site yet.';
      emailStatus.hidden = !emailSupported;
      return;
    }
    if (settingsLoading) {
      toggle.disabled = true;
      toggle.textContent = 'Preparing notifications...';
      announce('Loading your secure notification settings...');
      emailToggle.disabled = true;
      emailToggle.textContent = 'Preparing email updates...';
      return;
    }
    if (settingsError) {
      toggle.disabled = false;
      toggle.textContent = 'Retry notifications';
      announce(settingsError, true);
      emailToggle.disabled = true;
      emailToggle.textContent = 'Email updates unavailable';
      emailStatus.textContent = settingsError;
      emailStatus.hidden = !emailSupported;
      return;
    }
    if (!oneSignalInstance) return;
    if (!activeExternalId) {
      toggle.disabled = true;
      toggle.textContent = 'Preparing notifications…';
      announce('Loading your secure notification settings…');
      emailToggle.disabled = true;
      emailToggle.textContent = 'Preparing email updates...';
      return;
    }
    emailToggle.hidden = !emailSupported;
    emailToggle.disabled = !emailSupported;
    emailToggle.textContent = emailEnabled ? 'Turn off email updates' : 'Turn on email updates';
    emailStatus.textContent = emailEnabled
      ? 'You will receive relevant club updates at your student account email.'
      : 'Email updates are off. Turn them on when you are ready.';
    emailStatus.hidden = !emailSupported;
    const supported = oneSignalInstance.Notifications.isPushSupported();
    const permissionDenied = typeof Notification !== 'undefined' && Notification.permission === 'denied';
    if (!supported) {
      toggle.disabled = true;
      toggle.textContent = 'Notifications unavailable';
      announce('This browser or device does not support web push notifications.', true);
      return;
    }
    const optedIn = Boolean(oneSignalInstance.User.PushSubscription.optedIn);
    toggle.disabled = permissionDenied;
    toggle.textContent = optedIn ? 'Turn off notifications' : permissionDenied ? 'Notifications blocked' : 'Turn on notifications';
    announce(permissionDenied
      ? 'Notifications are blocked in browser settings. Change this site’s permission there to enable them.'
      : optedIn ? 'You are subscribed to relevant club updates.' : 'Push notifications are off. You can turn them on when you are ready.',
    permissionDenied);
  }

  async function loadOneSignal() {
    if (initialization) return initialization;
    initialization = (async () => {
      const configResponse = await withTimeout(fetch('/api/notifications/config', {
        cache: 'no-store', siteStartupNonBlocking: true
      }), 10000, 'ONESIGNAL_CONFIG_TIMEOUT');
      if (!configResponse.ok) throw new Error(`NOTIFICATION_CONFIG_HTTP_${configResponse.status}`);
      const config = await configResponse.json();
      const originMismatch = config.origin && config.origin !== location.origin;
      if (!config.enabled || !config.appId || originMismatch) {
        sdkUnavailable = true;
        notificationConfigMissing = true;
        sdkUnavailableMessage = originMismatch ? 'Push notifications are unavailable on this address.' : 'Push notifications are not configured for this site yet.';
        render();
        return null;
      }
      notificationConfigMissing = false;

      window.OneSignalDeferred = window.OneSignalDeferred || [];
      let resolveSdk;
      let rejectSdk;
      let attemptActive = true;
      let script;
      let deferredHandler;
      const sdkReady = new Promise((resolve, reject) => { resolveSdk = resolve; rejectSdk = reject; });
      const removePendingInitialization = () => {
        attemptActive = false;
        if (Array.isArray(window.OneSignalDeferred) && deferredHandler) {
          const pendingIndex = window.OneSignalDeferred.indexOf(deferredHandler);
          if (pendingIndex !== -1) window.OneSignalDeferred.splice(pendingIndex, 1);
        }
        script?.remove();
      };
      deferredHandler = async (OneSignal) => {
        if (!attemptActive) return;
        try {
          await OneSignal.init({
            appId: config.appId,
            // Use an origin-root path so the same worker is found from nested dashboard URLs too.
            serviceWorkerPath: '/push/onesignal/OneSignalSDKWorker.js',
            serviceWorkerParam: { scope: '/push/onesignal/' },
            allowLocalhostAsSecureOrigin: ['localhost', '127.0.0.1'].includes(location.hostname)
          });
          resolveSdk(OneSignal);
        } catch (error) {
          rejectSdk(error);
        }
      };
      window.OneSignalDeferred.push(deferredHandler);

      script = document.createElement('script');
      script.src = 'https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';
      script.async = true;
      script.onerror = () => rejectSdk(new Error('The OneSignal SDK could not be downloaded. Check the network or content blocker and retry.'));
      document.head.appendChild(script);
      try {
        oneSignalInstance = await withTimeout(sdkReady, 12000, 'ONESIGNAL_SDK_TIMEOUT');
      } catch (error) {
        removePendingInitialization();
        throw error;
      }
      attemptActive = false;
      oneSignalInstance.User.PushSubscription.addEventListener('change', render);
      oneSignalInstance.Notifications.addEventListener('permissionChange', render);
      render();
      return oneSignalInstance;
    })().catch((error) => {
      const networkUnavailable = error.name === 'TypeError' || /^NOTIFICATION_CONFIG_(HTTP_|TIMEOUT)/.test(error.message);
      sdkUnavailableMessage = networkUnavailable
        ? 'The notification service could not be reached. Check the connection and retry.'
        : error.message === 'ONESIGNAL_SDK_TIMEOUT'
        ? 'OneSignal took too long to start. Check the connection and retry.'
        : (error.message || 'OneSignal could not start. Check the connection and retry.').slice(0, 220);
      if (!networkUnavailable) console.warn('Push notifications are currently unavailable:', error.name || 'Error', error.message || '');
      sdkUnavailable = true;
      render();
      return null;
    });
    return initialization;
  }

  async function setSession(session) {
    currentSession = session;
    emailSupported = session?.type === 'student';
    emailToggle.hidden = !emailSupported;
    emailStatus.hidden = !emailSupported;
    const revision = ++sessionRevision;
    if (!session?.authenticated || !['student', 'club', 'admin'].includes(session.type)) {
      if (oneSignalInstance && activeExternalId) {
        await oneSignalInstance.User.PushSubscription.optOut().catch(() => {});
        await oneSignalInstance.logout().catch(() => {});
        activeExternalId = '';
        activeEmail = '';
        emailEnabled = false;
      }
      settingsLoading = false;
      settingsError = '';
      render();
      return;
    }

    settingsLoading = true;
    settingsError = '';
    render();
    try {
      const OneSignal = await loadOneSignal();
      if (!OneSignal || revision !== sessionRevision) return;
      const identityResponse = await withTimeout(fetch('/api/notifications/identity', {
        cache: 'no-store', credentials: 'same-origin', siteStartupNonBlocking: true
      }), 10000, 'NOTIFICATION_IDENTITY_TIMEOUT');
      if (!identityResponse.ok) throw new Error(`NOTIFICATION_IDENTITY_HTTP_${identityResponse.status}`);
      const identity = await identityResponse.json();
      if (!identity.externalId) throw new Error('NOTIFICATION_IDENTITY_MISSING');
      if (revision !== sessionRevision) return;
      if (identity.externalId !== activeExternalId) {
        if (activeExternalId && activeEmail) await OneSignal.User.removeEmail(activeEmail).catch(() => {});
        await withTimeout(OneSignal.login(identity.externalId), 10000, 'ONESIGNAL_IDENTITY_TIMEOUT');
      }
      if (revision !== sessionRevision) {
        await OneSignal.User.PushSubscription.optOut().catch(() => {});
        await OneSignal.logout().catch(() => {});
        return;
      }
      emailSupported = identity.emailSupported !== false;
      activeExternalId = identity.externalId;
      activeEmail = identity.email || '';
      emailEnabled = Boolean(identity.emailNotificationsEnabled);
      if (emailEnabled && activeEmail) {
        await withTimeout(OneSignal.User.addEmail(activeEmail), 10000, 'ONESIGNAL_EMAIL_RESTORE_TIMEOUT').catch((error) => {
          console.warn('Email subscription could not be restored:', error.name || 'Error');
        });
      }
    } catch (error) {
      if (revision === sessionRevision) {
        settingsError = 'Notification settings could not be loaded. Check your connection and reload the page to try again.';
        if (activeExternalId && oneSignalInstance) {
          await oneSignalInstance.User.PushSubscription.optOut().catch(() => {});
          await oneSignalInstance.logout().catch(() => {});
          activeExternalId = '';
          activeEmail = '';
          emailEnabled = false;
        }
        console.warn('Notification settings could not be loaded:', error.name || 'Error');
      }
    } finally {
      if (revision === sessionRevision) {
        settingsLoading = false;
        render();
        maybeShowNotificationWelcome();
      }
    }
  }

  toggle.addEventListener('click', async () => {
    if (sdkUnavailable) {
      if (notificationConfigMissing) return;
      sdkUnavailable = false;
      sdkUnavailableMessage = '';
      initialization = null;
      await setSession(currentSession);
      return;
    }
    if (settingsError) {
      if (currentSession) await setSession(currentSession);
      else await prepareFirstVisitPrompt();
      return;
    }
    toggle.disabled = true;
    announce('Updating your notification preference…');
    let outcomeMessage = '';
    try {
      const OneSignal = await loadOneSignal();
      if (!OneSignal) return;
      if (OneSignal.User.PushSubscription.optedIn) {
        await OneSignal.User.PushSubscription.optOut();
        outcomeMessage = 'Push notifications are off for this browser.';
      } else if (typeof Notification !== 'undefined' && Notification.permission === 'denied') {
        outcomeMessage = 'Notifications are blocked in browser settings. Change this site’s permission there to enable them.';
      } else {
        await OneSignal.User.PushSubscription.optIn();
        outcomeMessage = Notification.permission === 'granted'
          ? 'Your notification preference has been updated.'
          : 'No permission was granted. You can try again whenever you are ready.';
      }
    } catch (error) {
      outcomeMessage = 'We could not update notifications right now. Please try again later.';
      console.warn('Push preference update failed:', error.name || 'Error');
    } finally {
      render();
      if (outcomeMessage) announce(outcomeMessage, true);
    }
  });

  emailToggle.addEventListener('click', async () => {
    if (!emailSupported) return;
    emailToggle.disabled = true;
    emailStatus.textContent = 'Updating your email preference...';
    emailStatus.hidden = !emailSupported;
    try {
      const OneSignal = await loadOneSignal();
      if (!OneSignal || !activeExternalId || !activeEmail) throw new Error('EMAIL_IDENTITY_UNAVAILABLE');
      const enabled = !emailEnabled;
      if (enabled) await OneSignal.User.addEmail(activeEmail);
      const response = await fetch('/api/notifications/email-preference', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled })
      });
      if (!response.ok) {
        if (enabled) await OneSignal.User.removeEmail(activeEmail).catch(() => {});
        throw new Error('PREFERENCE_SAVE_FAILED');
      }
      emailEnabled = enabled;
      if (!enabled) await OneSignal.User.removeEmail(activeEmail).catch(() => {});
    } catch (error) {
      emailStatus.textContent = 'We could not update your email preference. Please try again.';
      console.warn('Email notification preference update failed:', error.name || 'Error');
    } finally {
      render();
    }
  });

  window.miuPushNotifications = {
    setSession,
    async logout() {
      sessionRevision += 1;
      if (oneSignalInstance && activeExternalId) {
        await oneSignalInstance.User.PushSubscription.optOut().catch(() => {});
        await oneSignalInstance.logout().catch(() => {});
      }
      activeExternalId = '';
      activeEmail = '';
      emailEnabled = false;
      render();
    }
  };

  window.addEventListener('miu:push-account-session-changed', (event) => setSession(event.detail).catch(() => {}));
  async function prepareFirstVisitPrompt() {
    try {
      let session = window.__miuAccountSession;
      if (!session) {
        if (typeof window.__miuAccountSessionRequest === 'function') {
          session = await window.__miuAccountSessionRequest();
        } else {
          const response = await fetch('/api/site/account-session', {
            cache: 'no-store', credentials: 'same-origin', siteStartupNonBlocking: true
          });
          if (response.ok) session = await response.json();
        }
      }
      if (session) await setSession(session);
      const OneSignal = await loadOneSignal();
      if (OneSignal) maybeShowNotificationWelcome();
    } catch (error) {
      if (currentSession) return;
      settingsError = 'Notification settings could not be reached. Check your connection and retry.';
      render();
    }
  }

  if (window.__miuAccountSession) setSession(window.__miuAccountSession).catch(() => {});
  prepareFirstVisitPrompt();
})();
