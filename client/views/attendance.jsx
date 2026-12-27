// The page at /attendance.html, served by Express (services/platform/react-pages.js) from this file.
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppIcons, asset, CoreScripts, SiteFont } from '../components/shared/page-head.jsx';
import { MIU_LOGO } from '../lib/brand.js';
export const htmlProps = { lang: 'en' };

export function Head() {
  return (
    <>
      <link rel="manifest" href="/manifest.webmanifest" />
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
      <CoreScripts />
      <meta name="referrer" content="no-referrer" />
      <title>{'Event attendance · MIU Activities'}</title>
      <SiteFont />
      <link rel="stylesheet" href={asset('/assets/css/base.css')} />
      <link rel="stylesheet" href={asset('/assets/css/responsive.css')} />
      <link rel="stylesheet" href={asset('/assets/css/dark-theme.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/attendance.css')} />
      <script defer src={asset('/assets/js/pwa-register.js')}></script>
      <link rel="stylesheet" href={asset('/assets/css/modal-controls.css')} />
      <AppIcons />
      <link rel="stylesheet" href={asset('/assets/css/shared-controls.css')} />
      <link rel="stylesheet" href={asset('/assets/css/site-theme.css')} />
    </>
  );
}

export function Body() {
  return (
    <>
      <main className="club-login-panel attendance-checkin" data-react-root></main>
      <script src={asset('/assets/js/layout.js')} defer></script>
      <script src={asset('/assets/js/theme.js')} defer></script>
      <script src={asset('/assets/js/inline-actions.js')} defer></script>
    </>
  );
}

// React logic: renders into <main data-react-root>. A student opens this from an event QR code:
// it shows the event, signs them in first if needed, then records their attendance.

export function App() {
  const { token, qrCode } = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return { token: params.get('token') || '', qrCode: params.get('code') || '' };
  }, []);
  const validToken = /^[A-Za-z0-9_-]{40,60}$/.test(token);
  const api = useMemo(
    () =>
      window.MiuUI.createJsonClient({
        defaults: { cache: 'no-store' },
        fallbackMessage: 'Could not confirm attendance.',
        tolerateInvalidJson: true,
        includeStatus: true
      }),
    []
  );
  const [title, setTitle] = useState(validToken ? 'Confirm your attendance' : 'QR code unavailable');
  const [details, setDetails] = useState(
    validToken ? 'Loading attendance details…' : 'This attendance link is invalid. Ask the club for a current QR code.'
  );
  const [account, setAccount] = useState('');
  const [signInHref, setSignInHref] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ended, setEnded] = useState(false); // the club pressed "End attendance": check-out only
  const [feedback, setFeedback] = useState({ text: '', error: false });
  const formRef = useRef(null);

  useEffect(() => {
    if (!validToken) return undefined;
    let timer;
    let active = true;
    const scanUrl = new URL(`/api/attendance/${encodeURIComponent(token)}`, window.location.origin);
    if (qrCode) scanUrl.searchParams.set('code', qrCode);
    api(scanUrl.toString())
      .then(async event => {
        if (!active) return;
        setDetails(
          [
            event.itemType === 'booth' ? 'Booth' : 'Event',
            event.eventTitle,
            event.clubName,
            event.eventDate,
            window.formatSiteTime(event.eventTime)
          ]
            .filter(Boolean)
            .join(' · ')
        );
        if (event.attendanceEnded === true) {
          setEnded(true);
          setTitle('Check-in has ended. You can still check out');
        }
        const session = await api('/api/student-auth/session');
        if (!active) return;
        setAccount(`Signed in as ${session.name} (${session.email})`);
        setFormOpen(true);
      })
      .catch(error => {
        if (!active) return;
        if (error.status === 401) {
          setTitle('Sign in required');
          const href = `/pages/applicant-login.html?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`;
          setSignInHref(href);
          // Attendance uses the signed-in account's name, MIU ID and email, so go straight to sign-in and come back here.
          setDetails('Taking you to sign in with your MIU account…');
          timer = setTimeout(() => window.location.assign(href), 900);
          return;
        }
        setTitle('Attendance unavailable');
        setDetails(error.message);
      });
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [api, token, qrCode, validToken]);

  async function submit(event) {
    event.preventDefault();
    // "Check out" submits the same form: it closes this student's own check-in, from the same device.
    const checkout = event.nativeEvent?.submitter?.value === 'checkout';
    setFeedback({ text: checkout ? 'Saving check-out…' : 'Saving attendance…', error: false });
    setBusy(true);
    try {
      const result = await api(`/api/attendance/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(checkout ? { action: 'checkout' } : { note: new FormData(formRef.current).get('note') })
      });
      if (result?.savedToDatabase !== true)
        throw new Error(checkout ? 'Could not confirm your check-out was recorded.' : 'Could not confirm your attendance was recorded.');
      setFeedback({ text: result.message, error: false });
      setFormOpen(false);
    } catch (error) {
      setFeedback({ text: error.message, error: true });
      setBusy(false);
    }
  }

  return (
    <>
      <img className="club-login-miu-logo" src={MIU_LOGO} width="1940" height="800" alt="MIU logo" />{' '}
      <span className="admin-eyebrow">EVENT CHECK-IN</span> <h1 id="attendanceTitle">{title}</h1>{' '}
      <p id="attendanceEventDetails">{details}</p>{' '}
      <p id="attendanceAccountDetails" className={account ? '' : 'hidden'}>
        {account}
      </p>{' '}
      <a
        id="attendanceSignInLink"
        className={'primary-btn' + (signInHref ? '' : ' hidden')}
        href={signInHref || '/pages/applicant-login.html'}
      >
        Sign in to check in
      </a>{' '}
      <form id="attendanceCheckinForm" className={formOpen ? '' : 'hidden'} ref={formRef} onSubmit={submit}>
        <label hidden={ended}>
          Note (optional)
          <textarea name="note" maxLength="500" placeholder="Add a note if needed" />
        </label>{' '}
        <button id="attendanceSubmitButton" className="primary-btn" type="submit" disabled={busy} hidden={ended}>
          Attend
        </button>{' '}
        <button id="attendanceCheckoutButton" className="secondary-btn" type="submit" value="checkout" formNoValidate disabled={busy}>
          Check out
        </button>
      </form>{' '}
      <p id="attendanceCheckinFeedback" className={'admin-feedback' + (feedback.error ? ' is-error' : '')} role="status" aria-live="polite">
        {feedback.text}
      </p>
    </>
  );
}
