// The page at /dashboards/staff-management.html, served by Express (services/react-pages.js) from this file.
import { Fragment, useEffect, useRef, useState } from 'react';
import { asset, AppIcons, CoreScripts, CoreStyles } from '../../components/page-head.jsx';
export const htmlProps = { "lang": "en" };

export function Head() {
  return (
    <>
      <meta charSet="UTF-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
      <title>{"Staff roles · MIU Activities"}</title>
      <CoreScripts />
      <CoreStyles />
      <link rel="stylesheet" href={asset('/assets/css/pages/supervisor-dashboard.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/supervisor-management.css')} />
      <script src={asset('/assets/js/theme.js')} defer></script>
      <script src={asset('/assets/js/layout.js')} defer></script>
      <link rel="stylesheet" href={asset('/assets/css/modal-controls.css')} />
      <AppIcons />
      <link rel="stylesheet" href={asset('/assets/css/site-polish.css')} />
      <link rel="stylesheet" href={asset('/assets/css/redesign.css')} />
      <link rel="stylesheet" href={asset('/assets/css/sidebar-clean.css')} />
    </>
  );
}

export function Body() {
  return (
    <>
      <div id="site-header"></div>
      {' '}
      <main className="app-container supervisor-main supervisor-management" data-react-root></main>
      <div id="site-footer"></div>
    </>
  );
}

// React logic: renders into <main data-react-root>, and into the admin dashboard's Staff tool
// (/admin/staff, services/admin-dashboard-pages.js) embedded (standalone = false: no Back link).
export const panel = 'mountStaffManagement';
const MIU_EMAIL = /^[a-z0-9._%+-]+@miuegypt\.edu\.eg$/i;
const ONE_CLUB = ['president', 'vice_president', 'head'];
const SCOPED = [...ONE_CLUB, 'supervisor'];

async function api(options = {}, query = '') {
  const response = await fetch(`/api/admin/staff-accounts${query}`, { credentials: 'same-origin', cache: 'no-store', ...options });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || 'Staff account management is unavailable.');
  return result;
}

function currentAssignments(account) {
  if (Array.isArray(account.assignments) && account.assignments.length) return account.assignments;
  return [{ role: account.role, clubId: account.clubId, assignedClubIds: account.assignedClubIds || [], committee: account.committee || '' }];
}

function formatLastUpdated(value) {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
    : 'Not available';
}

let rowKey = 1;
function newRow(assignment = {}) {
  const clubIds = assignment.role === 'supervisor' ? assignment.assignedClubIds || []
    : ONE_CLUB.includes(assignment.role) && assignment.clubId ? [assignment.clubId] : [];
  return { key: rowKey++, role: assignment.role || '', clubIds: clubIds.map(Number), committee: assignment.committee || '' };
}

