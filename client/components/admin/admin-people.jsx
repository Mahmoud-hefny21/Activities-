// People of the admin dashboard: staff accounts, committee heads, Faculty Advisors and club members.
import { useMemo, useRef, useState } from 'react';
import {
  confirmAction,
  count,
  isClubRole,
  isLeader,
  isLeaderRole,
  isStaff,
  mailName,
  number,
  openDashboard,
  peopleNames,
  roleLabel,
  runAll,
  send,
  shortDate,
  toast,
  toastError,
  valueText
} from '../../lib/admin-api.mjs';
import { committeesUrl } from './admin-committees.jsx';
import {
  Button,
  DataList,
  Details,
  Dialog,
  Empty,
  Field,
  Loaded,
  Menu,
  MiuEmail,
  Notice,
  PageActions,
  Panel,
  RowTitle,
  Segmented,
  useAddress,
  useData,
  useSave
} from './admin-ui.jsx';

const CLUBS = '/api/clubs?media=links',
  byName = (a, b) => String(a.name).localeCompare(String(b.name));
const clubOptions = clubs => [...clubs].sort(byName).map(club => ({ value: String(club.id), label: club.name }));
const ClubSelect = ({ clubs, ...props }) => (
  <select {...props}>
    <option value="">Choose a club</option>
    {clubOptions(clubs).map(({ value, label }) => (
      <option key={value} value={value}>
        {label}
      </option>
    ))}
  </select>
);
// Names load beside the list: a list of emails shows at once, and still works when the rosters do not.
function useNames() {
  const roster = useData('/api/admin/club-members', 'members'),
    names = useMemo(() => peopleNames(roster.data), [roster.data]);
  return {
    roster: roster.data || [],
    name: email => names.get(String(email).toLowerCase()) || mailName(email),
    list: useMemo(() => [...names], [names])
  };
}
const person = (email, names, onClick) => <RowTitle avatar title={names.name(email)} note={email} onClick={onClick} />;
const Problem = ({ error }) =>
  error && (
    <p className="ad-error" role="alert">
      {error}
    </p>
  );
const SIGN_IN = 'MIU Google sign-in.';
// The first few; the rest are in the open row and in the title.
const Tags = ({ items }) => (
  <span className="ad-tags">
    {items.slice(0, 3).map((item, index) => (
      <span key={index} className="ad-tag">
        {item}
      </span>
    ))}
    {items.length > 3 && (
      <span className="ad-tag is-more" title={items.slice(3).join('\n')}>
        +{items.length - 3}
      </span>
    )}
  </span>
);
const dirty = form => {
  if (form) form.dataset.miuDirty = 'true';
};

