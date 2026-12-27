// Dashboard roles made by the administrator: what each one opens, may do, and who has it.
import { useRef, useState } from 'react';
import { confirmAction, count, peopleNames, send, toast } from '../../lib/admin-api.mjs';
import {
  Button,
  DataList,
  Dialog,
  Empty,
  Field,
  Loaded,
  MiuEmail,
  Notice,
  PageActions,
  RowTitle,
  Status,
  useAddress,
  useData,
  useSave
} from './admin-ui.jsx';

const ROLES = '/api/admin/custom-roles';
const NAMES = {
  requests: 'Requests',
  notifications: 'Notifications',
  event: 'Events',
  feed: 'Feed posts',
  sponsor: 'Sponsors',
  booth: 'Booths',
  entry_permit: 'Entry permits',
  year_plan: 'Year plans',
  speaker: 'Club speakers',
  speaker_miu: 'MIU speakers',
  speaker_public: 'External speakers',
  approve: 'Approve',
  reject: 'Reject',
  request_changes: 'Request corrections',
  comment: 'Comment',
  assign: 'Assign reviewers',
  forward: 'Escalate',
  history: 'See the history',
  view_all: 'See every request'
};
const words = list => list.map(id => NAMES[id] || id).join(', ');
const NEW = {
  name: '',
  description: '',
  enabled: true,
  scope: 'clubs',
  modules: ['requests', 'notifications'],
  requestTypes: ['event'],
  permissions: ['approve', 'reject', 'request_changes', 'comment', 'history', 'view_all'],
  members: []
};

export function Roles() {
  const source = useData(ROLES, 'custom-roles'),
    roster = useData('/api/admin/club-members', 'members');
  const [address, setAddress] = useAddress({ role: '' });
  const open = key => setAddress({ role: key }),
    people = [...peopleNames(roster.data)];
  const add = (
    <Button kind="primary" icon="plus" onClick={() => open('new')}>
      Add role
    </Button>
  );
  return (
    <>
      <PageActions>{add}</PageActions>
      <Loaded sources={[source]}>
        {data => {
          const role = data.roles.find(item => item.key === address.role);
          return (
            <>
              <DataList
                rows={data.roles}
                getKey={role => role.key}
                noun={['role']}
                searchLabel="Search roles or staff"
                search={role => [role.name, role.description, ...role.members.map(member => member.email)]}
                onOpen={role => open(role.key)}
                columns={[
                  {
                    key: 'name',
                    label: 'Role',
                    sort: role => role.name,
                    cell: role => <RowTitle title={role.name} note={role.description} onClick={() => open(role.key)} />
                  },
                  {
                    key: 'reviews',
                    label: 'Reviews',
                    cell: role => (role.modules.includes('requests') ? words(role.requestTypes) : 'Nothing')
                  },
                  { key: 'staff', label: 'Staff', align: 'right', sort: role => role.members.length, cell: role => role.members.length },
                  {
                    key: 'state',
                    label: 'Status',
                    sort: role => String(role.enabled),
                    cell: role => <Status tone={role.enabled ? 'good' : 'off'}>{role.enabled ? 'Active' : 'Off'}</Status>
                  }
                ]}
                empty={
                  <Empty icon="sliders" title="No custom roles yet" action={add}>
                    Each role has its own dashboard.
                  </Empty>
                }
              />
              {address.role &&
                (role || address.role === 'new' ? (
                  <RoleEditor
                    key={address.role}
                    role={role || NEW}
                    data={data}
                    people={people}
                    onClose={() => open('')}
                    onSaved={source.reload}
                  />
                ) : (
                  <Dialog title="Role not found" onClose={() => open('')}>
                    <p>It may have been deleted.</p>
                  </Dialog>
                ))}
            </>
          );
        }}
      </Loaded>
    </>
  );
}

const Checks = ({ label, name, items, value, onChange }) => (
  <fieldset className="ad-checks is-fit is-wide">
    <legend className="ad-label">{label}</legend>
    {items.map(({ id, name: text }) => (
      <label key={id}>
        <input
          type="checkbox"
          name={name}
          value={id}
          checked={value.includes(id)}
          onChange={event => onChange(event.target.checked ? [...value, id] : value.filter(item => item !== id))}
        />
        <span>{text}</span>
      </label>
    ))}
  </fieldset>
);
const named = ids => ids.map(id => ({ id, name: NAMES[id] || id }));

