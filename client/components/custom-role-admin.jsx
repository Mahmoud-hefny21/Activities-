import { useRef, useState } from 'react';

const names = { requests: 'Request inbox', notifications: 'Notifications', event: 'Events', feed: 'Feed posts', sponsor: 'Sponsors', booth: 'Booths', entry_permit: 'Entry permits', year_plan: 'Year plans', speaker: 'Club speakers', speaker_miu: 'MIU speakers', speaker_public: 'External speakers', approve: 'Approve', reject: 'Reject', request_changes: 'Request corrections', comment: 'Add comments', assign: 'Assign reviewers', forward: 'Escalate', history: 'View history', view_all: 'View all within scope' };
export async function requestCustomRoles(path = '', options = {}) {
  const response = await fetch('/api/admin/custom-roles' + path, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...options,
    headers: { 'Content-Type': 'application/json' }
  });
  const value = await response.json();
  if (!response.ok) throw Error(value.message || 'Changes could not be confirmed.');
  return value;
}

const newMember = () => ({ email: '', clubIds: [] });
const newRole = () => ({
  name: '', description: '', enabled: true, scope: 'clubs', modules: ['requests', 'notifications'],
  requestTypes: ['event'], permissions: ['approve', 'reject', 'request_changes', 'comment', 'history', 'view_all'],
  members: [newMember()]
});
const savedMessage = 'Saved. The assigned staff will see this dashboard in My dashboards. Add the role to approval stages to begin reviewing.';
const deletedMessage = 'Role deleted. Its dashboard no longer exists.';

function RoleChecks({ items, selected, name }) {
  return <div className="workflow-checks">
    {items.map(id => <label key={id}>
      <input type="checkbox" name={name} value={id} defaultChecked={selected.includes(id)} />{names[id] || id}
    </label>)}
  </div>;
}

function MemberFields({ member, clubs, scope, remove }) {
  return <section className="custom-role-member" data-role-member="">
    <div className="workflow-section-heading">
      <label>MIU staff email<input type="email" name="email" required maxLength={254} placeholder="staff@miuegypt.edu.eg" defaultValue={member.email} /></label>
      <button className="secondary-btn" type="button" data-remove-member="" onClick={remove}>Remove</button>
    </div>
    <fieldset className="workflow-fieldset" data-member-clubs="" hidden={scope !== 'clubs'}>
      <legend>Assigned clubs</legend><div className="workflow-checks">
        {clubs.map(club => <label key={club.id}>
          <input type="checkbox" name="clubIds" value={club.id} defaultChecked={member.clubIds.includes(Number(club.id))} />{club.name}
        </label>)}
      </div>
    </fieldset>
  </section>;
}