/* ---------- Committee heads ---------- */
const headUrl = head => `/api/admin/club-heads/${encodeURIComponent(head.email)}`;
const isCoHead = position => /\bco[\s-]*head\b/i.test(String(position || ''));
export function Heads() {
  const heads = useData('/api/admin/club-heads', 'heads'),
    clubs = useData(CLUBS, 'clubs'),
    names = useNames();
  const [address, setAddress] = useAddress({ email: '', person: '', committee: '' });
  const open = head => setAddress({ email: head.id }),
    close = () => setAddress({ email: '', person: '', committee: '' });
  const rows = useMemo(
    () =>
      (heads.data || []).map(head => {
        const member = names.roster
          .find(club => club.id === head.clubId)
          ?.members.find(item => String(item.email).toLowerCase() === head.email.toLowerCase());
        return { ...head, id: `${head.clubId}|${head.email}`, title: isCoHead(member?.position) ? 'co_head' : 'head' };
      }),
    [heads.data, names.roster]
  );
  const remove = async (list, clear) => {
    const one = list.length === 1,
      who = one ? names.name(list[0].email) : `${list.length} committee heads`;
    if (
      !(await confirmAction({
        title: `Remove ${who}?`,
        message: `${one ? 'They stay' : 'They all stay'} in the club, but the committee dashboard closes for ${one ? 'this person' : 'them'}. Other roles stay.`,
        list: one ? undefined : list.map(head => `${names.name(head.email)}, ${head.committee} in ${head.clubName}`),
        confirm: 'Remove',
        danger: true
      }))
    )
      return false;
    await runAll(
      list,
      head => send('DELETE', `${headUrl(head)}?clubId=${encodeURIComponent(head.clubId)}`),
      one ? `${who} no longer heads ${list[0].committee}` : `${who} removed`
    );
    clear?.();
    await heads.reload();
    return true;
  };
  return (
    <>
      <PageActions>
        <Button kind="primary" icon="plus" onClick={() => setAddress({ email: 'new' })}>
          Add head
        </Button>
      </PageActions>
      <Loaded sources={[heads, clubs]}>
        {(_, list) => (
          <>
            <DataList
              rows={rows}
              noun={['committee head']}
              searchLabel="Search heads, committees or clubs"
              search={head => [names.name(head.email), head.email, head.committee, head.clubName]}
              onOpen={open}
              columns={[
                {
                  key: 'name',
                  label: 'Person',
                  sort: head => names.name(head.email),
                  text: head => names.name(head.email),
                  cell: head => person(head.email, names, () => open(head))
                },
                { key: 'committee', label: 'Committee', sort: head => head.committee, cell: head => head.committee },
                {
                  key: 'club',
                  label: 'Club',
                  sort: head => head.clubName,
                  cell: head => (
                    <a className="ad-quiet-link" href={`/admin/clubs?club=${head.clubId}`}>
                      {head.clubName}
                    </a>
                  )
                },
                {
                  key: 'title',
                  label: 'Role',
                  sort: head => head.title,
                  cell: head => <span className="ad-tag">{head.title === 'co_head' ? 'Co-Head' : 'Head'}</span>
                }
              ]}
              filters={[
                {
                  key: 'title',
                  label: 'Role',
                  tabs: true,
                  options: [
                    { value: 'head', label: 'Heads' },
                    { value: 'co_head', label: 'Co-Heads' }
                  ],
                  test: (head, value) => head.title === value
                },
                { key: 'club', label: 'Club', options: clubOptions(list), test: (head, value) => String(head.clubId) === value }
              ]}
              actions={head => (
                <Menu
                  label={`More for ${names.name(head.email)}`}
                  items={[
                    { label: 'Edit head', icon: 'edit', onClick: () => open(head) },
                    {
                      label: `Open the ${head.committee} dashboard`,
                      icon: 'switch',
                      onClick: () => void openDashboard({ role: 'head', clubId: head.clubId, committee: head.committee }).catch(toastError)
                    },
                    {
                      label: 'All roles of this person',
                      icon: 'shield',
                      href: `/admin/club-leaders?email=${encodeURIComponent(head.email)}`
                    },
                    { label: 'Remove', icon: 'trash', danger: true, onClick: () => void remove([head]) }
                  ]}
                />
              )}
              bulk={(chosen, clear) => (
                <Button small icon="trash" onClick={() => void remove(chosen, clear)}>
                  Remove
                </Button>
              )}
              empty={
                <Empty
                  icon="crown"
                  title="No committee heads yet"
                  action={
                    <Button kind="primary" icon="plus" onClick={() => setAddress({ email: 'new' })}>
                      Add head
                    </Button>
                  }
                >
                  Add the first one.
                </Empty>
              }
            />
            {address.email && (
              <HeadEditor
                key={address.email}
                head={rows.find(head => head.id === address.email)}
                adding={address.email === 'new'}
                clubs={list}
                names={names}
                prefill={address}
                onRemove={remove}
                onClose={close}
                onSaved={heads.reload}
              />
            )}
          </>
        )}
      </Loaded>
    </>
  );
}
function HeadEditor({ head, adding, clubs, names, prefill, onRemove, onClose, onSaved }) {
  // The club of the open filter comes along. An unchanged role is not sent: Co-Heads are read from the rosters, which may still load.
  const [clubId, setClubId] = useState(() => String(head?.clubId || new URLSearchParams(location.search).get('club') || '')),
    [picked, setPicked] = useState(''),
    form = useRef(null);
  const title = picked || head?.title || 'head';
  const committees = useData(clubId && committeesUrl(clubId)),
    { busy, error, save } = useSave();
  if (!adding && !head)
    return (
      <Dialog title="Committee head not found" onClose={onClose}>
        <p>This role may have been removed.</p>
      </Dialog>
    );
  const members = names.roster
    .find(club => String(club.id) === clubId)
    ?.members.map(member => [member.email, member.name || member.studentName]);
  const submit = event =>
    save(async element => {
      if (!clubId) throw new Error('Choose a club.');
      const { email, committee } = Object.fromEntries(new FormData(element)),
        body = {
          clubId: Number(clubId),
          email: email.trim().toLowerCase(),
          committee: committee.trim(),
          ...((adding || picked) && { title })
        };
      await send(head ? 'PATCH' : 'POST', head ? headUrl(head) : '/api/admin/club-heads', body);
      onClose();
      void onSaved();
      toast(`${names.name(body.email)} ${title === 'co_head' ? 'co-heads' : 'heads'} ${body.committee}`);
    }, event);
  return (
    <Dialog
      side
      title={head ? names.name(head.email) : 'Add a committee head'}
      note={head ? `${head.committee}, ${head.clubName}` : SIGN_IN}
      onClose={onClose}
      footer={
        <>
          <Problem error={error} />
          {head && (
            <Button kind="danger" icon="trash" className="is-start" onClick={() => void onRemove([head]).then(done => done && onClose())}>
              Remove
            </Button>
          )}
          <Button data-close>Cancel</Button>
          <Button kind="primary" type="submit" form="headForm" busy={busy}>
            {head ? 'Save changes' : 'Add head'}
          </Button>
        </>
      }
    >
      <form id="headForm" ref={form} className="ad-form is-single" autoComplete="off" onSubmit={submit}>
        <Field label="Club" hint={head && 'To change club, add them there.'}>
          <ClubSelect clubs={clubs} value={clubId} disabled={Boolean(head)} onChange={event => setClubId(event.target.value)} />
        </Field>
        <Field label="MIU email" hint={head ? 'A new email moves the role.' : 'Type a name'}>
          <MiuEmail name="email" defaultValue={head?.email || prefill.person} list={members} autoFocus={adding && Boolean(clubId)} />
        </Field>
        <Field label="Committee" hint="Pick one or type a new one">
          <input name="committee" list="headCommittees" defaultValue={head?.committee || prefill.committee} required maxLength="100" />
        </Field>
        <datalist id="headCommittees">
          {(committees.data || []).map(item => (
            <option key={item.committee} value={item.committee} />
          ))}
        </datalist>
        <div className="ad-field">
          <span className="ad-label">Role</span>
          <Segmented
            label="Role"
            value={title}
            options={[
              { value: 'head', label: 'Head' },
              { value: 'co_head', label: 'Co-Head' }
            ]}
            onChange={value => {
              setPicked(value);
              dirty(form.current);
            }}
          />
          <small>One Head per committee. Co-Heads must be members.</small>
        </div>
      </form>
    </Dialog>
  );
}

