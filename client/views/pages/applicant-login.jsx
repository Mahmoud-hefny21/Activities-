// The page at /pages/applicant-login.html, served by Express (services/platform/react-pages.js) from this file.
import { useEffect, useRef, useState } from 'react';
import { googleReturnTarget, studentReturnTarget } from '../../lib/return-target.mjs';
import { PasswordInput } from '../../components/shared/password-input.jsx';
import { asset, SiteHead } from '../../components/shared/page-head.jsx';
import { ClubBalloons } from '../../components/student/club-badges.jsx';
export const htmlProps = { lang: 'en' };

export const Head = () => <SiteHead title="Sign in · MIU Activities" styles={['pages/applicant-login', 'modal-controls']} />;

export function Body() {
  return (
    <>
      <div className="page-shell login-page">
        <div id="site-header"></div>
        <main className="app-container" data-react-root></main>
      </div>
      <div id="site-footer"></div>
      <script src={asset('/assets/js/google-signin-button.js')}></script>
      <script src={asset('/assets/js/layout.js')} defer></script>
      <script src={asset('/assets/js/theme.js')} defer></script>
    </>
  );
}

// React logic: renders into <main data-react-root>. Google sign-in only (popup, or full-page in in-app browsers and the
// installed app); on localhost also an email and password, to try the site. The administrator's are on /admin/login. The Google button itself comes
// from window.createMiuGoogleButton (/assets/js/google-signin-button.js).
const returnTarget = () => studentReturnTarget(window.location.search, window.location.origin);
// Set by the home page (Apply, Rate) when a staff account is signed in: those need a student account.
const studentRequired = () => new URLSearchParams(window.location.search).get('student') === '1';
// The student session check does not know staff and administrators, so they are asked for separately.
async function accountSignedIn() {
  try {
    const response = await fetch('/api/site/account-session', { cache: 'no-store' });
    return response.ok && (await response.json()).authenticated === true;
  } catch {
    return false;
  }
}
const STAFF_NOTE = 'Signed in as staff. Student actions require your MIU Google account.';

// Same wording as the header: "Sign In" the first time, "Login" once this browser has signed in before.
function signedInBefore() {
  try {
    return localStorage.getItem('miu:signed-in-before') === '1';
  } catch {
    return false;
  }
}

// Browsers that cannot open Google's popup: in-app browsers (Facebook, Instagram, WhatsApp, LINE,
// Android WebView) and the installed app. They use Google's full-page sign-in instead.
const googleNeedsRedirect = () =>
  /FBAN|FBAV|Instagram|WhatsApp|\bLine\/|; wv\)/.test(navigator.userAgent) ||
  Boolean(window.matchMedia?.('(display-mode: standalone)').matches) ||
  navigator.standalone === true;

// Back from Google's full-page sign-in (/api/student-auth/google/redirect) with an error: the
// server left the message in a short-lived cookie. Read it once and clear it.
let googleError = null;
function takeGoogleError() {
  if (googleError !== null) return googleError;
  googleError = readGoogleError();
  return googleError;
}
function readGoogleError() {
  const params = new URLSearchParams(window.location.search);
  if (!params.has('google_error')) return '';
  const stored = document.cookie
    .split(';')
    .map(part => part.trim())
    .find(part => part.startsWith('miu_google_error='));
  let message = 'Google sign-in did not finish. Try again.';
  try {
    if (stored) message = decodeURIComponent(stored.slice('miu_google_error='.length)) || message;
  } catch {
    /* keep the default */
  }
  document.cookie = 'miu_google_error=; Max-Age=0; Path=/; SameSite=Lax';
  params.delete('google_error');
  history.replaceState(null, '', `${window.location.pathname}${params.size ? `?${params}` : ''}`);
  return message;
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      ></path>
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      ></path>
      <path
        fill="#FBBC05"
        d="M5.27 14.29C5.02 13.57 4.89 12.8 4.89 12s.13-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      ></path>
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z"
      ></path>
    </svg>
  );
}