function RoleForm({ role, data, onSaved, feedback: initialFeedback }) {
  const [scope, setScope] = useState(role.scope);
  const [review, setReview] = useState(role.modules.includes('requests'));
  const [members, setMembers] = useState(() => role.members.map((member, key) => ({ ...member, key })));
  const nextMember = useRef(role.members.length);
  const [feedback, setFeedback] = useState(initialFeedback);
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);

  function addMember() {
    const key = nextMember.current++;
    setMembers(list => [...list, { ...newMember(), key }]);
  }

  function sync(event) {
    const form = new FormData(event.currentTarget);
    setScope(form.get('scope'));
    setReview(form.getAll('modules').includes('requests'));
  }

  async function save(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(false);
    setFeedback('Saving role and staff assignments\u2026');
    const form = event.currentTarget;
    const fields = new FormData(form);
    const modules = fields.getAll('modules');
    const scope = fields.get('scope');
    const payload = {
      version: role.version,
      name: fields.get('name'),
      description: fields.get('description'),
      scope,
      enabled: fields.has('enabled'),
      modules,
      requestTypes: modules.includes('requests') ? fields.getAll('requestTypes') : [],
      permissions: modules.includes('requests') ? fields.getAll('permissions') : [],
      members: [...form.querySelectorAll('[data-role-member]')].map(row => ({
        email: row.querySelector('[name="email"]').value,
        clubIds: scope === 'clubs' ? [...row.querySelectorAll('[name="clubIds"]:checked')].map(input => Number(input.value)) : []
      }))
    };
    try {
      const saved = await requestCustomRoles(role.key ? '/' + role.key : '', { method: role.key ? 'PUT' : 'POST', body: JSON.stringify(payload) });
      onSaved(await requestCustomRoles(), saved.key);
    } catch (error) {
      setFeedback(error.message);
      setError(true);
      setSaving(false);
    }
  }

  // Only a role with no staff and no approval stage can go; the server refuses any other with the reason.
  async function remove() {
    if (saving) return;
    if (!await (window.miuConfirmAction || window.confirm)(`Delete the role "${role.name}" and its dashboard? This cannot be undone.`)) return;
    setSaving(true);
    setError(false);
    setFeedback('Deleting role…');
    try {
      await requestCustomRoles('/' + role.key, { method: 'DELETE', body: JSON.stringify({ version: role.version }) });
      onSaved(await requestCustomRoles(), null, deletedMessage);
    } catch (error) {
      setFeedback(error.message);
      setError(true);
      setSaving(false);
    }
  }

  return <>
    <h2>{role.key ? 'Edit role' : 'Create role & dashboard'}</h2>
    <form data-role-form="" onChange={sync} onSubmit={save}>
      <div className="workflow-grid">
        <label>Role / dashboard name<input name="name" maxLength={80} required defaultValue={role.name} placeholder="For example: Activities Review Team" /></label>
        <label>Club access<select name="scope" defaultValue={role.scope}><option value="clubs">Assigned clubs only</option><option value="global">All clubs</option></select></label>
      </div>
      <label>Short description<input name="description" maxLength={300} defaultValue={role.description} /></label>
      <label className="workflow-toggle"><input name="enabled" type="checkbox" defaultChecked={role.enabled} /> Role active</label>
      {role.usedBy?.length > 0 && <p className="workflow-note" data-role-usage="">
        {'Used in approval stages: ' + role.usedBy.map(use => `"${use.stage}" in ${use.workflow}`).join(', ') + '. Remove it from those stages before turning it off or taking away what they need.'}
      </p>}
      <h3>What appears in the dashboard?</h3>
      <RoleChecks items={data.modules} selected={role.modules} name="modules" />
      <div data-review-settings="" hidden={!review}>
        <h3>Request types</h3><RoleChecks items={data.types} selected={role.requestTypes} name="requestTypes" />
        <h3>What can this role do?</h3>
        <p className="workflow-note">Reviewing also needs the matching workflow stage.</p>
        <RoleChecks items={data.permissions} selected={role.permissions} name="permissions" />
      </div>
      <div className="workflow-section-heading">
        <h3>Assigned staff</h3><button type="button" className="secondary-btn" data-add-member="" onClick={addMember}>Add staff email</button>
      </div>
      <p className="workflow-note">New staff sign in with MIU Google.</p>
      <div data-role-members="">
        {members.map(member => <MemberFields key={member.key} member={member} clubs={data.clubs} scope={scope}
          remove={() => setMembers(list => list.filter(row => row.key !== member.key))} />)}
      </div>
      <div className="workflow-save-row">
        <a className="secondary-btn" href="/admin/workflows">Configure approval stages</a>
        {role.key && <button className="delete-btn" type="button" data-delete-role="" disabled={saving} onClick={remove}>Delete role</button>}
        <button className="primary-btn" type="submit" disabled={saving}>{role.key ? 'Save role' : 'Create role & dashboard'}</button>
      </div>
      <p data-role-feedback="" role="status" className={error ? 'workflow-error' : undefined}>{feedback}</p>
    </form>
  </>;
}

export function CustomRoleAdmin({ initialData }) {
  const [view, setView] = useState(() => ({ data: initialData, role: newRole(), revision: 0, feedback: '' }));
  const { data, role, revision, feedback } = view;
  const show = role => setView(current => ({ ...current, role, revision: current.revision + 1, feedback: '' }));
  const saved = (data, key, message = savedMessage) => setView(current => ({
    data, role: data.roles.find(item => item.key === key) || newRole(), revision: current.revision + 1, feedback: message
  }));

  return <>
    <section className="workflow-panel">
      <div className="workflow-section-heading">
        <div><h2>Roles &amp; dashboards</h2></div>
        <button className="secondary-btn" type="button" data-new-role="" onClick={() => show(newRole())}>New role</button>
      </div>
      <div className="custom-role-list">
        {data.roles.length ? data.roles.map(item => (
          <button key={item.key} className="secondary-btn custom-role-choice" type="button" data-edit-role={item.key} onClick={() => show(item)}>
            <strong>{item.name}</strong><span>{item.members.length}{' staff \u00b7 '}{item.enabled ? 'Active' : 'Disabled'}</span>
          </button>
        )) : <p className="workflow-note">No custom roles yet. Create the first one below.</p>}
      </div>
    </section>
    <section className="workflow-panel">
      <RoleForm key={revision} data={data} role={role} feedback={feedback} onSaved={saved} />
    </section>
  </>;
}