function AssignmentRow({ row, index, count, data, occupied, onChange, onRemove }) {
  const scoped = SCOPED.includes(row.role);
  const toggleClub = (id, checked) => {
    if (checked) onChange({ clubIds: ONE_CLUB.includes(row.role) ? [id] : [...row.clubIds, id] });
    else onChange({ clubIds: row.clubIds.filter(item => item !== id) });
  };
  return (
    <section className="staff-role-assignment">
      <div className="staff-role-assignment-heading">
        <h3>{`Dashboard ${index + 1}`}</h3>
        <button type="button" className="text-button" disabled={count === 1} onClick={onRemove}>Remove</button>
      </div>
      <div className="supervisor-account-fields">
        <label>Dashboard role<select required value={row.role} onChange={event => onChange({ role: event.target.value })}>
          <option value="">Choose a role</option>
          {Object.entries(data.roles).filter(([value]) => !occupied.has(value) || value === row.role)
            .map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
      </div>
      <fieldset className="staff-role-clubs" hidden={!scoped}>
        <legend>Assigned clubs</legend>
        <div className="club-picker-grid">
          {data.clubs.map(club => (
            <label key={club.id} className="supervisor-assignment">
              <input type="checkbox" value={club.id} checked={row.clubIds.includes(Number(club.id))} onChange={event => toggleClub(Number(club.id), event.target.checked)} />
              {club.name}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="staff-role-committee" hidden={row.role !== 'head'}>Committee name<input maxLength={100} placeholder="For example: IT"
        required={row.role === 'head'} value={row.committee} onChange={event => onChange({ committee: event.target.value })} /></label>
    </section>
  );
}

export function App({ standalone = true, onReady }) {
  const [data, setData] = useState(null);
  const [rows, setRows] = useState([]);
  const [email, setEmail] = useState('');
  const [emailNote, setEmailNote] = useState(null);
  const [feedback, setFeedback] = useState({ text: 'Loading staff accounts…', error: false });
  const [search, setSearch] = useState('');
  const [searchStatus, setSearchStatus] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(() => new Set());
  const formRef = useRef(null);
  const emailRef = useRef(null);
  const rowsRef = useRef(null);
  const accountsRef = useRef(null);
  const focusLastRow = useRef(false);
  const lookups = useRef({ email: 0, emailTimer: 0, directory: 0, directoryTimer: 0 });

  useEffect(() => {
    const startup = api().then(result => {
      setData(result);
      setRows([newRow()]);
      setFeedback({ text: '', error: false });
    }).catch(error => setFeedback({ text: error.message, error: false }));
    window.siteStartup?.track(startup.finally(() => onReady?.()));
  }, []);
  useEffect(() => {
    if (focusLastRow.current) { focusLastRow.current = false; rowsRef.current?.lastElementChild?.querySelector('select')?.focus(); }
  }, [rows]);

  const summary = item => {
    const ids = item.role === 'supervisor' ? item.assignedClubIds || [] : ONE_CLUB.includes(item.role) && item.clubId ? [item.clubId] : [];
    const clubNames = ids.map(id => data.clubs.find(club => club.id === Number(id))?.name || `Club #${id}`);
    return [data.roles[item.role] || item.role, item.committee, ...clubNames].filter(Boolean).join(' · ');
  };
  const replaceAccount = (accounts, account, term) => {
    const rest = accounts.filter(item => item.email.toLowerCase() !== term);
    return account ? [...rest, account] : rest;
  };

  function emailStatus() {
    if (emailNote !== null) return emailNote;
    const term = email.trim().toLowerCase();
    if (!data || !term) return '';
    const exact = data.accounts.find(account => account.email.toLowerCase() === term);
    if (exact) {
      const assignments = currentAssignments(exact);
      return `Saved dashboard role${assignments.length === 1 ? '' : 's'}: ${assignments.map(summary).join(' · ')}`;
    }
    const matches = data.accounts.filter(account => account.email.toLowerCase().includes(term)).slice(0, 3);
    return matches.length
      ? `Matching staff: ${matches.map(account => `${account.email} — ${currentAssignments(account).map(summary).join(', ')}`).join(' | ')}`
      : 'No saved staff role matches this email yet.';
  }

  function changeEmail(value) {
    setEmail(value);
    setEmailNote(null);
    const term = value.trim().toLowerCase();
    const revision = ++lookups.current.email;
    if (!MIU_EMAIL.test(term)) return;
    // An exact email lookup is authoritative across roles; a dashboard filter must not hide it.
    setRoleFilter('');
    setEmailNote('Checking saved staff roles…');
    clearTimeout(lookups.current.emailTimer);
    lookups.current.emailTimer = setTimeout(async () => {
      try {
        const result = await api({}, `?email=${encodeURIComponent(term)}`);
        if (revision !== lookups.current.email || emailRef.current?.value.trim().toLowerCase() !== term) return;
        setData(current => ({ ...current, accounts: replaceAccount(current.accounts, result.account, term) }));
        setEmailNote(null);
      } catch {
        if (revision === lookups.current.email) setEmailNote('Could not check saved staff roles. Try again in a moment.');
      }
    }, 300);
  }

  function changeSearch(value) {
    setSearch(value);
    const term = value.trim().toLowerCase();
    const revision = ++lookups.current.directory;
    clearTimeout(lookups.current.directoryTimer);
    setSearchStatus('');
    if (!data || !MIU_EMAIL.test(term)) return;
    setRoleFilter('');
    setSearchStatus('Checking this email in the database…');
    lookups.current.directoryTimer = setTimeout(async () => {
      try {
        const result = await api({}, `?email=${encodeURIComponent(term)}`);
        if (revision !== lookups.current.directory) return;
        setData(current => ({ ...current, accounts: replaceAccount(current.accounts, result.account, term) }));
        setSearchStatus(result.account ? 'Dashboard roles loaded from the database.' : 'No saved dashboard roles were found for this email in the database.');
      } catch (error) {
        if (revision === lookups.current.directory) setSearchStatus(error.message || 'Could not check this email in the database.');
      }
    }, 250);
  }

  function edit(account) {
    setEmail(account.email);
    setEmailNote(null);
    const editable = currentAssignments(account).filter(item => Object.hasOwn(data.roles, item.role));
    setRows(editable.length ? editable.map(newRow) : [newRow()]);
    formRef.current?.scrollIntoView({ block: 'start', behavior: 'auto' });
    emailRef.current?.focus({ preventScroll: true });
    setFeedback({ text: `Editing ${account.email}`, error: false });
  }

  async function remove(account) {
    if (!await (window.miuConfirmAction || window.confirm)(`Delete all dashboard roles for ${account.email}? This removes this account's staff dashboard access.`)) return;
    setDeleting(current => new Set(current).add(account.email));
    try {
      const result = await api({ method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: account.email }) });
      if (result.deletedFromDatabase !== true) throw new Error('The database did not confirm the deletion.');
      setData(current => ({ ...current, accounts: current.accounts.filter(item => item.email.toLowerCase() !== account.email.toLowerCase()) }));
      if (emailRef.current?.value.trim().toLowerCase() === account.email.toLowerCase()) { setEmail(''); setRows([newRow()]); }
      setEmailNote(null);
      setFeedback({ text: result.message, error: false });
    } catch (error) {
      setFeedback({ text: error.message, error: true });
    } finally {
      setDeleting(current => { const next = new Set(current); next.delete(account.email); return next; });
    }
  }

  async function save(event) {
    event.preventDefault();
    const fail = (text, focus) => { setFeedback({ text, error: true }); focus?.focus(); };
    setFeedback({ text: '', error: false });
    const form = formRef.current;
    const invalid = form.querySelector(':invalid');
    if (invalid) {
      fail(invalid === emailRef.current ? 'Enter a valid MIU Google email.'
        : invalid.matches('select') ? 'Choose a dashboard role for every assignment.' : 'Complete the highlighted field.', invalid);
      return;
    }
    const sections = [...rowsRef.current.querySelectorAll('.staff-role-assignment')];
    const assignments = rows.map(row => ({ role: row.role, assignedClubIds: row.clubIds, committee: row.committee.trim() }));
    for (const [index, item] of assignments.entries()) {
      if (!item.role) return fail('Choose a dashboard role for every assignment.', rowsRef.current.querySelector('select:invalid'));
      if (SCOPED.includes(item.role) && !item.assignedClubIds.length) return fail(`Select at least one club for ${data.roles[item.role]}.`, sections[index]?.querySelector('.staff-role-clubs input'));
      if (ONE_CLUB.includes(item.role) && item.assignedClubIds.length !== 1) return fail(`Select exactly one club for ${data.roles[item.role]}.`);
      if (item.role === 'head' && !item.committee) return fail('Enter the committee for the committee head role.', sections[index]?.querySelector('.staff-role-committee input'));
    }
    setSaving(true);
    setFeedback({ text: 'Saving dashboard roles…', error: false });
    // Discard any pre-save lookup response so it cannot overwrite fresh data.
    lookups.current.email++; clearTimeout(lookups.current.emailTimer);
    lookups.current.directory++; clearTimeout(lookups.current.directoryTimer);
    setRoleFilter('');
    let saved;
    try {
      saved = await api({ method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, assignments }) });
      if (saved.savedToDatabase !== true) throw new Error('The database did not confirm this save. Your changes were not reported as saved.');
    } catch (error) {
      setFeedback({ text: error.message, error: true });
      setSaving(false);
      return;
    }
    const account = { ...saved, email: saved.email || email.trim().toLowerCase() };
    const message = saved.message || 'Dashboard roles were saved and verified in the database.';
    form.dataset.miuDirty = 'false';
    setData(current => ({ ...current, accounts: replaceAccount(current.accounts, account, account.email.toLowerCase()).sort((a, b) => a.email.localeCompare(b.email)) }));
    setSearch(account.email);
    setSearchStatus(`Saved roles confirmed in the database for ${account.email}.`);
    setEmail(account.email);
    setEmailNote(null);
    setFeedback({ text: message, error: false });
    setSaving(false);
    requestAnimationFrame(() => accountsRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    try {
      const latest = await api();
      let confirmed = latest.accounts.find(item => item.email.toLowerCase() === account.email.toLowerCase());
      if (!confirmed) {
        confirmed = (await api({}, `?email=${encodeURIComponent(account.email)}`)).account;
        if (confirmed) latest.accounts.push(confirmed);
      }
      if (!confirmed) throw new Error('The role was verified during save, but the refreshed account list did not return it.');
      latest.accounts.sort((a, b) => a.email.localeCompare(b.email));
      setData(latest);
      setSearchStatus(`Saved roles confirmed in the database for ${account.email}.`);
      setFeedback({ text: message, error: false });
    } catch {
      setFeedback({ text: 'Dashboard roles were saved and verified in the database. The account list could not refresh; the saved roles are still shown above.', error: false });
    }
  }

  const feedbackLine = <p id="staffFeedback" className={feedback.error ? 'is-error' : undefined} role="status" aria-live="polite">{feedback.text}</p>;
  const term = search.trim().toLowerCase();
  const visible = data ? data.accounts.filter(account => window.MiuSearch.matchesSearch(term, account.email, currentAssignments(account).map(summary))
    && (!roleFilter || currentAssignments(account).some(item => item.role === roleFilter)))
    .sort((left, right) => (Date.parse(right.updatedAt || '') || 0) - (Date.parse(left.updatedAt || '') || 0) || left.email.localeCompare(right.email)) : [];
  const note = emailStatus();

  return (
    <section className="committee-card supervisor-management-shell">
      <header className="supervisor-management-heading">
        <div>
          <span className="committee-label">ADMINISTRATION</span>
          <h1>{"Staff accounts & roles"}</h1>
          <p>Assign an MIU Google email to its dashboard and club responsibilities.</p>
        </div>
        {standalone && <a className="secondary-btn" href="/admin">Back to dashboard</a>}
      </header>{' '}
      {!data && feedbackLine}{' '}
      <p className="staff-access-note">Admin access uses the Software Development role.</p>{' '}
      <form id="staffForm" className="supervisor-admin-form" hidden={!data} noValidate ref={formRef} onSubmit={save}>
        <div className="supervisor-form-heading">
          <h2>Assign dashboard roles</h2>
          <p>Saving role changes signs out active sessions.</p>
        </div>{' '}
        <div className="supervisor-account-fields">
          <label htmlFor="staffEmail">
            MIU Google email
            <input id="staffEmail" type="email" required maxLength="254" placeholder="staff@miuegypt.edu.eg" autoComplete="off" ref={emailRef} value={email} onChange={event => changeEmail(event.target.value)} />
            <small id="staffEmailRoleStatus" className="staff-email-role-status" role="status" aria-live="polite" hidden={!note}>{note}</small>
          </label>
        </div>{' '}
        <div id="staffRoleAssignments" className="staff-role-assignments" ref={rowsRef}>
          {data && rows.map((row, index) => (
            <AssignmentRow key={row.key} row={row} index={index} count={rows.length} data={data}
              occupied={new Set(rows.filter(other => other !== row).map(other => other.role).filter(Boolean))}
              onChange={patch => setRows(current => current.map(item => item === row ? { ...item, ...patch } : item))}
              onRemove={() => setRows(current => current.filter(item => item !== row))} />
          ))}
        </div>{' '}
        <button id="staffAddRoleBtn" className="secondary-btn" type="button" hidden={!data || rows.length >= Object.keys(data.roles).length}
          onClick={() => { focusLastRow.current = true; setRows(current => [...current, newRow()]); }}>Add another dashboard</button>{' '}
        <div className="supervisor-form-footer">
          <div id="staffSaveMessages">{data && feedbackLine}</div>
          <button className="primary-btn" type="submit" disabled={saving}>Save dashboard roles</button>
        </div>
      </form>{' '}
      <section className="supervisor-management-section">
        <div className="supervisor-section-heading">
          <h2>Assigned staff</h2>
        </div>{' '}
        <div className="staff-directory-filters">
          <label htmlFor="staffSearch">
            Search staff
            <input id="staffSearch" type="search" placeholder="Email, role, or club" value={search} onChange={event => changeSearch(event.target.value)} />
            <small>Full MIU email searches across all roles.</small>
          </label>{' '}
          <label htmlFor="staffRoleFilter">
            Dashboard role
            <select id="staffRoleFilter" value={roleFilter} onChange={event => setRoleFilter(event.target.value)}>
              <option value="">All dashboard roles</option>
              {data && Object.entries(data.roles).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </div>{' '}
        <p id="staffSearchStatus" className="staff-search-status" role="status" aria-live="polite">{searchStatus}</p>{' '}
        <div id="staffAccounts" className="staff-account-grid" ref={accountsRef}>
          {data && visible.map(account => (
            <article key={account.email} className="supervisor-record">
              <h3>{account.email}</h3>
              <div className="staff-role-badges">
                {currentAssignments(account).map((item, index) => <span key={index} className="supervisor-status">{data.roles[item.role] || item.role}</span>)}
              </div>
              <p>{currentAssignments(account).map(summary).join(' | ')}</p>
              <p className="staff-account-updated">{`Last updated: ${formatLastUpdated(account.updatedAt)}`}</p>
              <div className="staff-account-actions">
                <button type="button" className="secondary-btn" onClick={() => edit(account)}>Edit dashboards</button>
                {account.isGlobalAdmin
                  ? <small>Administrator access comes from the Software Development role.</small>
                  : <button type="button" className="text-button staff-delete-account" aria-label={`Delete staff roles for ${account.email}`}
                    disabled={deleting.has(account.email)} onClick={() => remove(account)}>Delete account</button>}
              </div>
            </article>
          ))}
          {data && !visible.length && (
            <Fragment>
              <p>{roleFilter ? `No accounts match “${data.roles[roleFilter] || 'this role'}” and the current search.` : 'No matching staff accounts.'}</p>
              {roleFilter && <button type="button" className="secondary-btn" onClick={() => setRoleFilter('')}>Clear role filter</button>}
            </Fragment>
          )}
        </div>
      </section>
    </section>
  );
}
