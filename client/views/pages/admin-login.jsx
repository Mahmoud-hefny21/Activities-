// The page at /pages/admin-login.html, served by Express (services/platform/react-pages.js) from this file.
import { useEffect, useRef, useState } from 'react';
import { adminDestination } from '../../lib/return-target.mjs';
import { PasswordInput } from '../../components/shared/password-input.jsx';
import { asset, CoreScripts, SiteFont } from '../../components/shared/page-head.jsx';
import { MIU_LOGO } from '../../lib/brand.js';
export const htmlProps = { lang: 'en' };

export function Head() {
  return (
    <>
      <meta charSet="utf-8" />
      <CoreScripts />
      <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
      <meta name="robots" content="noindex,nofollow" />
      <title>{'Admin sign in | MIU Activities'}</title>
      <SiteFont />
      <script src={asset('/assets/js/inline-actions.js')} defer></script>
      <link rel="stylesheet" href={asset('/assets/css/base.css')} />
      <link rel="stylesheet" href={asset('/assets/css/responsive.css')} />
      <link rel="stylesheet" href={asset('/assets/css/dark-theme.css')} />
      <link rel="icon" href="https://res.cloudinary.com/dksecydgj/image/upload/v1796119910/miu-activities/static/pics/pwa-icon-192.png" />
      <link
        rel="apple-touch-icon"
        href="https://res.cloudinary.com/dksecydgj/image/upload/v1796119910/miu-activities/static/pics/pwa-icon-192.png"
      />
      <meta name="apple-mobile-web-app-title" content="MIU Activities" />
      <meta name="application-name" content="MIU Activities" />
      <script src={asset('/assets/js/layout.js')} defer></script>
      <script src={asset('/assets/js/google-signin-button.js')} defer></script>
      <script src={asset('/assets/js/pwa-register.js')} defer></script>
      <link rel="stylesheet" href={asset('/assets/css/pages/applicant-login.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/admin-login.css')} />
      <script src={asset('/assets/js/theme.js')} defer></script>
      <link rel="stylesheet" href={asset('/assets/css/shared-controls.css')} />
      <link rel="stylesheet" href={asset('/assets/css/site-theme.css')} />
    </>
  );
}

export function Body() {
  return (
    <>
      <div className="page-shell">
        <div id="site-header"></div>
        <main className="app-container" data-react-root></main>
      </div>
      <div id="site-footer"></div>
    </>
  );
}

// React logic: renders into <main data-react-root>. Admin sign-in with email + password (or the
// one-time account setup on a local computer), and Google sign-in for authorized MIU accounts.
const destination = () => adminDestination(window.location.search);
let googleSdk;
const loadGoogleSdk = () =>
  (googleSdk ||= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client?hl=en';
    script.async = true;
    script.onload = resolve;
    script.onerror = () => {
      googleSdk = null;
      reject(new Error('Google sign-in could not load. Check your connection and try again.'));
    };
    document.head.append(script);
  }));

function GoogleSignIn({ start }) {
  const hostRef = useRef(null);
  const signingIn = useRef(false);
  const [feedback, setFeedback] = useState({ text: '', error: false });
  // Starts once the access check has answered, as before.
  useEffect(() => {
    if (!start) return undefined;
    let active = true;
    const show = (text, error = false) => active && setFeedback({ text, error });
    show('Loading Google sign-in…');
    (async () => {
      try {
        const configResponse = await fetch('/api/student-auth/google-config', { cache: 'no-store' });
        const config = await configResponse.json();
        if (!configResponse.ok || !config.enabled || !config.clientId || !config.nonce) {
          show(config.message || 'Google sign-in is not configured on this server. Use your admin email and password.');
          return;
        }
        if (!window.google?.accounts?.id) await loadGoogleSdk();
        if (!window.google?.accounts?.id) throw new Error('Google sign-in could not start. Refresh the page and try again.');
        if (!active) return;
        window.google.accounts.id.initialize({
          client_id: config.clientId,
          nonce: config.nonce,
          hd: 'miuegypt.edu.eg',
          error_callback: () => show('Google sign-in was closed or could not be opened. Try again or use your email and password.', true),
          callback: async credentialResponse => {
            if (signingIn.current) return;
            if (!credentialResponse?.credential) {
              show('Google did not return a sign-in credential. Try again or use your email and password.', true);
              return;
            }
            signingIn.current = true;
            show('Checking your authorized MIU account…');
            try {
              const response = await fetch('/api/student-auth/google', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ credential: credentialResponse.credential })
              });
              const result = await response.json().catch(() => ({}));
              if (!response.ok || result.authenticated !== true) throw new Error(result.message || 'Google sign-in failed.');
              const target = result.redirect || '/admin';
              const redirect = new URL(
                target === '/admin' || ['admin', 'software_development'].includes(result.role) ? destination() : target,
                window.location.origin
              );
              if (redirect.origin !== window.location.origin) throw new Error('The sign-in destination is invalid.');
              window.location.assign(`${redirect.pathname}${redirect.search}${redirect.hash}`);
            } catch (error) {
              show(error.message || 'Google sign-in failed. Try again.', true);
              signingIn.current = false;
            }
          }
        });
        hostRef.current.replaceChildren();
        window.createMiuGoogleButton(hostRef.current)();
        show('');
      } catch (error) {
        show(error.message || 'Google sign-in is temporarily unavailable.', true);
      }
    })();
    return () => {
      active = false;
    };
  }, [start]);
  return (
    <div className="admin-google-signin">
      <div className="login-divider" aria-hidden="true">
        <span>OR</span>
      </div>{' '}
      <div id="adminGoogleButton" className="miu-google-button" ref={hostRef}></div>{' '}
      <p id="adminGoogleFeedback" className={'admin-feedback' + (feedback.error ? ' is-error' : '')} aria-live="polite">
        {feedback.text}
      </p>
    </div>
  );
}

