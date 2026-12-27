// Home page, club dashboard and Faculty Advisor dashboard: whoever misses something in their record is asked for exactly
// that, and for a profile photo if they have none (Dean, PR… only for the photo). "Later" asks again after a week, a second
// "Later" never again; the server decides that and updates their clubs too (services/accounts/missing-details.js).
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { SiteDialog } from '../shared/site-dialog.jsx';

const FIELDS = [
  ['name', 'Full name', { autoComplete: 'name', maxLength: 160 }],
  ['universityId', 'MIU ID', { placeholder: 'e.g. 2024/06700', maxLength: 12 }],
  ['major', 'Faculty / Major'],
  ['phone', 'Phone number', { type: 'tel', autoComplete: 'tel', placeholder: 'e.g. 01012345678', maxLength: 40 }]
];
// The reminder notification opens /?addPhoto=1: ask for the photo even after "Later".
function photoWanted() {
  const url = new URL(window.location.href);
  if (url.searchParams.get('addPhoto') !== '1') return false;
  url.searchParams.delete('addPhoto');
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  return true;
}
const send = (method, url, body) =>
  fetch(url, { method, headers: { 'Content-Type': 'application/json' }, cache: 'no-store', body: JSON.stringify(body) });
async function askLater(photo) {
  try {
    const { last } = await (await send('POST', '/api/my-details/later', {})).json();
    // The last time: their phone gets the one reminder of where to add the photo.
    if (last && photo) await send('PUT', '/api/site/account-photo', { promptDismissed: true });
  } catch {
    /* asked again at the next visit */
  }
}

function PhotoField({ required }) {
  const [photo, setPhoto] = useState(null); // { name, url }
  useEffect(
    () => () => {
      if (photo?.url) URL.revokeObjectURL(photo.url);
    },
    [photo]
  );
  const choose = file => setPhoto(file ? { name: file.name, url: URL.createObjectURL?.(file) } : null);
  return (
    <div className="field-group">
      <label htmlFor="missing-photo">Profile photo{!required && <small className="photo-picker-optional"> Optional</small>}</label>
      <div className="photo-picker">
        <input
          id="missing-photo"
          name="photo"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          required={required}
          aria-describedby="missing-photo-hint"
          onChange={event => choose(event.target.files[0])}
        />
        <span className="photo-picker-preview" aria-hidden="true">
          {photo?.url ? (
            <img src={photo.url} alt="" />
          ) : (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21a8 8 0 0 1 16 0" />
            </svg>
          )}
        </span>
        <span className="photo-picker-text">
          <strong>{photo ? 'Change photo' : 'Add your photo'}</strong>
          <small id="missing-photo-hint">{photo ? photo.name : 'Show your face clearly, max 10 MB'}</small>
        </span>
      </div>
    </div>
  );
}

export function DetailsPrompt() {
  const [missing, setMissing] = useState([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    done = useRef(false);
  useEffect(() => {
    const wanted = photoWanted();
    let live = true;
    (async () => {
      try {
        const response = await fetch('/api/my-details/missing' + (wanted ? '?photo=1' : ''), { cache: 'no-store' });
        if (response.status !== 200) return;
        const found = await response.json();
        if (live && Array.isArray(found.missing)) setMissing(found.missing);
      } catch {
        /* asked again at the next visit */
      }
    })();
    return () => {
      live = false;
    };
  }, []);
  if (!missing.length) return null;
  const onlyPhoto = missing.length === 1 && missing[0] === 'photo';
  const close = () => {
    if (!done.current) void askLater(missing.includes('photo'));
    setMissing([]);
  };
  async function save(event, closeDialog) {
    event.preventDefault();
    const { photo, ...answers } = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      const response = await send('PUT', '/api/my-details/missing', answers);
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !Array.isArray(result.missing))
        throw new Error(result.message || 'Your profile was not saved. Please try again.');
      if (photo?.size) await window.saveAccountPhoto(photo);
      // Saved without the optional photo: that is a "Later" for the photo.
      done.current = !missing.includes('photo') || Boolean(photo?.size);
      closeDialog();
      window.loadStudentProfileView?.();
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
    }
  }
  // On the body: the home page's React root is hidden, and a popup inside it would open without being seen.
  return createPortal(
    <SiteDialog queue="missing-details" eyebrow="YOUR PROFILE" title="Complete your profile" onClose={close}>
      {closeDialog => (
        <form className="site-dialog-form" onSubmit={event => save(event, closeDialog)}>
          <div className="site-dialog-body">
            <p className="site-dialog-intro">{onlyPhoto ? 'Add your photo.' : 'Add your missing details.'}</p>
            {FIELDS.filter(([key]) => missing.includes(key)).map(([key, label, props]) => (
              <div className="field-group" key={key}>
                <label htmlFor={`missing-${key}`}>{label}</label>
                {key === 'major' ? (
                  <select id="missing-major" name="major" required defaultValue="">
                    <option value="">Choose your faculty</option>
                    {(window.MiuStudentFields?.faculties || []).map(faculty => (
                      <option key={faculty.key} value={faculty.name}>
                        {faculty.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input id={`missing-${key}`} name={key} required {...props} />
                )}
              </div>
            ))}
            {missing.includes('photo') && <PhotoField required={onlyPhoto} />}
            <p className="admin-feedback is-error" role="alert" hidden={!error}>
              {error}
            </p>
          </div>
          <div className="site-dialog-footer">
            <button type="button" className="secondary-btn" disabled={busy} onClick={closeDialog}>
              Later
            </button>
            <button type="submit" className="primary-btn" disabled={busy}>
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      )}
    </SiteDialog>,
    document.body
  );
}
