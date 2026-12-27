// The page at /speaker-intake.html, served by Express (services/platform/react-pages.js) from this file.
import { useEffect, useRef, useState } from 'react';
import { asset, AppIcons, PageMeta, SiteFont } from '../components/shared/page-head.jsx';
import { MIU_SEAL_SMALL } from '../lib/brand.js';
import { api } from '../lib/helpers.js';
export const htmlProps = { lang: 'en' };

export function Head() {
  return (
    <>
      <PageMeta />
      <meta name="robots" content="noindex, nofollow" />
      <title>{'Speaker proposal · MIU Activities'}</title>
      <SiteFont />
      <script src={asset('/assets/js/inline-actions.js')} defer></script>
      <link rel="stylesheet" href={asset('/assets/css/base.css')} />
      <link rel="stylesheet" href={asset('/assets/css/responsive.css')} />
      <link rel="stylesheet" href={asset('/assets/css/dark-theme.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/speaker-requests.css')} />
      <script defer src={asset('/assets/js/pwa-register.js')}></script>
      <link rel="stylesheet" href={asset('/assets/css/modal-controls.css')} />
      <AppIcons />
      <link rel="stylesheet" href={asset('/assets/css/shared-controls.css')} />
      <link rel="stylesheet" href={asset('/assets/css/site-theme.css')} />
      <script src={asset('/assets/js/theme.js')} defer></script>
    </>
  );
}

export function Body() {
  return (
    <>
      <header className="topbar-nav speaker-public-header">
        <div className="topbar-container speaker-public-header-inner">
          <div className="speaker-public-brand" aria-label="Misr International University Clubs">
            <img className="brand-logo" src={MIU_SEAL_SMALL} alt="Misr International University logo" />
            <span className="speaker-public-brand-copy">University speaker request</span>
          </div>
          <div className="nav-right" aria-label="Display settings"></div>
        </div>
      </header>
      <main className="app-container speaker-page speaker-intake-page" data-react-root></main>
      <footer className="speaker-public-footer">
        <div className="speaker-public-footer-inner">
          <div className="speaker-public-footer-brand">
            <span className="speaker-public-footer-logo">
              <img src={MIU_SEAL_SMALL} alt="" />
            </span>
            <span className="speaker-public-footer-brand-copy">
              <strong>Misr International University</strong>
            </span>
          </div>
          <div className="speaker-public-footer-bottom">
            <p className="speaker-public-copyright">© 2026 Misr International University. All rights reserved.</p>
            <p className="speaker-public-credit">
              {'Designed & developed by'}{' '}
              <a href="https://www.linkedin.com/in/mahmoud-hefny-1264763b0" target="_blank" rel="noopener noreferrer">
                Mahmoud Hefny
              </a>{' '}
              <span aria-hidden="true">{'&'}</span>{' '}
              <a href="https://www.linkedin.com/in/rozan-tarek/" target="_blank" rel="noopener noreferrer">
                Rozan Tarek
              </a>
            </p>
          </div>
        </div>
      </footer>
    </>
  );
}

const MIME = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
};
const ALLOWED_TYPES = new Set([...Object.values(MIME), 'application/octet-stream']);

const requestJson = (url, options) => api(url, options, 'Request failed. Please try again.');

// The chosen CV as a data URL with a MIME type that matches its extension.
export function readAttachment(file) {
  const extension = file.name.toLowerCase().match(/\.(pdf|doc|docx|ppt|pptx)$/)?.[1];
  if (!extension) throw new Error('Choose a PDF, DOC, DOCX, PPT, or PPTX file.');
  if (!file.size || file.size > 5 * 1024 * 1024) throw new Error('The attachment must be no larger than 5 MB.');
  if (file.type && !ALLOWED_TYPES.has(file.type)) throw new Error('The selected file type does not match an accepted document format.');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^;]+;/, `data:${MIME[extension]};`));
    reader.onerror = () => reject(new Error('Could not read this attachment. Try again.'));
    reader.readAsDataURL(file);
  });
}

const messageClass = ({ text, error }) => 'speaker-message' + (error ? ' is-error' : text ? ' is-success' : '');
const Optional = ({ children, note = '(optional)' }) => (
  <span className="speaker-label-text">
    {children} <span className="speaker-optional">{note}</span>
  </span>
);

