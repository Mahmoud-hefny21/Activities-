import { useState } from 'react';
import { SiteDialog } from '../shared/site-dialog.jsx';
import PERMISSIONS from '../../../services/clubs/head-permissions.json';

// What the server says a committee's head can do without any permission.
const ALREADY = [
  ['content', 'Already has Content Studio.'],
  ['attendance', 'Already manages attendance.']
];

// The same names as in Content Studio, then the club's other tools.
const GROUPS = [...new Set(PERMISSIONS.map(item => item.group))].map(name => ({
  name,
  items: PERMISSIONS.filter(item => item.group === name)
}));

function PermissionGroup({ name, items, chosen, onChange }) {
  const all = items.every(item => chosen.includes(item.key));
  return (
    <section className="head-permission-group" aria-label={name}>
      <header>
        <h5>{name}</h5>
        <button
          type="button"
          className="secondary-btn"
          onClick={() =>
            onChange(
              items.map(item => item.key),
              !all
            )
          }
        >
          {all ? 'Turn all off' : 'Turn all on'}
        </button>
      </header>
      <div className="head-permissions-list">
        {items.map(({ key, label, detail }) => (
          <label key={key} className="qb-switch head-permission-item">
            <span className="head-permission-copy">
              <strong>{label}</strong>
              <small>{detail}</small>
            </span>
            <input
              type="checkbox"
              role="switch"
              name="permissions"
              value={key}
              checked={chosen.includes(key)}
              onChange={event => onChange([key], event.target.checked)}
            />
            <span className="qb-switch-track" aria-hidden="true"></span>
          </label>
        ))}
      </div>
    </section>
  );
}

// The extra permissions of one head, in a popup so the list stays compact.
function HeadPermissionsDialog({ head, onSave, onClose }) {
  const [chosen, setChosen] = useState(head.permissions || []);
  const [state, setState] = useState({ busy: false, error: '' });
  const change = (keys, on) => setChosen(now => (on ? [...new Set([...now, ...keys])] : now.filter(key => !keys.includes(key))));
  // A saved list closes the popup (the heads are drawn again); a refusal is shown here.
  async function save(event) {
    event.preventDefault();
    setState({ busy: true, error: '' });
    const error = await onSave(
      head,
      PERMISSIONS.map(item => item.key).filter(key => chosen.includes(key))
    );
    if (error) setState({ busy: false, error });
  }
  return (
    <SiteDialog
      eyebrow="COMMITTEE PERMISSIONS"
      title={`Permissions · ${head.committee} ${head.title || 'Head'}`}
      note={head.email}
      label={`Permissions of ${head.email}`}
      onClose={onClose}
    >
      {close => (
        <form className="site-dialog-form" aria-label={`Permissions of ${head.email}`} onSubmit={save}>
          <div className="site-dialog-body">
            <p className="site-dialog-intro">Extra tools for this head.</p>
            {ALREADY.filter(([key]) => head.already?.[key]).map(([key, text]) => (
              <p key={key} className="site-dialog-point">
                {text} Comes with the committee.
              </p>
            ))}
            {GROUPS.map(({ name, items }) => (
              <PermissionGroup key={name} name={name} items={items} chosen={chosen} onChange={change} />
            ))}
            <p className="admin-feedback is-error" role="alert" hidden={!state.error}>
              {state.error}
            </p>
          </div>
          <div className="site-dialog-footer">
            <button type="button" className="secondary-btn" onClick={close}>
              Cancel
            </button>
            <button type="submit" className="primary-btn" disabled={state.busy}>
              {state.busy ? 'Saving…' : 'Save permissions'}
            </button>
          </div>
        </form>
      )}
    </SiteDialog>
  );
}

