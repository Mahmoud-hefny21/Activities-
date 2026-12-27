// "Add a club" on the Dean and PR dashboards. The server creates the club with the same code as the administrator's
// "Add a club", so it opens with every page, dashboard and tool the other clubs have.
import { useState } from 'react';
import { createPortal } from 'react-dom';

export function AddClubPanel() {
  return (
    <section id="addClubPanel" className="committee-inline-panel" hidden aria-labelledby="addClubTitle">
      <header className="student-feedback-inline-header">
        <div>
          <span className="committee-label">CLUBS</span>
          <h2 id="addClubTitle">Add a club</h2>
          <p>Goes live right away.</p>
        </div>
      </header>
      <div id="addClubHost"></div>
    </section>
  );
}

const STATUSES = [
  ['open', 'Open'],
  ['opening-soon', 'Opening soon'],
  ['closed', 'Closed']
];
const MIU_EMAIL = {
  type: 'email',
  maxLength: 254,
  placeholder: 'name@miuegypt.edu.eg',
  pattern: '[A-Za-z0-9._%+\\-]+@miuegypt\\.edu\\.eg',
  title: 'An MIU email ending in @miuegypt.edu.eg',
  autoComplete: 'off'
};
const WIDE = { gridColumn: '1 / -1' };
const Field = ({ label, children, ...rest }) => (
  <label className="field-group" {...rest}>
    <span>{label}</span>
    {children}
  </label>
);

function AddClubForm() {
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(0);
  const [message, setMessage] = useState({ text: '', error: false });
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const { photo, ...values } = Object.fromEntries(new FormData(form));
    setBusy(true);
    setMessage({ text: 'Adding the club…', error: false });
    try {
      const uploaded = await window.uploadImageToCloudinary(photo, 'club');
      const response = await fetch('/api/committee/clubs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...values, imageUrl: uploaded.url, imagePublicId: uploaded.publicId, imageFit: 'contain' })
      });
      const club = await response.json().catch(() => ({}));
      // The server's own words send people to Club management, which only the administrator has.
      if (club.code === 'CLUB_ALREADY_EXISTS')
        throw new Error(
          club.archived
            ? 'An archived club already has this name. Ask the administrator to restore it.'
            : 'A club with this name already exists.'
        );
      if (!response.ok) throw new Error(club.message || 'Could not add this club.');
      setAdded(count => count + 1); // a new key draws an empty form; form.reset() leaves the site's own dropdown as it was
      setMessage({
        text: `${club.name} was added.${values.clubLoginEmail ? ' Its president can sign in with their MIU Google account now.' : ''}`,
        error: false
      });
    } catch (error) {
      setMessage({ text: error.message, error: true });
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <form key={added} id="addClubForm" className="committee-head-form" style={{ alignItems: 'start' }} onSubmit={submit}>
        <Field label="Club name">
          <input name="name" required maxLength={80} autoComplete="off" />
        </Field>
        <Field label="Category">
          <input name="category" required maxLength={80} placeholder="Technology, Cultural, Media…" />
        </Field>
        <Field label="Tagline">
          <input name="tagline" required maxLength={140} placeholder="Art workshops and activities" />
          <small style={{ fontWeight: 500, lineHeight: 1.5 }}>
            What the club does, in a few words. Students see it under the club’s name.
          </small>
        </Field>
        <Field label="About the club" style={WIDE}>
          <textarea
            name="description"
            required
            maxLength={1200}
            rows={4}
            placeholder="What the club does, its activities and its mission"
          />
        </Field>
        <Field label="Logo (PNG, JPG or WebP)">
          <input name="photo" type="file" accept="image/png,image/jpeg,image/webp" required />
        </Field>
        <Field label="Registration">
          <select name="status" defaultValue="closed">
            {STATUSES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="President’s MIU email (optional)">
          <input name="clubLoginEmail" {...MIU_EMAIL} />
        </Field>
        <Field label="Faculty Advisor’s MIU email (optional)">
          <input name="supervisorEmail" {...MIU_EMAIL} />
        </Field>
        <p className="admin-form-hint" style={WIDE}>
          Open registration notifies everyone. Only an admin can add the emails later.
        </p>
        <button type="submit" className="primary-btn" disabled={busy}>
          {busy ? 'Adding…' : 'Add club'}
        </button>
      </form>
      <p
        id="addClubFeedback"
        className={'admin-feedback' + (message.error ? ' is-error' : '')}
        style={message.text ? undefined : { minHeight: 0, margin: 0 }}
        role="status"
        aria-live="polite"
      >
        {message.text}
      </p>
    </>
  );
}

export function AddClub() {
  const host = document.getElementById('addClubHost');
  return host ? createPortal(<AddClubForm />, host) : null;
}