/* ---------- Members ---------- */
const groupOf = ({ position }) =>
  /\bhead\b/i.test(position) ? 'head' : /president|\bvp\b|secretar|treasur|board/i.test(position) ? 'board' : 'member';
export function Members() {
  const directory = useData('/api/admin/club-members', 'members');
  const [open, setOpen] = useState(null);
  const rows = useMemo(
    () =>
      (directory.data || []).flatMap(club =>
        (club.members || []).map((member, index) => ({
          ...member,
          name: member.name || member.studentName || mailName(member.email) || 'Member',
          club,
          id: `${club.id}|${index}`
        }))
      ),
    [directory.data]
  );
  const empty = (directory.data || []).filter(club => !club.members?.length);
  const headLink = member =>
    `/admin/heads?email=new&club=${member.club.id}&person=${encodeURIComponent(member.email)}&committee=${encodeURIComponent(member.committee || '')}`;
  return (
    <>
      <PageActions>
        <Button
          href="/api/admin/club-members.xlsx"
          icon="download"
          download
          title="One sheet for each club, a summary and one sheet with everyone"
        >
          Download Excel
        </Button>
      </PageActions>
      <Loaded sources={[directory]}>
        {list => (
          <DataList
            rows={rows}
            noun={['member']}
            searchLabel="Search members"
            search={member => [
              member.name,
              member.email,
              member.universityId,
              member.phone,
              member.committee,
              member.position,
              member.club.name
            ]}
            onOpen={setOpen}
            note={
              empty.length > 0 && (
                <a className="ad-link" href="/admin/clubs?needs=members" title={empty.map(club => club.name).join('\n')}>
                  {count(empty.length, 'club')} without members
                </a>
              )
            }
            columns={[
              {
                key: 'name',
                label: 'Member',
                sort: member => member.name,
                text: member => member.name,
                cell: member => <RowTitle avatar title={member.name} note={member.email} onClick={() => setOpen(member)} />
              },
              {
                key: 'club',
                label: 'Club',
                sort: member => member.club.name,
                cell: member => (
                  <a className="ad-quiet-link" href={`/admin/clubs?club=${member.club.id}`}>
                    {member.club.name}
                  </a>
                )
              },
              {
                key: 'committee',
                label: 'Committee',
                sort: member => member.committee,
                cell: member => (
                  <RowTitle title={member.committee || 'No committee'} note={/^member$/i.test(member.position) ? '' : member.position} />
                )
              },
              { key: 'type', label: '', cell: member => member.memberType === 'senior' && <span className="ad-tag">Senior</span> }
            ]}
            filters={[
              {
                key: 'group',
                label: 'Position',
                tabs: true,
                options: [
                  { value: 'board', label: 'Board' },
                  { value: 'head', label: 'Heads' },
                  { value: 'member', label: 'Members' }
                ],
                test: (member, value) => groupOf(member) === value
              },
              { key: 'club', label: 'Club', options: clubOptions(list), test: (member, value) => String(member.club.id) === value },
              {
                key: 'type',
                label: 'New or senior',
                all: 'New and senior',
                options: [
                  { value: 'new', label: 'New members' },
                  { value: 'senior', label: 'Senior members' }
                ],
                test: (member, value) => (member.memberType || 'new') === value
              }
            ]}
            actions={member => (
              <Menu
                label={`More for ${member.name}`}
                items={[
                  { label: 'Show details', icon: 'eye', onClick: () => setOpen(member) },
                  member.email && groupOf(member) === 'member' && { label: 'Make committee head', icon: 'crown', href: headLink(member) },
                  member.email && {
                    label: 'Give dashboard access',
                    icon: 'shield',
                    href: `/admin/club-leaders?email=new&person=${encodeURIComponent(member.email)}&club=${member.club.id}`
                  },
                  member.email && { label: 'Send an email', icon: 'mail', href: `mailto:${member.email}` }
                ]}
              />
            )}
            empty={
              <Empty
                icon="addressBook"
                title="No members yet"
                action={
                  <Button kind="primary" icon="upload" href="/admin/member-import">
                    Import from Excel
                  </Button>
                }
              >
                Upload a members sheet.
              </Empty>
            }
          />
        )}
      </Loaded>
      {open && (
        <Dialog
          side
          title={open.name}
          note={open.club.name}
          onClose={() => setOpen(null)}
          footer={
            open.email && (
              <>
                <Button icon="mail" href={`mailto:${open.email}`}>
                  Send an email
                </Button>
                {groupOf(open) === 'member' && (
                  <Button icon="crown" href={headLink(open)}>
                    Make committee head
                  </Button>
                )}
              </>
            )
          }
        >
          <Details
            items={[
              ['Email', open.email],
              ['MIU ID', window.MiuStudentFields?.displayMiuId(open.universityId, open.email) ?? open.universityId],
              ['Major', open.major],
              ['Phone', open.phone],
              ['Committee', open.committee],
              ['Position', open.position],
              ['New or senior', open.memberType === 'senior' ? 'Senior member' : 'New member'],
              ['Motivation', open.motivation],
              ['Interview rating', open.interviewRating ? `${open.interviewRating} of 5` : ''],
              ['Interview notes', open.interviewNotes],
              ...(Array.isArray(open.interviewAnswers)
                ? open.interviewAnswers.map(answer => [answer.label || 'Interview answer', valueText(answer.value ?? answer.answer)])
                : [])
            ]}
          />
        </Dialog>
      )}
    </>
  );
}

