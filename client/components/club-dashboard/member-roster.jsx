import { useLayoutEffect, useRef, useState } from 'react';
import { text } from '../../lib/helpers.js';

// Every member is shown by the committee they belong to (from the club's database record), not by a new/senior level.
export const committeePill = committee => String(committee || '').trim() ? `${String(committee).trim()} committee` : 'No committee';
// A member whose committee was removed: a General member until they get a new one.
export const NEEDS_COMMITTEE = 'Needs committee assignment';
export const committeeGroup = member => (member.unassignedFrom ? NEEDS_COMMITTEE : String(member.committee || '').trim());
export const normalizeMemberSearch = text => String(text || '').toLowerCase().replace(/\s+/g, ' ').trim();

// Badges list from the top of the club down: President, Vice, Secretary General, Director, Head, others A-Z, Member last.
const BADGE_RANKS = [/\bvice[\s-]*president\b/i, /\bpresident\b/i, /\bsecretary[\s-]*general\b/i, /\bdirector\b/i, /\b(head|leader)\b/i];
const badgeRank = name => {
  if (/^member$/i.test(name.trim())) return 99;
  const rank = BADGE_RANKS.findIndex(pattern => pattern.test(name));
  const base = rank === 1 ? 0 : rank === 0 ? 1 : rank < 0 ? 10 : rank;
  return base + (/\b(assistant|associate|deputy)\b/i.test(name) ? 0.5 : 0);
};
export const sortBadges = names => [...names].sort((a, b) => badgeRank(a) - badgeRank(b) || a.localeCompare(b));

// A member's place in the club, from the position stored in the database: President, Vice President,
// Secretary/Director General, Directors, Board and Secretariat, Heads (Co-Heads right after), others, Members last.
export const memberRank = position => {
  const name = String(position || 'Member').trim() || 'Member';
  if (/^member$/i.test(name)) return 99;
  if (!BADGE_RANKS.some(pattern => pattern.test(name)) && /\b(board|secretariat)\b/i.test(name)) return 3.5;
  return badgeRank(name) + (/\bco[\s-]*head\b/i.test(name) ? 0.25 : 0);
};
const byName = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
export function sortMembers(members, mode = 'role') {
  const name = (a, b) => byName.compare(String(a.name || ''), String(b.name || ''));
  const committee = (a, b) => byName.compare(String(a.committee || '\uffff'), String(b.committee || '\uffff'));
  const rank = (a, b) => memberRank(a.position) - memberRank(b.position);
  const order = mode === 'name' ? [name] : mode === 'name-desc' ? [(a, b) => name(b, a)]
    : mode === 'committee' ? [committee, rank, name] : [rank, committee, name];
  return [...members].sort((a, b) => { for (const compare of order) { const result = compare(a, b); if (result) return result; } return 0; });
}

function MemberDetails({ member }) {
  const answers = Array.isArray(member.interviewAnswers) ? member.interviewAnswers : [];
  const profile = [
    member.universityId && 'MIU ID: ' + (window.MiuStudentFields?.displayMiuId(member.universityId, member.email) ?? member.universityId),
    member.major && 'Major: ' + member.major, member.phone && 'Phone: ' + member.phone, member.age && 'Age: ' + member.age
  ].filter(Boolean).join(' \u00b7 ');
  if (!(profile || member.motivation || answers.length || member.interviewNotes || member.interviewRating)) return null;
  return <details className="member-intake-details">
    <summary>Student and interview details</summary>
    {profile ? <p>{profile}</p> : null}
    {member.motivation ? <p>Motivation: {text(member.motivation)}</p> : null}
    {answers.map((answer, index) => <p key={index}>{text(answer.label || 'Interview answer')}: {text(answer.value || '\u2014')}</p>)}
    {member.interviewNotes ? <p>Interview notes: {text(member.interviewNotes)}</p> : null}
    {member.interviewRating ? <p>Interview rating: {text(member.interviewRating)}/5</p> : null}
  </details>;
}

// Vice President and Head badges come and go with their dashboard; other badges are titles only
// (same patterns as isViceBadge and isHeadTitle in services/clubs/member-badges.js).
const badgeNote = badge => /\bhead\b/i.test(badge) ? /\b(vice|deputy|assistant|former|ex|to|for)\b/i.test(badge) ? 'This changes the title only.' : 'This badge also opens the dashboard of the chosen committee. Taking it away closes that dashboard.'
  : /^\s*(co[\s-]*|first\s+|second\s+)?(vice([\s-]*president)?|vp)\s*$/i.test(badge) ? 'On the Board, not in a committee. This badge also opens the Vice President dashboard, so only the president can give or remove it.'
  : /\b(vice|president)\b/i.test(badge) ? 'On the Board, not in a committee. This changes the title only.' : '';

