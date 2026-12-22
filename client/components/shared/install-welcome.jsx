import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const storageKey = 'miu-install-welcome-seen';

function seen() {
  try { return localStorage.getItem(storageKey); }
  catch { try { return sessionStorage.getItem(storageKey); } catch { return false; } }
}

function remember() {
  try { localStorage.setItem(storageKey, 'seen'); }
  catch { try { sessionStorage.setItem(storageKey, 'seen'); } catch { /* Session-only fallback. */ } }
}

function InstallDialog({ dialog, installed, ios, promptEvent }) {
  const [label] = useState(() => promptEvent.current ? 'Install app' : ios && navigator.share ? 'Add to Home Screen' : 'How to install');
  const [feedback, setFeedback] = useState('');
  const [disabled, setDisabled] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [dismissLabel, setDismissLabel] = useState('Maybe later');

  useLayoutEffect(() => {
    window.queueSitePrompt('install', dialog.current, {
      eligible: () => !seen() && !installed(),
      onOpen: remember
    });
  }, [dialog, installed]);

  async function install() {
    if (!promptEvent.current) {
      if (ios && typeof navigator.share === 'function') {
        setDisabled(true);
        try {
          await navigator.share({ title: 'MIU Activities', url: location.href });
          dialog.current.close();
        } catch (error) {
          if (error?.name !== 'AbortError') {
            setFeedback('Could not open the iOS install options. Use Safari Share, then Add to Home Screen.');
          }
        } finally { setDisabled(false); }
        return;
      }
      setFeedback('On iPhone or iPad, open this site in Safari, tap Share, then Add to Home Screen, and tap Add.');
      setHidden(true);
      setDismissLabel('Got it');
      return;
    }

    setDisabled(true);
    const currentPrompt = promptEvent.current;
    promptEvent.current = null;
    try {
      await currentPrompt.prompt();
      const choice = await currentPrompt.userChoice;
      if (choice?.outcome === 'accepted') setFeedback('MIU Activities is being installed on your device.');
      dialog.current.close();
    } catch {
      setFeedback('Installation could not start. Try the install option in your browser menu.');
      setHidden(true);
    }
  }

  return createPortal(
    <dialog ref={dialog} className="notification-welcome-dialog" aria-labelledby="installWelcomeTitle">
      <div className="notification-welcome-icon" aria-hidden="true">{'\u21e9'}</div>
      <h2 id="installWelcomeTitle">Install MIU Activities</h2>
      <p>Keep MIU Activities on your home screen or desktop for quick access.</p>
      <p className="notification-welcome-feedback" role="status" aria-live="polite">{feedback}</p>
      <div className="notification-welcome-actions">
        <button className="notification-welcome-enable" type="button" onClick={install} disabled={disabled} hidden={hidden}>{label}</button>
        <button className="notification-welcome-later" type="button" onClick={() => dialog.current.close()}>{dismissLabel}</button>
      </div>
    </dialog>,
    document.body
  );
}

export function InstallWelcome() {
  const promptEvent = useRef(null);
  const dialog = useRef(null);
  const [settings, setSettings] = useState(null);

  useEffect(() => {
    if (!['/', '/index.html'].includes(location.pathname)) return;
    const standalone = window.matchMedia('(display-mode: standalone)');
    const installed = () => standalone.matches || navigator.standalone === true;
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent)
      || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    let shown = false;
    let timer;

    function show() {
      if (shown || seen() || installed() || (!promptEvent.current && !ios)) return;
      if (!document.body || document.visibilityState !== 'visible'
        || document.documentElement.classList.contains('site-startup-pending')
        || document.querySelector('dialog[open], .modal.show, .modal.is-open')) return;
      shown = true;
      observer.disconnect();
      setSettings({ ios, installed });
    }

    function schedule() {
      clearTimeout(timer);
      timer = setTimeout(show, 1500);
    }

    function onPrompt(event) {
      if (installed() || seen()) return;
      event.preventDefault();
      promptEvent.current = event;
      schedule();
    }

    function onInstalled() {
      remember();
      promptEvent.current = null;
      dialog.current?.close();
      observer.disconnect();
      clearTimeout(timer);
    }

    const observer = new MutationObserver(schedule);
    if (!seen() && !installed()) {
      observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['open', 'class'] });
    }
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    document.addEventListener('visibilitychange', schedule);
    schedule();

    return () => {
      observer.disconnect();
      clearTimeout(timer);
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
      document.removeEventListener('visibilitychange', schedule);
    };
  }, []);

  return settings && <InstallDialog dialog={dialog} promptEvent={promptEvent} {...settings} />;
}