/* ---------- Staff accounts ---------- */
const ONE_CLUB = ['president', 'vice_president', 'head'],
  isCustom = role => String(role).startsWith('custom_');
let lastRow = 0;
const roleRow = ({ role = '', clubId, assignedClubIds = [], committee = '' } = {}) => ({
  id: ++lastRow,
  role,
  committee,
  clubIds: role === 'supervisor' ? assignedClubIds.map(Number) : Number(clubId) ? [Number(clubId)] : []
});
export const ClubLeaders = () => <Staff leaders />;
export function Staff({ leaders = false }) {
  const staff = useData('/api/admin/staff-accounts', 'staff'),
    custom = useData('/api/admin/custom-roles', 'custom-roles'),
    names = useNames();
  const [address, setAddress] = useAddress({ email: '', club: '', role: '', person: '' });
  const open = account => setAddress({ email: account.email }),
    close = () => setAddress({ email: '', club: '', role: '', person: '' });
  const customNames = useMemo(() => Object.fromEntries((custom.data?.roles || []).map(role => [role.key, role.name])), [custom.data]);
  const ofThisPage = role => (leaders ? isLeaderRole(role) : !isClubRole(role));
  // The roles this page is about come first.
  const shown = account => [...account.assignments].sort((a, b) => ofThisPage(b.role) - ofThisPage(a.role)).map(describe);
  const label = role => staff.data?.roles[role] || roleLabel(role, customNames);
  const clubsOf = item =>
    (item.role === 'supervisor' ? item.assignedClubIds || [] : [item.clubId])
      .filter(Number)
      .map(id => staff.data.clubs.find(club => club.id === Number(id))?.name || `Archived club ${id}`);
  const describe = item => {
    const clubs = clubsOf(item),
      role = item.committee ? `${item.committee} head` : label(item.role);
    return clubs.length ? `${role}, ${clubs.length > 2 ? count(clubs.length, 'club') : clubs.join(' and ')}` : role;
  };
  const remove = async (accounts, clear) => {
    const list = accounts.filter(account => !account.isGlobalAdmin),
      one = list.length === 1;
    if (!list.length)
      return void toast('An administrator keeps the account while they have the Software Development role. Remove that role first.', {
        variant: 'error'
      });
    if (
      !(await confirmAction({
        title: one
          ? `Remove the dashboard access of ${names.name(list[0].email)}?`
          : `Remove the dashboard access of ${list.length} people?`,
        message: `${one ? 'They lose every dashboard and role' : 'They lose all their dashboards and roles'}. Student accounts and club memberships stay.`,
        list: one
          ? list[0].assignments.map(describe)
          : list.map(account => `${names.name(account.email)}: ${account.assignments.map(describe).join(', ')}`),
        confirm: 'Remove',
        danger: true
      }))
    )
      return false;
    await runAll(
      list,
      account => send('DELETE', '/api/admin/staff-accounts', { email: account.email }),
      one ? `Dashboard access of ${names.name(list[0].email)} removed` : `Dashboard access of ${list.length} people removed`
    );
    clear?.();
    await staff.reload();
    return true;
  };
  return (
    <>
      <PageActions>
        <Button kind="primary" icon="userPlus" onClick={() => setAddress({ email: 'new' })}>
          {leaders ? 'Add a club leader' : 'Add staff'}
        </Button>
      </PageActions>
      <Loaded sources={[staff]}>
        {({ accounts, clubs, roles }) => (
          <>
            <DataList
              rows={accounts.filter(leaders ? isLeader : isStaff)}
              getKey={account => account.email}
              noun={[leaders ? 'club leader' : 'staff account']}
              searchLabel="Search by name, email, role or club"
              search={account => [
                names.name(account.email),
                account.email,
                account.assignments.map(item => [label(item.role), item.committee, ...clubsOf(item)])
              ]}
              onOpen={open}
              columns={[
                {
                  key: 'name',
                  label: 'Person',
                  sort: account => names.name(account.email),
                  text: account => names.name(account.email),
                  cell: account => person(account.email, names, () => open(account))
                },
                { key: 'roles', label: 'Dashboards', sort: account => shown(account)[0], cell: account => <Tags items={shown(account)} /> }
              ]}
              filters={[
                {
                  key: 'access',
                  label: 'Role',
                  all: 'All roles',
                  options: [...Object.entries(roles), ...Object.entries(customNames)]
                    .filter(([value]) => ofThisPage(value))
                    .map(([value, text]) => ({ value, label: text })),
                  test: (account, value) => account.assignments.some(item => item.role === value)
                },
                {
                  key: 'in',
                  label: 'Club',
                  all: 'All clubs',
                  options: clubOptions(clubs),
                  test: (account, value) =>
                    account.assignments.some(item => [item.clubId, ...(item.assignedClubIds || [])].map(String).includes(value))
                }
              ]}
              actions={account => (
                <Menu
                  label={`More for ${names.name(account.email)}`}
                  items={[
                    { label: 'Edit roles', icon: 'edit', onClick: () => open(account) },
                    ...account.assignments
                      .filter(item => !['software_development', 'supervisor'].includes(item.role))
                      .slice(0, 3)
                      .map(item => ({
                        label: `Open as ${describe(item)}`,
                        icon: 'switch',
                        onClick: () =>
                          void openDashboard({
                            role: item.role,
                            clubId: ONE_CLUB.includes(item.role) ? Number(item.clubId) : 0,
                            committee: item.committee || ''
                          }).catch(toastError)
                      })),
                    !account.isGlobalAdmin && {
                      label: 'Remove account',
                      icon: 'trash',
                      danger: true,
                      onClick: () => void remove([account])
                    }
                  ]}
                />
              )}
              bulk={(chosen, clear) => (
                <Button small icon="trash" onClick={() => void remove(chosen, clear)}>
                  Remove accounts
                </Button>
              )}
            />
            {address.email && (
              <StaffEditor
                key={address.email}
                leaders={leaders}
                account={accounts.find(account => account.email.toLowerCase() === address.email.toLowerCase())}
                adding={address.email === 'new'}
                prefill={address}
                accounts={accounts}
                clubs={clubs}
                roles={roles}
                names={names}
                describe={describe}
                onRemove={remove}
                onClose={close}
                onSaved={saved =>
                  staff.setData(data => ({ ...data, accounts: [saved, ...data.accounts.filter(account => account.email !== saved.email)] }))
                }
              />
            )}
          </>
        )}
      </Loaded>
    </>
  );
}
function StaffEditor({ leaders, account, adding, prefill, accounts, clubs, roles, names, describe, onRemove, onClose, onSaved }) {
  const own = item => (item?.assignments || []).filter(row => !isCustom(row.role)).map(row => ({ ...roleRow(row), saved: true })),
    form = useRef(null);
  const [email, setEmail] = useState(adding ? prefill.person : account?.email || ''),
    { busy, error, save } = useSave();
  const [known, setKnown] = useState(() =>
    adding ? accounts.find(item => item.email.toLowerCase() === prefill.person.toLowerCase()) : account
  );
  const [rows, setRows] = useState(() => {
    const saved = own(known),
      added = adding ? [roleRow({ role: prefill.role, clubId: prefill.club, assignedClubIds: prefill.club ? [prefill.club] : [] })] : [];
    return saved.length + added.length ? [...saved, ...added] : [roleRow()];
  });
  if (!adding && !account)
    return (
      <Dialog
        title="Account not found"
        onClose={onClose}
        footer={
          <Button kind="primary" onClick={onClose}>
            Show all accounts
          </Button>
        }
      >
        <p>{prefill.email} has no dashboard role.</p>
      </Dialog>
    );
  const change = next => {
    dirty(form.current);
    setRows(next);
  };
  const edit = (id, patch) => change(rows.map(row => (row.id === id ? { ...row, ...patch } : row)));
  // The saved roles of an existing account come into the form, so saving never drops one unseen.
  const type = value => {
    const next = accounts.find(item => item.email.toLowerCase() === value.trim().toLowerCase());
    setEmail(value);
    if (next === known) return;
    const added = rows.filter(row => !row.saved);
    setKnown(next);
    setRows([...own(next), ...(added.length || next ? added : [roleRow()])]);
  };
  const submit = event =>
    save(async element => {
      const filled = rows.filter(row => row.role);
      if (!filled.length) throw new Error(known ? 'Choose a role, or remove the account instead.' : 'Choose a role.');
      for (const row of filled)
        if ((ONE_CLUB.includes(row.role) || row.role === 'supervisor') && !row.clubIds.length)
          throw new Error(`Choose a club for ${roles[row.role]}.`);
      const saved = await send('PUT', '/api/admin/staff-accounts', {
        email: email.trim().toLowerCase(),
        assignments: filled.map(row => ({ role: row.role, assignedClubIds: row.clubIds, committee: row.committee.trim() }))
      });
      if (saved.savedToDatabase !== true) throw new Error('The database did not confirm this save. Try again.');
      element.dataset.miuDirty = 'false';
      onSaved(saved);
      onClose();
      toast(`Roles of ${names.name(saved.email)} saved`);
    }, event);
  const customRoles = (known?.assignments || []).filter(item => isCustom(item.role));
  return (
    <Dialog
      side
      wide
      title={adding ? (leaders ? 'Add a club leader' : 'Add staff') : names.name(account.email)}
      note={adding ? SIGN_IN : `${account.email}, last changed ${shortDate(account.updatedAt)}`}
      onClose={onClose}
      footer={
        <>
          <Problem error={error} />
          {!adding && !account.isGlobalAdmin && (
            <Button
              kind="danger"
              icon="trash"
              className="is-start"
              onClick={() => void onRemove([account]).then(done => done && onClose())}
            >
              Remove account
            </Button>
          )}
          <Button data-close>Cancel</Button>
          <Button kind="primary" type="submit" form="staffForm" busy={busy}>
            {adding && !known ? (leaders ? 'Add leader' : 'Add staff') : 'Save roles'}
          </Button>
        </>
      }
    >
      <form id="staffForm" ref={form} className="ad-form" autoComplete="off" onSubmit={submit}>
        {adding && (
          <Field wide label="MIU email" hint="Type a name">
            <MiuEmail value={email} list={names.list} autoFocus={!email} onChange={event => type(event.target.value)} />
          </Field>
        )}
        {adding && known && <Notice>{names.name(known.email)} already has these roles:</Notice>}
        <ol className="ad-questions is-wide">
          {rows.map((row, index) => (
            <RoleRow
              key={row.id}
              row={row}
              index={index}
              rows={rows}
              clubs={clubs}
              roles={roles}
              onChange={patch => edit(row.id, patch)}
              onRemove={rows.length > 1 && (() => change(rows.filter(item => item !== row)))}
            />
          ))}
        </ol>
        <div className="ad-form-actions">
          <Button icon="plus" onClick={() => change([...rows, roleRow()])}>
            Add another role
          </Button>
        </div>
        {customRoles.length > 0 && (
          <Notice
            action={
              <Button small href="/admin/custom-roles">
                Roles
              </Button>
            }
          >
            Also has {customRoles.map(describe).join(', ')}. It stays as it is; change it in Roles.
          </Notice>
        )}
      </form>
    </Dialog>
  );
}
function RoleRow({ row, index, rows, clubs, roles, onChange, onRemove }) {
  // A person has each role once; only the head role repeats, once for each club.
  const taken = new Set(rows.filter(other => other !== row && other.role !== 'head').map(other => other.role)),
    oneClub = ONE_CLUB.includes(row.role);
  const committees = useData(row.role === 'head' && row.clubIds[0] && committeesUrl(row.clubIds[0]));
  return (
    <li>
      <header>
        <strong>Role {index + 1}</strong>
        {onRemove && <Button kind="quiet" small icon="trash" aria-label={`Remove role ${index + 1}`} title="Remove" onClick={onRemove} />}
      </header>
      <Field label="Role">
        <select
          value={row.role}
          onChange={event =>
            onChange({
              role: event.target.value,
              clubIds: ONE_CLUB.includes(event.target.value)
                ? row.clubIds.slice(0, 1)
                : event.target.value === 'supervisor'
                  ? row.clubIds
                  : []
            })
          }
        >
          <option value="">Choose a role</option>
          {Object.entries(roles)
            .filter(([role]) => !taken.has(role))
            .map(([role, label]) => (
              <option key={role} value={role}>
                {label}
              </option>
            ))}
        </select>
      </Field>
      {oneClub && (
        <Field label="Club">
          <ClubSelect
            clubs={clubs}
            value={row.clubIds[0] ? String(row.clubIds[0]) : ''}
            onChange={event => onChange({ clubIds: event.target.value ? [Number(event.target.value)] : [] })}
          />
        </Field>
      )}
      {row.role === 'head' && (
        <Field wide label="Committee" hint="Pick one or type a new one">
          <input
            list={`committees-${row.id}`}
            value={row.committee}
            required
            maxLength="100"
            onChange={event => onChange({ committee: event.target.value })}
          />
          <datalist id={`committees-${row.id}`}>
            {(committees.data || []).map(item => (
              <option key={item.committee} value={item.committee} />
            ))}
          </datalist>
        </Field>
      )}
      {row.role === 'supervisor' && <ClubChecks clubs={clubs} value={row.clubIds} onChange={clubIds => onChange({ clubIds })} />}
      {row.role === 'software_development' && <Notice tone="warn">Full admin access.</Notice>}
    </li>
  );
}
// Any number of clubs. Clubs that are already chosen but archived stay in the list, so saving keeps them.
function ClubChecks({ clubs, value, onChange }) {
  const all = [
    ...clubs,
    ...value.filter(id => !clubs.some(club => Number(club.id) === id)).map(id => ({ id, name: `Archived club ${id}` }))
  ].sort(byName);
  return (
    <fieldset className="ad-checks is-wide">
      <legend className="ad-label">
        Clubs <em>{value.length ? `${number(value.length)} chosen` : 'choose at least one'}</em>
      </legend>
      {all.map(club => {
        const id = Number(club.id);
        return (
          <label key={id}>
            <input
              type="checkbox"
              checked={value.includes(id)}
              onChange={event => onChange(event.target.checked ? [...value, id] : value.filter(item => item !== id))}
            />
            <span>{club.name}</span>
          </label>
        );
      })}
    </fieldset>
  );
}