let lastMember = 0;
const memberRow = ({ email = '', clubIds = [] } = {}) => ({
  id: ++lastMember,
  email,
  clubIds: clubIds.map(Number),
  fresh: !clubIds.length
});
function RoleEditor({ role, data, people, onClose, onSaved }) {
  const [values, setValues] = useState(role),
    [members, setMembers] = useState(() => (role.members.length ? role.members : role.key ? [] : [{}]).map(memberRow));
  const form = useRef(null),
    { busy, error, save } = useSave(),
    review = values.modules.includes('requests'),
    scoped = values.scope === 'clubs';
  const touch = () => {
    form.current.dataset.miuDirty = 'true';
  };
  const change = patch => {
    touch();
    setValues(current => ({ ...current, ...patch }));
  };
  const edit = (id, patch) => {
    touch();
    setMembers(list => list.map(member => (member.id === id ? { ...member, ...patch } : member)));
  };
  const stagesText = role.usedBy?.map(use => `“${use.stage}” (${NAMES[use.type] || use.workflow})`).join(', ');
  const clubs = data.clubs.map(club => ({ id: Number(club.id), name: club.name }));
  const submit = event =>
    save(async element => {
      const { name, description, scope, enabled, modules } = values;
      await send(role.key ? 'PUT' : 'POST', role.key ? `${ROLES}/${role.key}` : ROLES, {
        version: role.version,
        name,
        description,
        scope,
        enabled,
        modules,
        requestTypes: review ? values.requestTypes : [],
        permissions: review ? values.permissions : [],
        members: members.map(member => ({ email: member.email.trim(), clubIds: scoped ? member.clubIds : [] }))
      });
      element.dataset.miuDirty = 'false';
      onClose();
      void onSaved();
      toast(`${name} saved`, role.key || !review ? {} : { actionLabel: 'Add it to an approval stage', href: '/admin/workflows' });
    }, event);
  // A role that an approval stage uses cannot go; its staff lose it first, in a save of its own.
  const remove = async () => {
    if (role.usedBy?.length) {
      await save(async () => {
        throw new Error(`Take it out of ${stagesText} first.`);
      });
      return;
    }
    if (
      !(await confirmAction({
        title: `Delete the role “${role.name}”?`,
        message: `Its dashboard is deleted too${role.members.length ? `, and ${count(role.members.length, 'person', 'people')} will lose it` : ''}. This cannot be undone.`,
        confirm: 'Delete',
        danger: true
      }))
    )
      return;
    await save(async () => {
      let { version } = role;
      if (role.members.length) {
        const { name, description, scope, enabled, modules, requestTypes, permissions } = role;
        version = (
          await send('PUT', `${ROLES}/${role.key}`, {
            version,
            name,
            description,
            scope,
            enabled,
            modules,
            requestTypes,
            permissions,
            members: []
          })
        ).version;
      }
      await send('DELETE', `${ROLES}/${role.key}`, { version });
      form.current.dataset.miuDirty = 'false';
      onClose();
      void onSaved();
      toast(`${role.name} deleted`);
    });
  };
  return (
    <Dialog
      side
      wide
      title={role.key ? role.name : 'Add a role'}
      onClose={onClose}
      footer={
        <>
          {error && (
            <p className="ad-error" role="alert">
              {error}
            </p>
          )}
          {role.key && (
            <Button kind="danger" icon="trash" className="is-start" disabled={busy} onClick={remove}>
              Delete
            </Button>
          )}
          <Button data-close>Cancel</Button>
          <Button kind="primary" type="submit" form="roleForm" busy={busy}>
            {role.key ? 'Save role' : 'Add role'}
          </Button>
        </>
      }
    >
      <form id="roleForm" ref={form} className="ad-form" autoComplete="off" onSubmit={submit}>
        {role.usedBy?.length > 0 && (
          <Notice>
            Used in {stagesText}. <a href="/admin/workflows">Take it out of there</a> before you turn it off or remove what they need.
          </Notice>
        )}
        {role.key && role.modules.includes('requests') && !role.usedBy?.length && (
          <Notice>
            Not in any approval stage yet, so no request reaches it. <a href="/admin/workflows">Add it to a stage</a>
          </Notice>
        )}
        <Field label="Name">
          <input
            name="name"
            maxLength="80"
            required
            value={values.name}
            autoFocus={!role.key}
            placeholder="Activities Review Team"
            onChange={event => change({ name: event.target.value })}
          />
        </Field>
        <Field label="Clubs">
          <select name="scope" value={values.scope} onChange={event => change({ scope: event.target.value })}>
            <option value="clubs">Chosen for each person</option>
            <option value="global">All clubs</option>
          </select>
        </Field>
        <Field optional label="Description">
          <input
            name="description"
            maxLength="300"
            value={values.description}
            onChange={event => change({ description: event.target.value })}
          />
        </Field>
        <label className="ad-toggle">
          <input name="enabled" type="checkbox" checked={values.enabled} onChange={event => change({ enabled: event.target.checked })} />
          <span>Active</span>
        </label>
        <Checks
          label="The dashboard shows"
          name="modules"
          items={named(data.modules)}
          value={values.modules}
          onChange={modules => change({ modules })}
        />
        {review && (
          <>
            <Checks
              label="Request types"
              name="requestTypes"
              items={named(data.types)}
              value={values.requestTypes}
              onChange={requestTypes => change({ requestTypes })}
            />
            <Checks
              label="They can"
              name="permissions"
              items={named(data.permissions)}
              value={values.permissions}
              onChange={permissions => change({ permissions })}
            />
          </>
        )}
        <h3>Staff</h3>
        <ol className="ad-questions is-wide">
          {members.map((member, index) => (
            <li key={member.id}>
              <header>
                <strong>{member.email || `Person ${index + 1}`}</strong>
                <Button
                  kind="quiet"
                  small
                  icon="trash"
                  aria-label={`Remove person ${index + 1}`}
                  title="Remove"
                  onClick={() => {
                    touch();
                    setMembers(list => list.filter(item => item !== member));
                  }}
                />
              </header>
              <Field wide label="MIU email">
                <MiuEmail
                  name="email"
                  pattern={undefined}
                  title={undefined}
                  list={people}
                  value={member.email}
                  onChange={event => edit(member.id, { email: event.target.value })}
                />
              </Field>
              {scoped && (
                <details className="ad-more is-wide" open={member.fresh}>
                  <summary>{member.clubIds.length ? count(member.clubIds.length, 'club') : 'Choose clubs'}</summary>
                  <Checks
                    label="Clubs"
                    name="clubIds"
                    items={clubs}
                    value={member.clubIds}
                    onChange={clubIds => edit(member.id, { clubIds })}
                  />
                </details>
              )}
            </li>
          ))}
        </ol>
        <div className="ad-form-actions">
          <Button
            icon="plus"
            onClick={() => {
              touch();
              setMembers(list => [...list, memberRow()]);
            }}
          >
            Add person
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
