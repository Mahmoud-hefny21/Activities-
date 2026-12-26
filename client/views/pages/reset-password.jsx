// The page at /pages/reset-password.html, served by Express (services/platform/react-pages.js) from this file.
import { useRef, useState } from 'react';
import { PasswordInput } from '../../components/shared/password-input.jsx';
import { pageFrame, SiteHead } from '../../components/shared/page-head.jsx';
export const htmlProps = { "lang": "en" };

export const Head = () => (
  <SiteHead title="Reset Password · MIU Activities"
    meta={<meta name="referrer" content="no-referrer" />}
    styles={['pages/password-recovery', 'modal-controls']} />
);

export const Body = () => pageFrame('app-container');

// React logic: renders into <main data-react-root>. The reset token is read once and removed
// from the address bar, so it is not kept in history or shown on screen.
let resetToken = null;
function takeResetToken() {
  if (resetToken === null) {
    resetToken = new URL(window.location.href).searchParams.get('token') || '';
    window.history.replaceState(null, '', window.location.pathname);
  }
  return resetToken;
}

export function App() {
  const [token] = useState(takeResetToken);
  const newRef = useRef(null);
  const confirmRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const [feedback, setFeedback] = useState(token ? { text: '', error: false }
    : { text: 'This password reset link is no longer valid. Please request a new one.', error: true });

  async function submit(event) {
    event.preventDefault();
    setFeedback({ text: '', error: false });
    const newPassword = newRef.current;
    const confirmPassword = confirmRef.current;
    if (!newPassword.checkValidity()) { newPassword.reportValidity(); return; }
    if (newPassword.value !== confirmPassword.value) {
      setFeedback({ text: 'Passwords do not match.', error: true });
      confirmPassword.focus();
      return;
    }
    setBusy(true);
    try {
      const response = await fetch('/api/password-reset/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword: newPassword.value, confirmPassword: confirmPassword.value })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not reset the password.');
      setDone(result.message);
    } catch (error) {
      setFeedback({ text: error.message, error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="recovery-wrap" aria-labelledby="resetTitle">
      <span className="admin-eyebrow">ACCOUNT RECOVERY</span>{' '}
      <h1 id="resetTitle">Reset password</h1>{' '}
      <p id="resetIntro">{done || 'Choose a new password for your account.'}</p>{' '}
      <form id="resetPasswordForm" noValidate hidden={!token || Boolean(done)} onSubmit={submit}>
        <div className="field-group has-password-toggle">
          <label htmlFor="newPassword">New password</label>{' '}
          <PasswordInput id="newPassword" name="newPassword" autoComplete="new-password" minLength="12" maxLength="200" required ref={newRef} />
        </div>{' '}
        <div className="field-group has-password-toggle">
          <label htmlFor="confirmNewPassword">Confirm new password</label>{' '}
          <PasswordInput id="confirmNewPassword" name="confirmPassword" autoComplete="new-password" minLength="12" maxLength="200" required ref={confirmRef} />
        </div>{' '}
        <div className="recovery-actions">
          <button className="primary-btn" id="resetPasswordBtn" type="submit" disabled={busy}>Reset password</button>
        </div>
      </form>{' '}
      <p id="resetPasswordFeedback" className={'admin-feedback recovery-feedback' + (feedback.error ? ' is-error' : '')} aria-live="polite">{feedback.text}</p>{' '}
      <a className="text-button recovery-back" href="/pages/forgot-password.html">Request a new reset link</a>{' '}
      <a id="resetBackToLogin" className={'text-button recovery-back' + (done ? '' : ' hidden')} href="/club-login">Sign in with your new password</a>
    </section>
  );
}