function EditBadge({ member, options, reload, cancel }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const initialPosition = member.position || 'Member';
  const [selectedCommittee, setSelectedCommittee] = useState(member.committee || '');
  const [badgeValue, setBadgeValue] = useState(initialPosition);
  const [menuOpen, setMenuOpen] = useState(false);
  const [filterActive, setFilterActive] = useState(false);
  const position = useRef(null);
  const comboRef = useRef(null);
  const committees = options.canManage && options.committees.length
    ? [...new Set([member.committee, ...options.committees].filter(Boolean))] : [];
  const committeeLabel = options.committees.find(name => name.trim().toLowerCase() === selectedCommittee.trim().toLowerCase()) || selectedCommittee;
  const committeeSpecific = Array.isArray(options.committeeBadges?.[committeeLabel]) ? options.committeeBadges[committeeLabel] : [];
  const allBadges = sortBadges(new Set([...committeeSpecific, initialPosition, ...(Array.isArray(options.badges) ? options.badges : []), 'Member'].filter(Boolean)));
  const query = filterActive ? normalizeMemberSearch(badgeValue) : '';
  const visibleBadges = query
    ? allBadges.filter(name => normalizeMemberSearch(name).includes(query))
    : allBadges;
  useLayoutEffect(() => { position.current?.focus(); }, []);

  return <form className="member-role-edit-form" onSubmit={async event => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const committee = values.get('committee');
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`/api/club/members/${encodeURIComponent(member.id)}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ position: values.get('position'),
          ...(committee !== null && committee !== member.committee ? { committee } : {}) })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not update this member.');
      if (!result?.member?.id || String(result.member.id) !== String(member.id)) throw new Error('Could not confirm the member was updated.');
      await reload();
    } catch (error) {
      setError(error.message);
      setBusy(false);
    }
  }}>
    {committees.length ? <label>Committee<select name="committee" value={selectedCommittee || committees[0] || ''} onChange={event => setSelectedCommittee(event.target.value)}>
      {committees.map(committee => <option key={committee} value={committee}>{committee}</option>)}
    </select></label> : null}
    <label>Badge
      <div className="badge-combobox" ref={comboRef} onBlur={event => {
        if (!comboRef.current?.contains(event.relatedTarget)) setMenuOpen(false);
      }}>
        <input
          ref={position}
          name="position"
          maxLength={100}
          required
          value={badgeValue}
          autoComplete="off"
          onClick={() => { setMenuOpen(true); setFilterActive(false); }}
          onChange={event => {
            setBadgeValue(event.target.value);
            setFilterActive(true);
            setMenuOpen(true);
          }}
          onKeyDown={event => {
            if (event.key === 'Escape') setMenuOpen(false);
            else if (event.key === 'ArrowDown') { setMenuOpen(true); setFilterActive(false); }
          }}
        />
        <button
          type="button"
          className="badge-combobox-toggle"
          aria-label="Show club badges"
          aria-expanded={menuOpen}
          tabIndex={-1}
          onMouseDown={event => event.preventDefault()}
          onClick={() => {
            setFilterActive(false);
            setMenuOpen(open => !open);
            position.current?.focus();
          }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
        {menuOpen && visibleBadges.length ? (
          <ul className="badge-combobox-menu" role="listbox" aria-label="Club badges">
            {visibleBadges.map(name => (
              <li key={name}>
                <button
                  type="button"
                  role="option"
                  aria-selected={name.toLowerCase() === badgeValue.trim().toLowerCase()}
                  className={`badge-combobox-option${name.toLowerCase() === badgeValue.trim().toLowerCase() ? ' is-selected' : ''}`}
                  onMouseDown={event => event.preventDefault()}
                  onClick={() => {
                    setBadgeValue(name);
                    setFilterActive(false);
                    setMenuOpen(false);
                  }}
                >
                  <span>{name}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </label>
    {options.canManage && badgeNote(badgeValue) ? <small className="member-role-edit-note">{badgeNote(badgeValue)}</small> : null}
    <div className="member-role-edit-actions">
      <button type="submit" className="primary-btn" disabled={busy}>Save</button>
      <button type="button" className="secondary-btn" disabled={busy} onClick={cancel}>Cancel</button>
    </div>
    {error ? <p className="member-role-edit-error">{error}</p> : null}
  </form>;
}

function RemoveMember({ member, cancel, reload }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const cancelButton = useRef(null);
  useLayoutEffect(() => { cancelButton.current?.focus(); }, []);
  return <form className="member-removal-confirmation" onSubmit={async event => {
    event.preventDefault();
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`/api/club/members/${encodeURIComponent(member.id)}`, { method: 'DELETE' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not remove this member.');
      if (result?.deleted !== true) throw new Error('Could not confirm the member was removed.');
      await reload();
    } catch (error) {
      pending.current = false;
      setError(error.message);
      setBusy(false);
    }
  }}>
    <p>Remove {text(member.name)} from this club? Their account and history will be kept. Their membership will be marked removed.</p>
    <div className="member-role-edit-actions">
      <button type="submit" className="delete-btn" disabled={busy}>{busy ? 'Removing\u2026' : 'Confirm removal'}</button>
      <button ref={cancelButton} type="button" className="secondary-btn" disabled={busy} onClick={cancel}>Cancel</button>
    </div>
    <p className="member-role-edit-error" role="alert">{error}</p>
  </form>;
}

function MemberCard({ member, options, president, reload, reloadAfterRemoval }) {
  const [mode, setMode] = useState('');
  const focusRemove = useRef(false);
  const removeButton = useRef(null);
  useLayoutEffect(() => {
    if (mode === '' && focusRemove.current) {
      focusRemove.current = false;
      removeButton.current?.focus();
    }
  }, [mode]);
  const search = normalizeMemberSearch([member.name, member.email, member.universityId, member.committee,
    member.position, member.major, member.phone, member.unassignedFrom && NEEDS_COMMITTEE].filter(Boolean).join(' '));
  const badge = member.unassignedFrom ? NEEDS_COMMITTEE : committeePill(member.committee);
  return <article className="member-roster-card" data-member-search={search} data-member-committee={committeeGroup(member).toLowerCase()}>
    {mode === 'edit' ? <EditBadge member={member} options={options} cancel={() => setMode('')} reload={async () => { await reload(); setMode(''); }} />
      : mode === 'remove' ? <RemoveMember member={member} reload={reloadAfterRemoval} cancel={() => {
        focusRemove.current = true;
        setMode('');
      }} /> : <>
        <div>
          <strong>{text(member.name)}</strong><p>{String(member.position || 'Member')}{member.unassignedFrom ? ` · General member, was in ${member.unassignedFrom}` : ''}</p>
          <MemberDetails member={member} />
        </div>
        <div className="member-roster-actions">
          <span className="member-type-pill">{badge}</span>
          <button type="button" className="secondary-btn member-role-edit-btn"
            aria-label={`Edit ${member.name}\u2019s committee and badge`} onClick={() => setMode('edit')}>{member.unassignedFrom && options.canManage ? 'Assign committee' : 'Edit badge'}</button>
          {/* A head never removes the people who lead the club; the server refuses it too. */}
          {president || !badgeNote(member.position || '') ? <button ref={removeButton} type="button" className="delete-btn member-role-edit-btn"
            aria-label={`Remove ${member.name} from this club`} onClick={() => setMode('remove')}>Remove member</button> : null}
        </div>
      </>}
  </article>;
}

export function MemberRoster({ members, options, president, notice, reload, reloadAfterRemoval }) {
  return <>
    {notice ? <p className="member-roster-empty">{notice}</p> : null}
    {members.map((member, index) => <MemberCard key={member.id || member.email || index} member={member} options={options} president={president} reload={reload} reloadAfterRemoval={reloadAfterRemoval} />)}
  </>;
}

function DirectMemberField({ question }) {
  const props = { 'data-direct-member-interview-answer': text(question.key), required: Boolean(question.required) };
  return <div className="modal-field">
    <label>{text(question.label)}{question.required ? ' *' : ''}</label>
    {question.type === 'select' ? <select {...props}><option value="">Choose an answer</option>
      {(question.options || []).map((option, index) => <option key={index} value={text(option)}>{text(option)}</option>)}
    </select> : question.type === 'textarea' ? <textarea {...props} rows={3} maxLength={2000} />
      : <input {...props} type="text" maxLength={2000} />}
  </div>;
}

export function DirectMemberQuestions({ sections }) {
  if (!sections.some(section => section.questions?.length)) return <p className="member-interview-empty">No interview questions are configured for this club yet.</p>;
  return sections.map((section, index) => <section key={index} className="modal-interview-section">
    <h4>{text(section.title)}</h4>
    <div className="form-row modal-interview-question-grid">{(section.questions || []).map((question, position) => <DirectMemberField key={position} question={question} />)}</div>
  </section>);
}
