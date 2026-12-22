// Multi-club collaboration: the Add Collaborators picker and invitation inbox in Content Studio, the invited
// clubs' answers for the publisher and the Approval Team, and the Instagram-style "Club A and Club B" publisher line on public cards.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { publishTime } from '../../lib/publish-time.js';

const logo = (src, size = 64) => (src ? String((window.miuImage || String)(src, size)) : '');
const ANSWER = { pending: 'Invitation pending', accepted: 'Accepted', declined: 'Declined' };

function ClubMark({ club }) {
  return <span className="collab-mark">{club.image ? <img src={logo(club.image)} alt="" loading="lazy" decoding="async" /> : null}<span>{club.name}</span></span>;
}

// Add Collaborators: search clubs, pick several, each shown with its logo and name. Empty = a normal single-club item.
export function CollaboratorPicker({ value, onChange }) {
  const [query, setQuery] = useState('');
  const [clubs, setClubs] = useState([]);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const search = useRef(null);
  useEffect(() => {
    let live = true;
    const timer = setTimeout(async () => {
      try {
        const response = await fetch('/api/club/collaboration/clubs?q=' + encodeURIComponent(query), { cache: 'no-store' });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'Could not load clubs.');
        if (live) { setClubs(data); setError(''); }
      } catch (failure) { if (live) setError(failure.message); }
    }, 180);
    return () => { live = false; clearTimeout(timer); };
  }, [query]);
  useEffect(() => {
    const close = event => { if (box.current && !box.current.contains(event.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  const chosen = new Set(value.map(club => club.id));
  const choices = clubs.filter(club => !chosen.has(club.id));
  return (
    <fieldset className="collab-picker" ref={box}>
      <legend>Add Collaborators <span className="collab-optional">(optional)</span></legend>
      <p className="collab-help">Invite other clubs to share this. Your club stays the Primary Organizer and keeps full control.</p>
      <ul className="collab-chosen" aria-label="Selected collaborating clubs">
        {value.map(club => (
          <li key={club.id}>
            <ClubMark club={club} />
            <button type="button" className="collab-remove" aria-label={`Remove ${club.name}`} onClick={() => onChange(value.filter(item => item.id !== club.id))}>{'×'}</button>
          </li>
        ))}
      </ul>
      <input id="collaboratorSearch" ref={search} type="search" value={query} autoComplete="off" placeholder="Search clubs by name" aria-label="Search clubs to add as collaborators"
        onFocus={() => setOpen(true)} onChange={event => { setQuery(event.target.value); setOpen(true); }} />
      {error && <p className="collab-help" role="alert">{error}</p>}
      {open && (
        <ul className="collab-results" role="listbox" aria-label="Clubs you can add">
          {choices.length ? choices.map(club => (
            <li key={club.id}><button type="button" role="option" aria-selected="false" onClick={() => { onChange([...value, club]); setQuery(''); search.current?.focus(); }}><ClubMark club={club} /></button></li>
          )) : <li className="collab-empty">{query ? 'No matching club.' : 'No more clubs to add.'}</li>}
        </ul>
      )}
    </fieldset>
  );
}

// Each invited club's answer (publisher's card and the Approval Team).
export function CollaboratorStatuses({ collaborators }) {
  if (!Array.isArray(collaborators) || !collaborators.length) return null;
  return (
    <div className="collab-statuses">
      <strong>Invited clubs</strong>
      <ul>{collaborators.map(item => <li key={item.clubId}><span>{item.clubName}</span><span className={'collab-answer is-' + item.status}>{ANSWER[item.status] || item.status}</span></li>)}</ul>
      <small>Only clubs that accept are shown to the public.</small>
    </div>
  );
}

// Invitations sent to this club: accept or decline. Hidden until the club has at least one.
export function InvitationsPanel() {
  const [list, setList] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(0);
  async function load() {
    try {
      const response = await fetch('/api/club/collaboration/invitations', { credentials: 'same-origin', cache: 'no-store' });
      if (response.ok) setList(await response.json());
    } catch { /* The panel simply stays hidden. */ }
  }
  useEffect(() => { void load(); }, []);
  async function answer(item, choice) {
    setBusy(item.requestId); setMessage('');
    try {
      const response = await fetch('/api/club/collaboration/invitations/' + item.requestId, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ response: choice }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not save your answer.');
      setMessage(choice === 'accept' ? `You are now a collaborator on "${item.title}".` : `You declined "${item.title}".`);
      await load();
    } catch (failure) { setMessage(failure.message); } finally { setBusy(0); }
  }
  if (!Array.isArray(list) || !list.length) return null;
  const pendingCount = list.filter(item => item.response === 'pending').length;
  return (
    <section id="collaborationInvitations" className="committee-card collab-invites" aria-label="Collaboration invitations">
      <div className="collab-invites-head">
        <div>
          <span className="admin-eyebrow">MULTI-CLUB</span>
          <h2>Collaboration invitations</h2>
          <p className="collab-help">Accepting shows the item on your club page once approved.</p>
        </div>
        <span className="collab-invites-count">{pendingCount ? `${pendingCount} pending` : `${list.length} total`}</span>
      </div>
      {message && <p className="collab-status-banner" role="status">{message}</p>}
      <div className="collab-invites-list">
        {list.map(item => (
          <article className="collab-invite-card" key={item.requestId}>
            <div className="collab-invite-top">
              <strong className="collab-invite-title">{item.title}</strong>
              <span className={'collab-answer is-' + item.response}>{ANSWER[item.response]}</span>
            </div>
            <div className="collab-invite-meta">
              <ClubMark club={item.owner} />
              <span className="collab-meta-sep" aria-hidden="true">·</span>
              <span className={'type-badge type-' + item.type}>{item.type === 'event' ? 'Event' : 'Feed'}</span>
              <span className="collab-invite-date">{[item.date, item.time].filter(Boolean).join(' · ') || 'No date set'}</span>
            </div>
            {item.publishAt && <p className="meta content-publish-time">{'Requested publication: ' + publishTime(item.publishAt)}</p>}
            <div className="collab-invite-actions">
              <button type="button" className={'collab-btn is-accept' + (item.response === 'accepted' ? ' is-selected' : '')} disabled={busy === item.requestId || item.response === 'accepted'} onClick={() => answer(item, 'accept')}>{item.response === 'accepted' ? 'Accepted' : 'Accept'}</button>
              <button type="button" className={'collab-btn is-decline' + (item.response === 'declined' ? ' is-selected' : '')} disabled={busy === item.requestId || item.response === 'declined'} onClick={() => answer(item, 'decline')}>{item.response === 'declined' ? 'Declined' : 'Decline'}</button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export function CollaborationsDialog() {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState({ text: '', error: false });
  const [busy, setBusy] = useState(0);

  async function load() {
    setLoading(true);
    try {
      const response = await fetch('/api/club/collaboration/invitations', { credentials: 'same-origin', cache: 'no-store' });
      const data = await response.json().catch(() => []);
      if (!response.ok) {
        const friendly = response.status === 404 || response.status >= 500
          ? 'Could not load collaboration invitations right now. Please refresh and try again.'
          : (data.message || 'Could not load collaboration invitations.');
        throw new Error(friendly);
      }
      setList(Array.isArray(data) ? data : []);
    } catch (failure) {
      setMessage({ text: failure.message, error: true });
      setList([]);
    } finally {
      setLoading(false);
    }
  }

  async function answer(item, choice) {
    setBusy(item.requestId); setMessage({ text: '', error: false });
    try {
      const response = await fetch('/api/club/collaboration/invitations/' + item.requestId, {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ response: choice })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not save your answer.');
      setMessage({ text: choice === 'accept' ? `You are now a collaborator on "${item.title}".` : `You declined "${item.title}".`, error: false });
      await load();
    } catch (failure) { setMessage({ text: failure.message, error: true }); } finally { setBusy(0); }
  }

  useEffect(() => {
    const dialog = document.getElementById('collabInvitationsDialog');
    if (!dialog) return undefined;
    const closeBtn = dialog.querySelector('[data-collab-dialog-close]');
    const onDocClick = event => {
      if (!event.target.closest('[data-collab-dialog-open]')) return;
      event.preventDefault();
      setMessage({ text: '', error: false });
      setOpen(true);
      if (typeof dialog.showModal === 'function') { if (!dialog.open) dialog.showModal(); }
      else dialog.setAttribute('open', '');
      void load();
    };
    const onBackdrop = event => { if (event.target === dialog) dialog.close(); };
    const onClose = () => setOpen(false);
    const onCloseBtn = () => dialog.close();
    document.addEventListener('click', onDocClick);
    dialog.addEventListener('click', onBackdrop);
    dialog.addEventListener('close', onClose);
    closeBtn?.addEventListener('click', onCloseBtn);
    return () => {
      document.removeEventListener('click', onDocClick);
      dialog.removeEventListener('click', onBackdrop);
      dialog.removeEventListener('close', onClose);
      closeBtn?.removeEventListener('click', onCloseBtn);
    };
  }, []);

  const host = typeof document !== 'undefined' ? document.getElementById('collabInvitationsDialogBody') : null;
  if (!host || !open) return null;
  return createPortal(
    <>
      {message.text && <p className={'collab-status-banner' + (message.error ? ' is-error' : '')} role="status">{message.text}</p>}
      {loading && !list?.length ? (
        <p className="collab-dialog-empty">Loading invitations…</p>
      ) : list?.length ? (
        <div className="collab-invites-list">
          {list.map(item => (
            <article className="collab-invite-card" key={item.requestId}>
              <div className="collab-invite-top">
                <strong className="collab-invite-title">{item.title}</strong>
                <span className={'collab-answer is-' + item.response}>{ANSWER[item.response]}</span>
              </div>
              <div className="collab-invite-meta">
                <ClubMark club={item.owner} />
                <span className="collab-meta-sep" aria-hidden="true">·</span>
                <span className={'type-badge type-' + item.type}>{item.type === 'event' ? 'Event' : 'Feed'}</span>
                <span className="collab-invite-date">{[item.date, item.time].filter(Boolean).join(' · ') || 'No date set'}</span>
              </div>
              {item.publishAt && <p className="meta content-publish-time">{'Requested publication: ' + publishTime(item.publishAt)}</p>}
              <div className="collab-invite-actions">
                <button type="button" className={'collab-btn is-accept' + (item.response === 'accepted' ? ' is-selected' : '')} disabled={busy === item.requestId || item.response === 'accepted'} onClick={() => answer(item, 'accept')}>{item.response === 'accepted' ? 'Accepted' : 'Accept'}</button>
                <button type="button" className={'collab-btn is-decline' + (item.response === 'declined' ? ' is-selected' : '')} disabled={busy === item.requestId || item.response === 'declined'} onClick={() => answer(item, 'decline')}>{item.response === 'declined' ? 'Declined' : 'Decline'}</button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <p className="collab-dialog-empty">No collaboration invitations yet.</p>
      )}
    </>,
    host
  );
}

// Public cards, Instagram style: the publisher's name continues as "IEEE MIU SB, ACM MIU and Enactus MIU", each
// collaborating club's name linking to its View Club page. Renders inside the publisher's name.
export function CollabAttribution({ collaborators }) {
  if (!Array.isArray(collaborators) || !collaborators.length) return null;
  return (
    <span className="collab-names">
      {collaborators.map((club, index) => (
        <span key={club.id}>
          {index === collaborators.length - 1 ? ' and ' : ', '}
          <a className="collab-name" href={`/?club=${encodeURIComponent(club.id)}`} onClick={event => event.stopPropagation()}>{club.name}</a>
        </span>
      ))}
    </span>
  );
}

// The collaborating clubs' logos, overlapping the publisher's avatar (placed right after it).
export function CollabLogos({ collaborators }) {
  const shown = (Array.isArray(collaborators) ? collaborators : []).filter(club => club.image).slice(0, 3);
  if (!shown.length) return null;
  return <span className="collab-logos" aria-hidden="true">{shown.map(club => <img key={club.id} src={logo(club.image, 96)} alt="" loading="lazy" decoding="async" />)}</span>;
}