function HeadRow({ head, onSave, onSavePermissions, onDelete, onCancel }) {
  const [editing, setEditing] = useState('');
  const given = PERMISSIONS.filter(item => head.permissions?.includes(item.key)).map(item => item.label);
  if (editing === 'details')
    return (
      <form className="committee-head-edit-form" onSubmit={event => onSave(head, event)}>
        <label>
          Committee
          <input name="committee" type="text" defaultValue={String(head.committee ?? '')} maxLength={100} required />
        </label>
        <label>
          Role
          <select name="title" defaultValue={head.title === 'Co-Head' ? 'co_head' : 'head'}>
            <option value="head">Head</option>
            <option value="co_head">Co-Head</option>
          </select>
        </label>
        <label>
          Head MIU Google email
          <input name="email" type="email" defaultValue={String(head.email ?? '')} maxLength={254} required />
        </label>
        <div className="committee-head-edit-actions">
          <button type="submit" className="primary-btn">
            Save changes
          </button>
          <button
            type="button"
            className="secondary-btn"
            onClick={() => {
              setEditing('');
              onCancel?.();
            }}
          >
            Cancel
          </button>
        </div>
      </form>
    );
  return (
    <>
      <div className="committee-head-row">
        <div className="committee-head-details">
          <strong>
            {String(head.committee)} {head.title || 'Head'}
          </strong>
          <span>{String(head.email ?? '')}</span>
          {given.length ? <span className="committee-head-perms">Also manages: {given.join(', ')}</span> : null}
        </div>
        <div className="committee-head-actions">
          <button type="button" className="secondary-btn" onClick={() => setEditing('details')}>
            Edit
          </button>
          <button type="button" className="secondary-btn" onClick={() => setEditing('permissions')}>
            Permissions
          </button>
          <button type="button" className="delete-btn" onClick={() => onDelete(head)}>
            Delete
          </button>
        </div>
      </div>
      {editing === 'permissions' && <HeadPermissionsDialog head={head} onSave={onSavePermissions} onClose={() => setEditing('')} />}
    </>
  );
}