export function App() {
  // null until the server says whether access is configured; then sign-in or first-account setup.
  const [mode, setMode] = useState(null);
  const [busy, setBusy] = useState(true);
  const [blocked, setBlocked] = useState(false);
  const [feedback, setFeedback] = useState({ text: '', error: false });
  const formRef = useRef(null);
  const setup = mode === 'setup';

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await fetch('/api/admin/session', { cache: 'no-store' });
        const session = await response.json();
        if (!response.ok) throw new Error(session.message || 'Admin access is temporarily unavailable. Refresh to try again.');
        if (!active) return;
        if (session.authenticated) {
          window.location.replace(destination());
          return;
        }
        const canSetup = !session.configured && session.localSetupAllowed;
        setMode(canSetup ? 'setup' : 'signin');
        const unavailable = !session.configured && !canSetup;
        setBlocked(unavailable);
        setBusy(unavailable);
        if (unavailable) setFeedback({ text: 'An administrator must configure access before sign-in is available.', error: true });
      } catch (error) {
        if (active) setFeedback({ text: error.message || 'Could not check admin access. Refresh to try again.', error: true });
      }
    })();
    const recheck = event => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener('pageshow', recheck);
    return () => {
      active = false;
      window.removeEventListener('pageshow', recheck);
    };
  }, []);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setFeedback({ text: 'Signing in…', error: false });
    const fields = formRef.current.elements;
    const payload = { email: fields.email.value.trim(), password: fields.password.value };
    if (setup) payload.confirmPassword = fields.confirmPassword.value;
    try {
      const response = await fetch(setup ? '/api/admin/setup' : '/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Admin sign-in failed.');
      if (result.authenticated !== true || (setup && result.savedToDatabase !== true))
        throw new Error('The server did not confirm administrator access.');
      window.location.replace(destination());
    } catch (error) {
      setFeedback({ text: error.message, error: true });
      setBusy(false);
    }
  }

  return (
    <section id="adminLoginView" className="view active">
      <div className="login-wrap admin-signin">
        <img className="club-login-miu-logo" src={MIU_LOGO} width="1940" height="800" alt="MIU logo" />{' '}
        <h1 id="adminLoginTitle">{mode === null ? 'Admin access' : setup ? 'Create your admin account' : 'Admin access'}</h1>{' '}
        <p id="adminLoginMessage" className="sub">
          {setup ? 'Create the first administrator account.' : 'Sign in to continue.'}
        </p>{' '}
        <form id="adminLoginForm" ref={formRef} onSubmit={submit} data-setup={mode === null ? undefined : String(setup)}>
          <div className="field-group">
            <label htmlFor="adminEmailInput">Email</label>{' '}
            <input
              id="adminEmailInput"
              name="email"
              type="email"
              autoComplete="username"
              maxLength="254"
              placeholder="e.g. name@miuegypt.edu.eg"
              required
            />
          </div>{' '}
          <div className="field-group has-password-toggle">
            <label htmlFor="adminPasswordInput">Password</label>{' '}
            <PasswordInput
              id="adminPasswordInput"
              name="password"
              autoComplete={setup ? 'new-password' : 'current-password'}
              placeholder="••••••••"
              required
            />
          </div>{' '}
          <div id="adminConfirmRow" className={'field-group has-password-toggle' + (setup ? '' : ' hidden')}>
            <label htmlFor="adminConfirmInput">Confirm password</label>{' '}
            <PasswordInput id="adminConfirmInput" name="confirmPassword" autoComplete="new-password" required={setup} />
          </div>{' '}
          <button id="adminLoginSubmit" className="primary-btn" type="submit" disabled={busy || blocked}>
            {mode === null ? 'Unlock dashboard' : setup ? 'Create account and continue' : 'Sign in'}
          </button>
        </form>{' '}
        <GoogleSignIn start={mode !== null} />{' '}
        <p id="adminLoginFeedback" className={'admin-feedback' + (feedback.error ? ' is-error' : '')} aria-live="polite">
          {feedback.text}
        </p>{' '}
        <p className="login-foot">
          Back to home page?{' '}
          <a className="login-foot-link" href="/">
            Click here
          </a>
        </p>
      </div>
    </section>
  );
}
