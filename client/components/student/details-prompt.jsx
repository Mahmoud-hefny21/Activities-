// Home page and club dashboard: a signed-in student, president, vice president or head whose record misses something is
// asked for exactly that, once. Saving also updates the members list of their clubs (services/accounts/missing-details.js).
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { SiteDialog } from '../shared/site-dialog.jsx';

const LATER = 'miu:details-later';
const postponed = () => { try { return sessionStorage.getItem(LATER) === '1'; } catch { return false; } };
const FIELDS = [
  ['name', 'Full name', { autoComplete: 'name', maxLength: 160 }],
  ['universityId', 'MIU ID', { placeholder: 'e.g. 2024/06700', maxLength: 12 }],
  ['major', 'Faculty / Major'],
  ['phone', 'Phone number', { type: 'tel', autoComplete: 'tel', placeholder: 'e.g. 01012345678', maxLength: 40 }]
];

export function DetailsPrompt() {
  const [missing, setMissing] = useState([]), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => {
    if (postponed()) return undefined;
    let live = true;
    (async () => {
      try {
        const response = await fetch('/api/my-details/missing', { cache: 'no-store' });
        if (response.status !== 200) return;
        const found = await response.json();
        if (live && Array.isArray(found.missing)) setMissing(found.missing);
      } catch { /* asked again at the next visit */ }
    })();
    return () => { live = false; };
  }, []);
  if (!missing.length) return null;
  // "Later" and × ask again at the next visit, not on every page of this one.
  const close = () => { try { sessionStorage.setItem(LATER, '1'); } catch { /* asked again on the next page */ } setMissing([]); };
  async function save(event, closeDialog) {
    event.preventDefault();
    const body = JSON.stringify(Object.fromEntries(new FormData(event.currentTarget)));
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/my-details/missing', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, cache: 'no-store', body });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !Array.isArray(result.missing)) throw new Error(result.message || 'Your profile was not saved. Please try again.');
      closeDialog();
      window.loadStudentProfileView?.();
    } catch (failure) { setError(failure.message); setBusy(false); }
  }
  // On the body: the home page's React root is hidden, and a popup inside it would open without being seen.
  return createPortal(
    <SiteDialog queue="missing-details" eyebrow="YOUR PROFILE" title="Complete your profile" onClose={close}>{closeDialog => (
      <form className="site-dialog-form" onSubmit={event => save(event, closeDialog)}>
        <div className="site-dialog-body">
          <p className="site-dialog-intro">This is missing in your record. Fill it in once, and your clubs get it too.</p>
          {FIELDS.filter(([key]) => missing.includes(key)).map(([key, label, props]) => (
            <div className="field-group" key={key}>
              <label htmlFor={`missing-${key}`}>{label}</label>
              {key === 'major'
                ? <select id="missing-major" name="major" required defaultValue="">
                    <option value="">Choose your faculty</option>
                    {(window.MiuStudentFields?.faculties || []).map(faculty => <option key={faculty.key} value={faculty.name}>{faculty.name}</option>)}
                  </select>
                : <input id={`missing-${key}`} name={key} required {...props} />}
            </div>))}
          <p className="admin-feedback is-error" role="alert" hidden={!error}>{error}</p>
        </div>
        <div className="site-dialog-footer">
          <button type="button" className="secondary-btn" disabled={busy} onClick={closeDialog}>Later</button>
          <button type="submit" className="primary-btn" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>)}
    </SiteDialog>, document.body);
}