export function CommitteeHeads({ heads, onSave, onSavePermissions, onDelete, onCancel }) {
  const [query, setQuery] = useState('');
  const [committee, setCommittee] = useState('');
  if (!heads.length) return <p className="committee-head-empty">No committee heads have been added yet.</p>;
  const committees = [...new Set(heads.map(head => String(head.committee ?? '')).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const needle = query.trim().toLocaleLowerCase();
  const visible = heads.filter(head => {
    if (committee && String(head.committee ?? '') !== committee) return false;
    if (!needle) return true;
    const permNames = PERMISSIONS.filter(item => head.permissions?.includes(item.key))
      .map(item => item.label)
      .join(' ');
    return `${head.committee ?? ''} ${head.title || 'Head'} ${head.email ?? ''} ${permNames}`.toLocaleLowerCase().includes(needle);
  });
  return (
    <>
      {heads.length > 3 && (
        <div className="team-filter-bar">
          <label>
            Search heads
            <input type="search" placeholder="Name, email, or permission…" value={query} onChange={event => setQuery(event.target.value)} />
          </label>
          <label>
            Committee
            <select value={committee} onChange={event => setCommittee(event.target.value)}>
              <option value="">All ({heads.length})</option>
              {committees.map(name => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <div className="committee-head-grid">
        {visible.length ? (
          visible.map(head => (
            <HeadRow
              key={`${head.committee}:${head.email}`}
              head={head}
              onSave={onSave}
              onSavePermissions={onSavePermissions}
              onDelete={onDelete}
              onCancel={onCancel}
            />
          ))
        ) : (
          <p className="committee-head-empty">No committee heads match that filter.</p>
        )}
      </div>
    </>
  );
}

export function VicePresidents({ people, onDelete }) {
  if (!people.length) return <p className="committee-head-empty">No vice presidents have been added yet.</p>;
  return (
    <div className="committee-head-grid">
      {people.map(({ email }) => (
        <div key={email} className="committee-head-row">
          <div className="committee-head-details">
            <strong>Vice President</strong>
            <span>{email}</span>
          </div>
          <div className="committee-head-actions">
            <button type="button" className="delete-btn" onClick={() => onDelete(email)}>
              Delete
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

const statuses = [
  ['open', 'Open'],
  ['full', 'Full'],
  ['closed', 'Closed']
];
function leaderSummary(heads) {
  const main = heads.filter(item => (item.title || 'Head') === 'Head').length;
  const co = heads.length - main;
  return [main ? `${main} ${main === 1 ? 'Head' : 'Heads'}` : '', co ? `${co} ${co === 1 ? 'Co-Head' : 'Co-Heads'}` : '']
    .filter(Boolean)
    .join(' · ');
}
// Every committee of the club: compact header + member pill, collapsible leaders peek when 2+, and availability/remove actions.
// In many clubs most members are General: they are counted in a card of their own, which cannot be edited.
export function ClubCommittees({ committees, general = 0, onOffer, onRemove }) {
  const [query, setQuery] = useState('');
  const needle = query.trim().toLocaleLowerCase();
  // A row that does not match is only hidden, so a status chosen in it is still there to save.
  const matches = ({ committee, heads }) => `${committee} ${heads.map(item => item.email).join(' ')}`.toLocaleLowerCase().includes(needle);
  const showGeneral = general > 0 && 'general'.includes(needle);
  return (
    <>
      {committees.length > 4 && (
        <div className="team-filter-bar team-filter-single">
          <label>
            Search committees
            <input
              type="search"
              placeholder="Filter by committee name or head email…"
              value={query}
              onChange={event => setQuery(event.target.value)}
            />
          </label>
        </div>
      )}
      <div className="committee-cards-grid">
        {committees.map(({ committee, status, heads, members }) => (
          <div
            key={committee}
            className="committee-head-row committee-summary-row"
            ref={row => row?.style.setProperty('display', matches({ committee, heads }) ? '' : 'none', 'important')}
          >
            <div className="committee-head-details">
              <div className="committee-title-line">
                <strong>{committee}</strong>
                <span className="committee-head-perms">
                  {members} {members === 1 ? 'member' : 'members'}
                </span>
              </div>
              {!heads.length ? (
                <span className="committee-no-head">No head yet</span>
              ) : heads.length === 1 ? (
                <span className="committee-single-leader">
                  {heads[0].title || 'Head'}: {heads[0].email}
                </span>
              ) : (
                <details className="committee-leaders-peek">
                  <summary>{leaderSummary(heads)}</summary>
                  <ul>
                    {[...heads]
                      .sort((a, b) => /^Co-/.test(a.title) - /^Co-/.test(b.title))
                      .map(({ email, title }) => (
                        <li key={email}>
                          <span>{title || 'Head'}</span>
                          {email}
                        </li>
                      ))}
                  </ul>
                </details>
              )}
            </div>
            <div className="committee-head-actions">
              {status ? (
                <select data-committee={committee} aria-label={`Applications to ${committee}`} defaultValue={status}>
                  {statuses.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              ) : (
                <button type="button" className="secondary-btn" title="Students can choose it" onClick={() => onOffer(committee)}>
                  Add to form
                </button>
              )}
              <button
                type="button"
                className="delete-btn"
                aria-label={`Remove the ${committee} committee`}
                onClick={() => onRemove({ committee, heads, members })}
              >
                Remove
              </button>
            </div>
          </div>
        ))}
        {showGeneral && (
          <div className="committee-head-row committee-summary-row">
            <div className="committee-head-details">
              <div className="committee-title-line">
                <strong>General</strong>
                <span className="committee-head-perms">
                  {general} {general === 1 ? 'member' : 'members'}
                </span>
              </div>
            </div>
          </div>
        )}
        {!committees.length ? (
          <p className="committee-head-empty">No committees yet.</p>
        ) : (
          !showGeneral && !committees.some(matches) && <p className="committee-head-empty">No committees match that search.</p>
        )}
      </div>
    </>
  );
}
