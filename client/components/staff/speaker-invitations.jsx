// Speaker form invitations (Faculty Advisor and Dean dashboards): choose MIU or the hosting club, then share
// its permanent link or QR code (React port of supervisor-speaker-invitations.js and the invite half of speaker-review.js).
import { useEffect, useRef, useState } from 'react';
import { api } from '../../lib/helpers.js';

export function SpeakerLinkPanel({ children, titleId, ...props }) {
  return (
    <details className="speaker-link-panel" {...props}>
      <summary>
        <svg
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1" />
        </svg>
        <span id={titleId}>Create speaker link</span>
      </summary>
      {children}
    </details>
  );
}

export function SpeakerInvitations({ base, setupClassName = 'speaker-form-actions', lazyPanel = '' }) {
  const [clubs, setClubs] = useState(null);
  const [message, setMessage] = useState({ text: '', error: false });
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState('');
  const selectRef = useRef(null),
    urlRef = useRef(null),
    qrRef = useRef(null);
  const say = (text, error = false) => setMessage({ text, error });
  useEffect(() => {
    // The Faculty Advisor loads the clubs at once; the Dean after startup or when the panel opens (retrying after an error).
    let loaded = false;
    const load = () => {
      if (loaded) return;
      loaded = true;
      return api(`${base}/clubs`).then(setClubs, error => {
        if (lazyPanel) loaded = false;
        say(error.message, true);
      });
    };
    if (!lazyPanel) {
      load();
      return undefined;
    }
    const onPanel = event => {
      if (event.detail?.panelId === lazyPanel) load();
    };
    window.addEventListener('dashboard:panel-change', onPanel);
    if (window.siteStartup?.afterStartup) window.siteStartup.afterStartup(load);
    else load();
    return () => window.removeEventListener('dashboard:panel-change', onPanel);
  }, []);
  async function create(rotate) {
    const select = selectRef.current,
      clubId = Number(select.value);
    if (select.value === '' || !Number.isSafeInteger(clubId) || clubId < 0) {
      say('Choose MIU or a hosting club first.', true);
      select.focus();
      return;
    }
    setBusy(rotate ? 'rotate' : 'generate');
    say(rotate ? 'Creating a new permanent link…' : 'Preparing the permanent link…');
    try {
      const invite = await api(base, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clubId, rotate })
      });
      const fullUrl = new URL(invite.url, location.origin).href;
      urlRef.current.value = fullUrl;
      const qr = qrRef.current;
      qr.replaceChildren();
      try {
        await window.ensureQRCode();
        new window.QRCode(qr, { text: fullUrl, width: 180, height: 180, correctLevel: window.QRCode.CorrectLevel.M });
      } catch {
        const note = document.createElement('p');
        note.className = 'speaker-help';
        note.textContent = 'QR generation is unavailable in this browser. Copy and share the link above.';
        qr.append(note);
      }
      setReady(true);
      say(invite.reused ? 'The existing permanent link is ready.' : 'Link created.', false);
    } catch (error) {
      say(error.message, true);
    } finally {
      setBusy('');
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(urlRef.current.value);
      say('Permanent link copied.', false);
    } catch {
      urlRef.current.focus();
      urlRef.current.select();
      say('Select and copy the link above.', true);
    }
  }
  function downloadQr() {
    const canvas = qrRef.current.querySelector('canvas'),
      picture = qrRef.current.querySelector('img');
    const dataUrl = canvas?.toDataURL('image/png') || picture?.src;
    if (!dataUrl || !dataUrl.startsWith('data:image/')) return say('Generate the QR code before downloading it.', true);
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = 'miu-speaker-invitation-qr.png';
    link.click();
  }
  return (
    <>
      <span className="committee-label">SPEAKER INVITATIONS</span>
      <h2 id="deanSpeakerInviteTitle">Create a speaker form link</h2>
      <p className="speaker-help">Choose a host, then share the link.</p>
      <div className={setupClassName}>
        <label className="speaker-invite-club-select">
          Hosting organization
          <select
            id="deanSpeakerInviteClub"
            required
            ref={selectRef}
            onChange={() => {
              setReady(false);
              say('');
            }}
          >
            <option value="">{clubs ? 'Choose MIU or a club' : 'Choose a club'}</option>
            {clubs?.map(club => (
              <option key={club.id} value={String(club.id)}>
                {club.name}
              </option>
            ))}
          </select>
        </label>
        <button
          id="deanGenerateSpeakerInvite"
          className="primary-btn"
          type="button"
          disabled={busy === 'generate'}
          onClick={() => create(false)}
        >
          Generate link and QR
        </button>
      </div>
      <p
        id="deanSpeakerInviteMessage"
        className={'speaker-message' + (message.error ? ' is-error' : message.text ? ' is-success' : '')}
        role="status"
        aria-live="polite"
      >
        {message.text}
      </p>
      <div id="deanSpeakerInviteResult" className="speaker-invite-result" hidden={!ready}>
        <label>
          Permanent speaker form link
          <input id="deanSpeakerInviteUrl" type="url" readOnly ref={urlRef} />
        </label>
        <div className="speaker-form-actions">
          <button id="deanCopySpeakerInvite" className="secondary-btn" type="button" onClick={copy}>
            Copy link
          </button>
          <button id="deanDownloadSpeakerInviteQr" className="secondary-btn" type="button" onClick={downloadQr}>
            Download QR
          </button>
          <button
            id="deanRotateSpeakerInvite"
            className="secondary-btn"
            type="button"
            disabled={busy === 'rotate'}
            onClick={() => create(true)}
          >
            Revoke and create a new link
          </button>
        </div>
        <div id="deanSpeakerInviteQr" className="speaker-invite-qr" aria-label="QR code for speaker form link" ref={qrRef}></div>
      </div>
    </>
  );
}