// React logic: renders into <main data-react-root>.
export function App() {
  const token = new URLSearchParams(location.search).get('t') || '';
  const formRef = useRef(null);
  const fileRef = useRef(null);
  const [invite, setInvite] = useState(null);
  const [pageMessage, setPageMessage] = useState({ text: 'Loading this speaker form…', error: false });
  const [formMessage, setFormMessage] = useState({ text: '', error: false });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (!/^[a-f0-9]{64}$/i.test(token)) {
      setPageMessage({ text: 'This speaker invitation link is invalid. Ask the club for a new link.', error: true });
      return;
    }
    requestJson(`/api/public/speaker-invites/${encodeURIComponent(token)}`)
      .then(setInvite)
      .catch(error => setPageMessage({ text: error.message, error: true }));
  }, [token]);

  async function submit(event) {
    event.preventDefault();
    const form = formRef.current;
    if (busy || sent || !form.reportValidity()) return;
    setBusy(true);
    setFormMessage({ text: 'Submitting your response…', error: false });
    try {
      const payload = Object.fromEntries(new FormData(form).entries());
      const file = fileRef.current.files[0];
      if (file) {
        payload.materialFileData = await readAttachment(file);
        payload.materialName = file.name;
      }
      const result = await requestJson(`/api/public/speaker-invites/${encodeURIComponent(token)}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (result.saved !== true) throw new Error('Could not confirm your response was submitted.');
      form.reset();
      setSent(true);
      setFormMessage({ text: result.message || 'Thank you! Your response was sent.', error: false });
    } catch (error) {
      setFormMessage({ text: error.message, error: true });
    } finally {
      setBusy(false);
    }
  }

  const hostLabel = invite
    ? String(invite.clubName || '')
        .trim()
        .toUpperCase() === 'MIU'
      ? 'Host: Misr International University'
      : `Hosted by ${invite.clubName}`
    : '';
  return (
    <>
      <section className="speaker-shell">
        <header className="miu-ref-hero">
          <div className="miu-ref-hero-copy">
            <span className="admin-eyebrow">MIU ACTIVITIES · SPEAKER INVITATION</span>
            <h1 className="miu-ref-hero-title">Speaker proposal</h1>
            <p id="speakerInviteClubName" className="speaker-request-meta">
              {hostLabel}
            </p>
          </div>
        </header>
        <p id="speakerInvitePageMessage" className={messageClass(pageMessage)} role="status" aria-live="polite" hidden={!!invite}>
          {pageMessage.text}
        </p>
        <section id="speakerInviteFormPanel" className="speaker-panel" hidden={!invite}>
          <form id="publicSpeakerForm" ref={formRef} onSubmit={submit} aria-busy={busy || undefined}>
            <p className="speaker-form-guidance">All fields are required unless marked optional.</p>
            <label>
              Full name
              <input name="fullName" minLength="2" maxLength="160" autoComplete="name" required />
            </label>
            <label>
              {'Job title & company'}
              <input name="jobTitleCompany" minLength="2" maxLength="300" autoComplete="organization-title" required />
            </label>
            <label>
              Email address
              <input name="email" type="email" maxLength="254" autoComplete="email" required />
            </label>
            <label>
              <Optional>LinkedIn profile</Optional>
              <input name="linkedinProfile" type="url" maxLength="500" autoComplete="url" placeholder="https://www.linkedin.com/in/..." />
            </label>
            <label>
              Proposed talk topic
              <input name="proposedTopic" minLength="3" maxLength="300" required />
            </label>
            <label>
              <Optional>Short bio</Optional>
              <textarea name="shortBio" maxLength="2000" rows="3" />
            </label>
            <label>
              Preferred session format
              <select name="sessionFormat" required defaultValue="">
                <option value="">Choose a format</option>
                <option>On-campus</option>
                <option>Online</option>
                <option>Either</option>
              </select>
            </label>
            <label>
              Availability
              <input
                name="availability"
                minLength="3"
                maxLength="500"
                required
                placeholder="Dates, days, or time ranges that work for you"
              />
            </label>
            <label className="speaker-field-wide">
              <Optional>Special requirements</Optional>
              <textarea
                name="specialRequirements"
                maxLength="1500"
                rows="3"
                placeholder="Accessibility, equipment, or other requirements"
              />
            </label>
            <label className="speaker-field-wide speaker-attachment-field">
              <Optional note="(optional; PDF, Word or PowerPoint, 5 MB)">CV or other material to share</Optional>
              <input
                id="publicSpeakerCv"
                ref={fileRef}
                type="file"
                disabled={sent}
                accept=".pdf,.doc,.docx,.ppt,.pptx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation"
              />
            </label>
            <p id="publicSpeakerFormMessage" className={messageClass(formMessage)} role="status" aria-live="polite">
              {formMessage.text}
            </p>
            <button id="publicSpeakerSubmit" className="primary-btn" type="submit" disabled={busy} hidden={sent}>
              {busy ? 'Submitting…' : 'Send proposal'}
            </button>
          </form>
        </section>
      </section>
    </>
  );
}