function LocalSignIn() {
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    setError('');
    try {
      const { email, password } = Object.fromEntries(new FormData(event.target));
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Sign-in failed. Try again.');
      window.location.replace(returnTarget());
    } catch (problem) {
      setError(problem.message);
    }
  }
  return (
    <form id="localLoginForm" onSubmit={submit}>
      <div className="login-divider">OR</div>
      <div className="field-group">
        <label htmlFor="localEmail">Email</label>
        <input id="localEmail" name="email" type="email" autoComplete="username" required />
      </div>
      <div className="field-group has-password-toggle">
        <label htmlFor="localPassword">Password</label>
        <PasswordInput id="localPassword" name="password" autoComplete="current-password" required />
      </div>
      <button className="primary-btn" type="submit">
        Log in
      </button>
      <p className="admin-feedback is-error" aria-live="polite">
        {error}
      </p>
    </form>
  );
}

export function App() {
  const [wording] = useState(() => (signedInBefore() ? 'Log in' : 'Sign in'));
  const [google, setGoogle] = useState(() => {
    const text = takeGoogleError();
    return { text, error: Boolean(text), busy: false };
  });
  const [fallback, setFallback] = useState(false);
  const [staffNote] = useState(studentRequired);
  const buttonHostRef = useRef(null);

  useEffect(() => {
    if (wording === 'Log in') document.title = 'Log in · MIU Activities';
  }, [wording]);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('google') === 'signed-in') {
      window.location.replace(returnTarget());
      return undefined;
    }
    let active = true;
    const showGoogleError = text => active && setGoogle({ text, error: true, busy: false });
    (async () => {
      const redirectMode = googleNeedsRedirect();
      try {
        const [configResponse, sessionResponse] = await Promise.all([
          fetch(
            redirectMode
              ? `/api/student-auth/google-config?${new URLSearchParams({ ux: 'redirect', returnTo: returnTarget() })}`
              : '/api/student-auth/google-config',
            { cache: 'no-store' }
          ),
          fetch('/api/student-auth/session?optional=1', { cache: 'no-store' })
        ]);
        // Already signed in: go where the visitor was heading. Club pages need a club account, so a student session must not bounce there and back.
        const pressedBack = performance.getEntriesByType?.('navigation')[0]?.type === 'back_forward';
        if (active && sessionResponse.status === 200 && pressedBack) {
          window.location.replace('/');
          return;
        } // The return page is the one just left.
        if (
          active &&
          sessionResponse.status === 200 &&
          !returnTarget().startsWith('/club-') &&
          returnTarget() !== window.location.pathname + window.location.search
        ) {
          window.location.replace(returnTarget());
          return;
        }
        // Staff go to the home page. Not when a page sent them here (?redirect=): it may need another account, and
        // leaving would only bring them back. Pressing Back onto this page is never such a case.
        if (
          sessionResponse.status !== 200 &&
          !studentRequired() &&
          (pressedBack || !new URLSearchParams(window.location.search).has('redirect')) &&
          (await accountSignedIn())
        ) {
          if (active) window.location.replace('/');
          return;
        }
        const config = await configResponse.json();
        if (!active) return;
        if (!configResponse.ok || !config.enabled || !config.clientId || !config.nonce) {
          if (config.message) showGoogleError(config.message);
          else setFallback(true);
          return;
        }
        if (!window.google?.accounts?.id) {
          await new Promise((resolve, reject) => {
            const script = document.createElement('script');
            // Without hl, the button is first in the browser's language and then changes to English.
            script.src = 'https://accounts.google.com/gsi/client?hl=en';
            script.async = true;
            script.onload = resolve;
            script.onerror = reject;
            document.head.append(script);
          });
        }
        const linkExistingAccount = sessionResponse.status === 200;
        const studentSession = linkExistingAccount ? await sessionResponse.json() : null;
        const onGoogleReady = () => {
          if (!active) return;
          if (!window.google?.accounts?.id) {
            setFallback(true);
            return;
          }
          const renderGoogleButton = window.createMiuGoogleButton(
            buttonHostRef.current,
            linkExistingAccount ? 'continue_with' : 'signin_with'
          );
          const initializeGoogle = googleConfig => {
            window.google.accounts.id.initialize({
              client_id: googleConfig.clientId,
              nonce: googleConfig.nonce,
              hd: 'miuegypt.edu.eg',
              // Linking an existing account stays popup-only: it needs this page's signed-in session.
              ...(redirectMode && !linkExistingAccount
                ? { ux_mode: 'redirect', login_uri: `${window.location.origin}/api/student-auth/google/redirect` }
                : {}),
              ...(studentSession?.email ? { login_hint: studentSession.email } : {}),
              error_callback: () => showGoogleError('Google sign-in was closed or could not be opened. Try again.'),
              callback: async credentialResponse => {
                if (!credentialResponse?.credential) {
                  showGoogleError('Google did not return a sign-in credential. Try again.');
                  return;
                }
                // Immediate feedback after choosing an account, and no double submit while the server checks it.
                setGoogle({ text: 'Signing you in…', error: false, busy: true });
                try {
                  const endpoint = linkExistingAccount ? '/api/student-auth/google/link' : '/api/student-auth/google';
                  const response = await fetch(endpoint, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ credential: credentialResponse.credential })
                  });
                  const result = await response.json();
                  if (!response.ok) throw new Error(result.message || 'Google sign-in failed.');
                  window.location.replace(
                    linkExistingAccount ? returnTarget() : googleReturnTarget(result, window.location.search, window.location.origin)
                  );
                } catch (error) {
                  showGoogleError(error.message);
                  try {
                    const refreshedResponse = await fetch('/api/student-auth/google-config', { cache: 'no-store' });
                    const refreshedConfig = await refreshedResponse.json();
                    if (!refreshedResponse.ok || !refreshedConfig.enabled)
                      throw new Error('Google could not prepare another sign-in check. Reload this page to try again.');
                    initializeGoogle(refreshedConfig);
                  } catch (refreshError) {
                    showGoogleError(`${error.message} ${refreshError.message}`);
                  }
                }
              }
            });
            renderGoogleButton();
          };
          initializeGoogle(config);
        };
        onGoogleReady();
      } catch {
        if (active) setFallback(true);
      }
    })();
    // Back/Forward restores this page from memory: check the session again.
    const recheck = async event => {
      if (!event.persisted) return;
      // With ?student=1 a staff account stays here; a student was sent back to the page just left.
      const signedIn = studentRequired()
        ? (await fetch('/api/student-auth/session?optional=1', { cache: 'no-store' }).catch(() => null))?.status === 200
        : await accountSignedIn();
      if (signedIn) window.location.replace('/');
      else window.location.reload();
    };
    window.addEventListener('pageshow', recheck);
    return () => {
      active = false;
      window.removeEventListener('pageshow', recheck);
    };
  }, []);

  return (
    <div className="login-scene">
      <div className="login-wrap">
        <h1 id="loginTitle">{wording}</h1> <p className="sub">Sign in with your MIU account.</p>{' '}
        <div id="googleLoginArea" className={google.busy ? 'is-busy' : undefined} aria-busy={google.busy ? 'true' : undefined}>
          <p id="googleLoginHint" className="login-foot" hidden={!staffNote}>
            {staffNote ? STAFF_NOTE : null}
          </p>{' '}
          <div id="googleLoginButton" className="miu-google-button" ref={buttonHostRef}></div>{' '}
          <button
            id="googleUnavailableButton"
            className="google-btn"
            type="button"
            hidden={!fallback}
            onClick={() => setGoogle({ text: 'Google sign-in is not enabled on this server.', error: true, busy: false })}
          >
            {' '}
            <GoogleIcon /> Sign in with Google{' '}
          </button>{' '}
          <p id="googleLoginFeedback" className={'admin-feedback' + (google.error ? ' is-error' : '')} aria-live="polite">
            {google.text}
          </p>
        </div>
        {['localhost', '127.0.0.1'].includes(window.location.hostname) && <LocalSignIn />}
        <hr className="login-rule" />
        <a className="login-contact" href="/pages/help.html">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M4 5h16v11H9l-5 4zM8 9h8m-8 3h5" />
          </svg>
          Help &amp; support
        </a>
      </div>
      <ClubBalloons />
    </div>
  );
}
