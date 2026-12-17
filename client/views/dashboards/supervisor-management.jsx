// The page at /dashboards/supervisor-management.html, served by Express (services/react-pages.js) from this file.
import { useEffect, useRef, useState } from 'react';
import { asset, AppIcons, CoreScripts, CoreStyles } from '../../components/page-head.jsx';
export const htmlProps = { "lang": "en" };

export function Head() {
  return (
    <>
      <meta charSet="UTF-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
      <title>{"Manage Faculty Advisors · MIU Activities"}</title>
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

// React logic: renders into <main data-react-root>, and into the admin dashboard's Faculty
// Advisors tool (/admin/supervisors) as window.mountSupervisorManagement, embedded (standalone = false).
export const panel = 'mountSupervisorManagement';

async function api(options) {
  const response = await fetch('/api/admin/supervisors', { credentials: 'same-origin', cache: 'no-store', ...options });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || 'Faculty Advisor management is unavailable.');
  return result;
}

const confirmAction = message => (window.miuConfirmAction || window.confirm)(message);

export function App({ standalone = true, onReady }) {
  const [data, setData] = useState(null);
  const [feedback, setFeedback] = useState('Loading assignments…');
  const [email, setEmail] = useState('');
  const [selected, setSelected] = useState(() => new Set());
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState('');
  const formRef = useRef(null);
  const emailRef = useRef(null);
  const assignmentsRef = useRef(null);

  async function load() {
    try {
      setData(await api());
      setFeedback('');
      return true;
    } catch (error) { setFeedback(error.message); return false; }
  }

  useEffect(() => { window.siteStartup?.track(load().finally(() => onReady?.())); }, []);

  function resetForm() {
    setEmail('');
    setSelected(new Set());
    if (formRef.current) formRef.current.dataset.miuDirty = 'false';
  }

  function openForm(nextEmail, clubIds) {
    setEmail(nextEmail);
    setSelected(new Set(clubIds));
    formRef.current?.scrollIntoView({ block: 'start', behavior: 'auto' });
    emailRef.current?.focus({ preventScroll: true });
  }

  function toggleClub(id, checked) {
    setSelected(current => {
      const next = new Set(current);
      if (checked) next.add(id); else next.delete(id);
      return next;
    });
  }

  async function save(event) {
    event.preventDefault();
    const assignedClubIds = data.clubs.map(club => club.id).filter(id => selected.has(id));
    if (!assignedClubIds.length) {
      setFeedback('Select at least one club for this Faculty Advisor.');
      assignmentsRef.current?.querySelector('input')?.focus();
      return;
    }
    setSaving(true);
    setFeedback('Saving Faculty Advisor…');
    try {
      const result = await api({ method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, assignedClubIds }) });
      if (result.savedToDatabase !== true) throw new Error('The database did not confirm this save. Your changes were not reported as saved.');
      resetForm();
      const message = result.message || 'Faculty Advisor assignments were saved and verified in the database.';
      setFeedback(message);
      if (!await load()) setFeedback('Assignments were saved and verified in the database, but the account list could not refresh. Reload to see the latest list.');
      else setFeedback(message);
    } catch (error) { setFeedback(error.message); }
    finally { setSaving(false); }
  }

  async function remove(account) {
    if (!await confirmAction(`Delete Faculty Advisor account ${account.email}? This removes its dashboard access. Previous review history will be kept.`)) return;
    setDeleting(account.email);
    setFeedback('Deleting Faculty Advisor account…');
    try {
      const result = await api({ method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: account.email }) });
      if (result.savedToDatabase !== true || result.deleted !== true) throw new Error('The database did not confirm removing this Faculty Advisor role.');
      if (email.trim().toLowerCase() === account.email) resetForm();
      const message = result.accountDeleted
        ? 'Faculty Advisor account deleted from the database. Previous review history has been kept.'
        : 'Faculty Advisor access was removed from this account. Its other dashboard roles remain active.';
      setFeedback(message);
      if (!await load()) setFeedback(message + ' The change is saved, but the list could not refresh. Reload to see it.');
    } catch (error) { setFeedback(error.message); }
    finally { setDeleting(''); }
  }

  const clubName = id => data.clubs.find(club => club.id === id)?.name || `Club #${id}`;

  return (
    <section className="committee-card supervisor-management-shell">
      <header className="supervisor-management-heading">
        <div>
          <span className="committee-label">ADMINISTRATION</span>
          <h1>Manage Faculty Advisors</h1>
          <p>Create Faculty Advisor accounts and assign the clubs they review.</p>
          <a href={standalone ? '/dashboards/staff-management.html' : '/admin/staff'}>Manage all staff roles</a>
        </div>
        {standalone && <a className="secondary-btn" href="/admin">Back to dashboard</a>}
      </header>
      <p id="supervisorAdminFeedback" role="status" aria-live="polite">{feedback}</p>
      <form id="supervisorAdminForm" className="supervisor-admin-form" hidden={!data} ref={formRef} onSubmit={save}>
        <div className="supervisor-form-heading"><h2>Faculty Advisor account</h2><p>Enter an existing email to update assignments.</p></div>
        <div className="supervisor-account-fields">
          <label htmlFor="supervisorEmail">Faculty Advisor email
            <input id="supervisorEmail" ref={emailRef} type="email" required maxLength={254} autoComplete="off" placeholder="doctor@university.edu" value={email} onChange={event => setEmail(event.target.value)} />
          </label>
        </div>
        <fieldset id="supervisorAssignments" ref={assignmentsRef}>
          <legend>Assigned clubs</legend>
          <div className="club-picker-grid">
            {data?.clubs.map(club => (
              <label className="supervisor-assignment" key={club.id}>
                <input type="checkbox" value={club.id} checked={selected.has(club.id)} onChange={event => toggleClub(club.id, event.target.checked)} />
                {club.name}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="supervisor-form-footer">
          <p>Advisors sign in with MIU Google.</p>
          <button className="primary-btn" type="submit" disabled={saving}>Save Faculty Advisor</button>
        </div>
      </form>
      <section className="supervisor-management-section" aria-labelledby="clubSupervisorsHeading">
        <div className="supervisor-section-heading"><h2 id="clubSupervisorsHeading">Faculty Advisors</h2></div>
        <div id="supervisorClubAssignments">
          {data?.clubs.map(club => {
            const owners = data.accounts.filter(account => account.assignedClubIds.includes(club.id));
            return (
              <article className="supervisor-record" key={club.id}>
                <h3>{club.name}</h3>
                <p>{owners.length ? owners.map(account => account.email).join(', ') : 'No Faculty Advisor assigned — new requests will wait for assignment.'}</p>
                <button type="button" className="secondary-btn" onClick={() => owners.length ? openForm(owners[0].email, owners[0].assignedClubIds) : openForm('', [club.id])}>
                  {owners.length ? 'Edit Faculty Advisor' : 'Add Faculty Advisor'}
                </button>
              </article>
            );
          })}
        </div>
      </section>
      <section className="supervisor-management-section" aria-labelledby="supervisorAccountsHeading">
        <div className="supervisor-section-heading"><h2 id="supervisorAccountsHeading">Faculty Advisor accounts</h2></div>
        <div id="supervisorAccounts">
          {data && !data.accounts.length && 'No Faculty Advisors have been created.'}
          {data?.accounts.map(account => (
            <article className="supervisor-record" key={account.email}>
              <h3>{account.email}</h3>
              <p>{account.assignedClubIds.map(clubName).join(', ') || 'No assigned clubs'}</p>
              <div className="supervisor-account-actions">
                <button type="button" className="secondary-btn" disabled={deleting === account.email} onClick={() => openForm(account.email, account.assignedClubIds)}>Edit assignments</button>
                <button type="button" className="delete-btn" disabled={deleting === account.email} onClick={() => remove(account)}>Delete</button>
              </div>
            </article>
          ))}
        </div>
      </section>
    </section>
  );
}