/* ---------- Faculty Advisors ---------- */
const saveAdvisor = async (email, assignedClubIds) => {
  const saved = await send('PUT', '/api/admin/supervisors', { email, assignedClubIds });
  if (saved.savedToDatabase !== true) throw new Error('The database did not confirm this save. Try again.');
};
export function Advisors() {
  const advisors = useData('/api/admin/supervisors', 'supervisors'),
    clubs = useData(CLUBS, 'clubs'),
    names = useNames();
  const [address, setAddress] = useAddress({ email: '', club: '' });
  const open = account => setAddress({ email: account.email }),
    close = () => setAddress({ email: '', club: '' });
  const clubName = id => advisors.data?.clubs.find(club => Number(club.id) === Number(id))?.name || `Club ${id}`;
  const assign = async (club, account) => {
    try {
      await saveAdvisor(account.email, [...account.assignedClubIds, club.id]);
      await advisors.reload();
      toast({
        title: `${names.name(account.email)} advises ${club.name}`,
        variant: 'success',
        ...(account.assignedClubIds.length && {
          undoLabel: 'Undo',
          undoneTitle: `${club.name} has no Faculty Advisor again`,
          onUndo: async () => {
            await saveAdvisor(account.email, account.assignedClubIds);
            await advisors.reload();
          }
        })
      });
    } catch (error) {
      toastError(error);
    }
  };
  const remove = async account => {
    if (
      !(await confirmAction({
        title: `Remove ${names.name(account.email)} as Faculty Advisor?`,
        message: 'Their advisor dashboard closes and new requests of these clubs wait for another advisor. Earlier reviews stay.',
        list: account.assignedClubIds.map(clubName),
        confirm: 'Remove',
        danger: true
      }))
    )
      return;
    try {
      await send('DELETE', '/api/admin/supervisors', { email: account.email });
      toast(`${names.name(account.email)} is no longer a Faculty Advisor`);
      await advisors.reload();
      close();
    } catch (error) {
      toastError(error);
    }
  };
  return (
    <>
      <PageActions>
        <Button kind="primary" icon="plus" onClick={() => setAddress({ email: 'new' })}>
          Add advisor
        </Button>
      </PageActions>
      <Loaded sources={[advisors, clubs]}>
        {({ accounts }, list) => {
          const covered = new Set(accounts.flatMap(account => account.assignedClubIds.map(Number))),
            without = list.filter(club => !covered.has(Number(club.id))).sort(byName);
          return (
            <>
              {without.length > 0 && (
                <Panel title={`${count(without.length, 'club')} without a Faculty Advisor`} note="Requests wait for a reviewer.">
                  <ul className="ad-lines">
                    {without.map(club => (
                      <li key={club.id}>
                        <div>
                          <strong>{club.name}</strong>
                          <span>{club.category}</span>
                        </div>
                        <span className="ad-inline">
                          <select
                            aria-label={`Faculty Advisor of ${club.name}`}
                            value=""
                            onChange={event => {
                              const account = accounts.find(item => item.email === event.target.value);
                              if (account) void assign(club, account);
                            }}
                          >
                            <option value="">Choose an advisor</option>
                            {[...accounts]
                              .sort((a, b) => names.name(a.email).localeCompare(names.name(b.email)))
                              .map(account => (
                                <option key={account.email} value={account.email}>
                                  {names.name(account.email)}
                                </option>
                              ))}
                          </select>
                          <Button small icon="plus" onClick={() => setAddress({ email: 'new', club: String(club.id) })}>
                            Someone new
                          </Button>
                        </span>
                      </li>
                    ))}
                  </ul>
                </Panel>
              )}
              <DataList
                rows={accounts}
                getKey={account => account.email}
                noun={['Faculty Advisor']}
                searchLabel="Search advisors or clubs"
                search={account => [names.name(account.email), account.email, account.assignedClubIds.map(clubName)]}
                sort="name"
                onOpen={open}
                columns={[
                  {
                    key: 'name',
                    label: 'Faculty Advisor',
                    sort: account => names.name(account.email),
                    text: account => names.name(account.email),
                    cell: account => person(account.email, names, () => open(account))
                  },
                  {
                    key: 'clubs',
                    label: 'Clubs',
                    sort: account => account.assignedClubIds.length,
                    cell: account => <Tags items={account.assignedClubIds.map(clubName)} />
                  }
                ]}
                actions={account => (
                  <Menu
                    label={`More for ${names.name(account.email)}`}
                    items={[
                      { label: 'Change clubs', icon: 'edit', onClick: () => open(account) },
                      {
                        label: 'All roles of this person',
                        icon: 'shield',
                        href: `/admin/staff?email=${encodeURIComponent(account.email)}`
                      },
                      { label: 'Remove', icon: 'trash', danger: true, onClick: () => void remove(account) }
                    ]}
                  />
                )}
                empty={
                  <Empty
                    icon="userCheck"
                    title="No Faculty Advisors yet"
                    action={
                      <Button kind="primary" icon="plus" onClick={() => setAddress({ email: 'new' })}>
                        Add advisor
                      </Button>
                    }
                  >
                    Choose their clubs.
                  </Empty>
                }
              />
              {address.email && (
                <AdvisorEditor
                  key={address.email}
                  account={accounts.find(account => account.email === address.email)}
                  adding={address.email === 'new'}
                  prefill={address.club}
                  accounts={accounts}
                  clubs={list}
                  names={names}
                  onRemove={remove}
                  onClose={close}
                  onSaved={advisors.reload}
                />
              )}
            </>
          );
        }}
      </Loaded>
    </>
  );
}
function AdvisorEditor({ account, adding, prefill, accounts, clubs, names, onRemove, onClose, onSaved }) {
  const [email, setEmail] = useState(account?.email || ''),
    [ids, setIds] = useState(() => (account ? account.assignedClubIds.map(Number) : prefill ? [Number(prefill)] : [])),
    form = useRef(null),
    { busy, error, save } = useSave();
  if (!adding && !account)
    return (
      <Dialog title="Faculty Advisor not found" onClose={onClose}>
        <p>This account no longer has the Faculty Advisor role.</p>
      </Dialog>
    );
  // An advisor who is already in the list keeps their clubs; the new ones join them.
  const type = value => {
    const known = accounts.find(item => item.email.toLowerCase() === value.trim().toLowerCase());
    setEmail(value);
    if (known) setIds(current => [...new Set([...known.assignedClubIds.map(Number), ...current])]);
  };
  const submit = event =>
    save(async element => {
      if (!ids.length) throw new Error('Choose at least one club.');
      await saveAdvisor(email.trim().toLowerCase(), ids);
      element.dataset.miuDirty = 'false';
      onClose();
      void onSaved();
      toast(`${names.name(email.trim().toLowerCase())} advises ${count(ids.length, 'club')}`);
    }, event);
  return (
    <Dialog
      side
      title={adding ? 'Add a Faculty Advisor' : names.name(account.email)}
      note={adding ? SIGN_IN : account.email}
      onClose={onClose}
      footer={
        <>
          <Problem error={error} />
          {!adding && (
            <Button kind="danger" icon="trash" className="is-start" onClick={() => void onRemove(account)}>
              Remove
            </Button>
          )}
          <Button data-close>Cancel</Button>
          <Button kind="primary" type="submit" form="advisorForm" busy={busy}>
            {adding ? 'Add advisor' : 'Save clubs'}
          </Button>
        </>
      }
    >
      <form id="advisorForm" ref={form} className="ad-form is-single" autoComplete="off" onSubmit={submit}>
        {adding && (
          <Field label="MIU email">
            <MiuEmail value={email} autoFocus onChange={event => type(event.target.value)} />
          </Field>
        )}
        <ClubChecks
          clubs={clubs}
          value={ids}
          onChange={next => {
            dirty(form.current);
            setIds(next);
          }}
        />
      </form>
    </Dialog>
  );
}
