// The page at /pages/forgot-password.html, served by Express (services/platform/react-pages.js) from this file.
import { useRef, useState } from 'react';
import { asset, AppIcons, CoreScripts, CoreStyles, PageMeta } from '../../components/shared/page-head.jsx';
export const htmlProps = { "lang": "en" };

export function Head() {
  return (
    <>
      <PageMeta />
      <CoreScripts />
      <meta name="referrer" content="no-referrer" />
      <title>{"Forgot Password · MIU Activities"}</title>
      <CoreStyles />
      <AppIcons />
      <link rel="stylesheet" href={asset('/assets/css/pages/password-recovery.css')} />
      <script defer src={asset('/assets/js/pwa-register.js')}></script>
      <link rel="stylesheet" href={asset('/assets/css/modal-controls.css')} />
      <link rel="stylesheet" href={asset('/assets/css/site-polish.css')} />
      <link rel="stylesheet" href={asset('/assets/css/redesign.css')} />
    </>
  );
}

export function Body() {
  return (
    <>
      <div className="page-shell">
        <div id="site-header"></div>
        {' '}
        <main className="app-container" data-react-root></main>
      </div>
      {' '}
      <div id="site-footer"></div>
      <script src={asset('/assets/js/layout.js')} defer></script>
      <script src={asset('/assets/js/theme.js')} defer></script>
    </>
  );
}


// React logic: renders into <main data-react-root>.
export function App() {
  const formRef = useRef(null);
  const emailRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState({ text: '', error: false });

  async function submit(event) {
    event.preventDefault();
    setFeedback({ text: '', error: false });
    const emailInput = emailRef.current;
    if (!emailInput.checkValidity()) { emailInput.reportValidity(); return; }
    setBusy(true);
    try {
      const response = await fetch('/api/password-reset/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailInput.value.trim() })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Password recovery is temporarily unavailable.');
      setFeedback({ text: result.message, error: false });
      formRef.current.reset();
    } catch (error) {
      setFeedback({ text: error.message, error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="recovery-wrap" aria-labelledby="forgotTitle">
      <span className="admin-eyebrow">CLUB ACCOUNT RECOVERY</span>{' '}
      <h1 id="forgotTitle">Forgot Password?</h1>{' '}
      <p>Enter your club or dashboard email to receive a reset link.</p>{' '}
      <p className="recovery-note">Students sign in with MIU Google.</p>{' '}
      <form id="forgotPasswordForm" noValidate ref={formRef} onSubmit={submit}>
        <div className="field-group">
          <label htmlFor="recoveryEmail">Email address</label>{' '}
          <input id="recoveryEmail" name="email" type="email" autoComplete="email" maxLength="254" required ref={emailRef} />
        </div>{' '}
        <div className="recovery-actions">
          <button className="primary-btn" id="sendResetLinkBtn" type="submit" disabled={busy}>Send Reset Link</button>
        </div>
      </form>{' '}
      <p id="forgotPasswordFeedback" className={'admin-feedback recovery-feedback' + (feedback.error ? ' is-error' : '')} aria-live="polite">{feedback.text}</p>{' '}
      <a className="text-button recovery-back" href="/club-login">Back to Club Dashboard Login</a>
    </section>
  );
}
