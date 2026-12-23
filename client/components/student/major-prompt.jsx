// Home page: a signed-in student whose record has no major chooses it once (Google sends only the name and the email).
// Saving the profile also updates the members list of their clubs (services/accounts/student-profile-sync.js).
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { SiteDialog } from '../shared/site-dialog.jsx';
import { saveStudentProfile } from '../applications/application-editor.jsx';

const LATER = 'miu:major-later';
const postponed = () => { try { return sessionStorage.getItem(LATER) === '1'; } catch { return false; } };

export function MajorPrompt() {
  const [profile, setProfile] = useState(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => {
    if (postponed()) return undefined;
    let live = true;
    (async () => {
      try {
        const response = await fetch('/api/student-auth/profile?optional=1', { cache: 'no-store' });
        if (response.status !== 200) return;
        const found = await response.json();
        if (live && found.email && !found.major) setProfile(found);
      } catch { /* The profile panel says when the profile cannot be loaded; the question waits for the next visit. */ }
    })();
    return () => { live = false; };
  }, []);
  if (!profile) return null;
  // "Later" and × ask again at the next visit, not on every page of this one.
  const close = () => { try { sessionStorage.setItem(LATER, '1'); } catch { /* asked again on the next page */ } setProfile(null); };
  async function save(event, closeDialog) {
    event.preventDefault();
    const major = new FormData(event.currentTarget).get('major');
    setBusy(true); setError('');
    try {
      await saveStudentProfile({ ...profile, major });
      closeDialog();
      window.loadStudentProfileView?.();
    } catch (failure) { setError(failure.message); setBusy(false); }
  }
  // On the body: the home page's React root is hidden, and a popup inside it would open without being seen.
  return createPortal(
    <SiteDialog queue="student-major" eyebrow="YOUR PROFILE" title="Choose your major" onClose={close}>{closeDialog => (
      <form className="site-dialog-form" onSubmit={event => save(event, closeDialog)}>
        <div className="site-dialog-body">
          <p className="site-dialog-intro">Your record has no major yet. Choose it once, and your clubs get it too.</p>
          <div className="field-group">
            <label htmlFor="majorPromptSelect">Faculty / Major</label>
            <select id="majorPromptSelect" name="major" required defaultValue="">
              <option value="">Choose your faculty</option>
              {(window.MiuStudentFields?.faculties || []).map(faculty => <option key={faculty.key} value={faculty.name}>{faculty.name}</option>)}
            </select>
          </div>
          <p className="admin-feedback is-error" role="alert" hidden={!error}>{error}</p>
        </div>
        <div className="site-dialog-footer">
          <button type="button" className="secondary-btn" disabled={busy} onClick={closeDialog}>Later</button>
          <button type="submit" className="primary-btn" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>)}
    </SiteDialog>, document.body);
}
