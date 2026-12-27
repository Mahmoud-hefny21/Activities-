// Clubs of the admin dashboard: the list, the editor, the archive and the order on the home page.
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CLUB_GAPS,
  clubGaps,
  clubLeaders,
  confirmAction,
  homeOrder,
  isPinned,
  mailName,
  mayOpen,
  number,
  openDashboard,
  orderGroup,
  runAll,
  saveClub,
  send,
  shortDate,
  smallImage,
  toast,
  toastError
} from '../../lib/admin-api.mjs';
import {
  Avatar,
  Button,
  DataList,
  Dialog,
  Empty,
  Field,
  Icon,
  Loaded,
  Menu,
  MiuEmail,
  PageActions,
  Panel,
  RowTitle,
  Segmented,
  STATUS_LABELS,
  useAddress,
  useData,
  useSave
} from './admin-ui.jsx';

const CLUBS = '/api/clubs?media=links',
  STATUSES = ['open', 'opening-soon', 'full', 'closed'];
const statusOptions = STATUSES.map(value => ({ value, label: STATUS_LABELS[value] }));
const clubImage = club => (club.image ? smallImage(club.image, 96) : '');

export async function setClubStatus(clubs, status) {
  const changing = clubs.filter(club => club.status !== status);
  if (!changing.length || (status === 'open' && !(await mayOpen(changing)))) return false;
  // Each club that opens goes first on the home page, so the last one is opened first and they keep their order.
  if (status === 'open') changing.splice(0, changing.length, ...homeOrder(changing).reverse());
  await runAll(
    changing,
    club => saveClub(club.id, { status }),
    changing.length === 1
      ? `${changing[0].name}: ${STATUS_LABELS[status].toLowerCase()}`
      : `${changing.length} clubs set to ${STATUS_LABELS[status].toLowerCase()}`
  );
  return true;
}
const move = (club, to) => send('POST', `/api/admin/clubs/${encodeURIComponent(club.id)}/${to}`, {});
export async function archiveClubs(clubs, reload) {
  const one = clubs.length === 1;
  if (
    !(await confirmAction({
      title: one ? `Archive ${clubs[0].name}?` : `Archive ${clubs.length} clubs?`,
      message: `${one ? 'It leaves' : 'They leave'} the website, and nothing is deleted. You can restore ${one ? 'it' : 'them'} from Archived clubs.`,
      list: one ? undefined : clubs.map(club => club.name),
      confirm: 'Archive',
      danger: true
    }))
  )
    return false;
  await moveClubs(clubs, 'archive', reload);
  return true;
}
async function moveClubs(clubs, to, reload) {
  const words = { archive: ['archived', 'restored'], restore: ['restored', 'archived'] }[to],
    name = clubs.length === 1 ? clubs[0].name : `${clubs.length} clubs`;
  const failed = await runAll(clubs, club => move(club, to), {
    title: `${name} ${words[0]}`,
    undoLabel: 'Undo',
    undoneTitle: `${name} ${words[1]}`,
    onUndo: async () => {
      for (const club of clubs) await move(club, to === 'archive' ? 'restore' : 'archive');
      await reload();
    }
  });
  await reload();
  return failed;
}

export function Clubs() {
  const clubs = useData(CLUBS, 'clubs'),
    staff = useData('/api/admin/staff-accounts', 'staff');
  const [address, setAddress] = useAddress({ club: '' });
  const reload = clubs.reload,
    open = club => setAddress({ club: String(club.id) });
  const change = async work => {
    try {
      if (await work()) await reload();
    } catch (error) {
      toastError(error);
    }
  };
  const leaders = useMemo(() => clubLeaders(staff.data?.accounts), [staff.data]);
  const gaps = useMemo(() => clubGaps(staff.data?.accounts), [staff.data]);
  const person = (club, role, label) => {
    const [email, ...others] = leaders[club.id]?.[role] || [];
    if (email)
      return (
        <a
          className="ad-quiet-link"
          href={`/admin/${role === 'supervisor' ? 'staff' : 'club-leaders'}?email=${encodeURIComponent(email)}`}
          title={[email, ...others].join('\n')}
        >
          {mailName(email)}
          {others.length > 0 && ` +${others.length}`}
        </a>
      );
    return staff.data ? (
      <a
        className="ad-missing"
        href={`/admin/${role === 'supervisor' ? 'supervisors' : 'club-leaders'}?email=new&club=${club.id}${role === 'supervisor' ? '' : '&role=' + role}`}
      >
        Add {label}
      </a>
    ) : (
      ''
    );
  };
  const columns = [
    {
      key: 'name',
      label: 'Club',
      sort: club => club.name,
      text: club => club.name,
      cell: club => (
        <RowTitle
          avatar
          title={club.name}
          image={clubImage(club)}
          note={isPinned(club) ? `${club.category}, pinned on the home page` : club.category}
          onClick={() => open(club)}
        />
      )
    },
    {
      key: 'status',
      label: 'Registration',
      sort: club => STATUSES.indexOf(club.status),
      cell: club => <StatusSelect club={club} onChange={status => change(() => setClubStatus([club], status))} />
    },
    {
      key: 'president',
      label: 'President',
      sort: club => leaders[club.id]?.president?.[0],
      cell: club => person(club, 'president', 'a President')
    },
    {
      key: 'advisor',
      label: 'Faculty Advisor',
      sort: club => leaders[club.id]?.supervisor?.[0],
      cell: club => person(club, 'supervisor', 'an advisor')
    },
    {
      key: 'members',
      label: 'Members',
      align: 'right',
      sort: club => Number(club.members || 0),
      cell: club => (
        <a className="ad-quiet-link" href={`/admin/members?club=${club.id}`}>
          {number(club.members)}
        </a>
      )
    },
    {
      key: 'applications',
      label: 'Applications',
      align: 'right',
      sort: club => Number(club.applicants || 0),
      cell: club => (
        <a className="ad-quiet-link" href={`/admin/applications?club=${club.id}`}>
          {number(club.applicants)}
        </a>
      )
    }
  ];
  const actions = club => (
    <Menu
      label={`More for ${club.name}`}
      items={[
        { label: 'Edit club', icon: 'edit', onClick: () => open(club) },
        { label: 'Committee registration', icon: 'door', href: `/admin/committees?club=${club.id}` },
        { label: 'Application questions', icon: 'form', href: `/admin/application-forms?club=${club.id}` },
        {
          label: 'Open as President',
          icon: 'switch',
          onClick: () => void openDashboard({ role: 'president', clubId: club.id }).catch(toastError)
        },
        { label: 'View on the website', icon: 'external', href: `/?club=${club.id}` },
        club.status === 'open' && {
          label: isPinned(club) ? 'Unpin from the home page' : 'Pin on the home page',
          icon: 'pin',
          onClick: () =>
            change(async () => {
              await saveClub(club.id, { pinned: !isPinned(club) });
              toast(isPinned(club) ? `${club.name} unpinned` : `${club.name} pinned on the home page`);
              return true;
            })
        },
        { label: 'Archive', icon: 'archive', danger: true, onClick: () => void archiveClubs([club], reload) }
      ]}
    />
  );
  return (
    <>
      <PageActions>
        <Button kind="primary" icon="plus" onClick={() => setAddress({ club: 'new' })}>
          Add club
        </Button>
      </PageActions>
      <Loaded sources={staff.error ? [clubs] : [clubs, staff]}>
        {list => (
          <>
            <DataList
              rows={homeOrder(list)}
              columns={columns}
              noun={['club']}
              searchLabel="Search clubs"
              search={club => [club.name, club.category, club.tagline, ...Object.values(leaders[club.id] || {}).flat()]}
              filters={[
                { key: 'status', label: 'Registration', tabs: true, options: statusOptions, test: (club, value) => club.status === value },
                {
                  key: 'needs',
                  label: 'Missing',
                  all: 'What is missing?',
                  options: Object.entries(CLUB_GAPS).map(([value, label]) => ({ value, label })),
                  test: (club, value) => gaps[value]?.(club)
                }
              ]}
              actions={actions}
              onOpen={open}
              bulk={(chosen, clear) => (
                <>
                  <Menu
                    kind=""
                    icon="door"
                    label="Set registration"
                    items={statusOptions.map(({ value, label }) => ({
                      label,
                      onClick: () =>
                        change(async () => {
                          const done = await setClubStatus(chosen, value);
                          if (done) clear();
                          return done;
                        })
                    }))}
                  >
                    Set registration
                  </Menu>
                  <Button small icon="archive" onClick={() => void archiveClubs(chosen, reload).then(done => done && clear())}>
                    Archive
                  </Button>
                </>
              )}
            />
            {address.club && (
              <ClubEditor
                key={address.club}
                id={address.club}
                clubs={list}
                leaders={leaders}
                onClose={() => setAddress({ club: '' })}
                onSaved={reload}
              />
            )}
          </>
        )}
      </Loaded>
    </>
  );
}
const StatusSelect = ({ club, onChange }) => (
  <select
    className="ad-state"
    data-native-select="true"
    data-status={club.status}
    aria-label={`Registration of ${club.name}`}
    value={club.status}
    onChange={event => onChange(event.target.value)}
  >
    {statusOptions.map(({ value, label }) => (
      <option key={value} value={value}>
        {label}
      </option>
    ))}
  </select>
);

const sameName = value =>
  String(value || '')
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('en-US');
function ClubEditor({ id, clubs, leaders, onClose, onSaved }) {
  const adding = id === 'new',
    row = clubs.find(club => String(club.id) === id);
  const details = useData(row && `/api/admin/dashboard-clubs/${row.id}`),
    archived = useData(adding && '/api/admin/clubs/archived');
  const { busy, error, save } = useSave();
  const [picture, setPicture] = useState('');
  useEffect(
    () => () => {
      if (picture) URL.revokeObjectURL(picture);
    },
    [picture]
  );
  if (!adding && !row)
    return (
      <Dialog title="Club not found" onClose={onClose} footer={<Button href="/admin/archives">Open archived clubs</Button>}>
        <p>This club may have been archived or removed.</p>
      </Dialog>
    );
  const club = adding ? { status: 'open' } : { ...row, ...details.data },
    people = leaders[id] || {};
  const submit = event =>
    save(async form => {
      const { photo, ...values } = Object.fromEntries(new FormData(form));
      const change = {
        ...values,
        imageFit: 'contain',
        pinned: form.elements.pinned.checked,
        socialLinks: values.socialLinks
          .split(/\r?\n/)
          .map(link => link.trim())
          .filter(Boolean)
      };
      const wrong = change.socialLinks.find(link => !/^https:\/\/\S+$/i.test(link));
      if (wrong) throw new Error(`“${wrong}” is not a full link. Start each link with https://`);
      if (change.socialLinks.length > 8) throw new Error('Keep up to 8 social media links.');
      if (adding) {
        const twin = [...clubs, ...(archived.data || [])].find(other => sameName(other.name) === sameName(change.name));
        if (twin)
          throw new Error(
            twin.archivedAt
              ? `“${twin.name}” is in Archived clubs. Restore it there instead of adding it again.`
              : `“${twin.name}” already exists. Open it from the club list to edit it.`
          );
      }
      if (change.status === 'open' && !adding && row.status !== 'open' && !(await mayOpen([row]))) return false;
      if (photo?.size) {
        const uploaded = await window.uploadImageToCloudinary(photo, 'club');
        change.imageUrl = uploaded.url;
        change.imagePublicId = uploaded.publicId;
      }
      const saved = adding ? await send('POST', '/api/admin/clubs', change) : await saveClub(id, change),
        named = saved.club || saved;
      form.dataset.miuDirty = 'false';
      onClose();
      void onSaved();
      toast(
        adding ? `${named.name || change.name} added` : `${change.name} saved`,
        adding && named.id ? { actionLabel: 'Add committee heads', href: `/admin/heads?email=new&club=${named.id}` } : {}
      );
      return true;
    }, event);
  const categories = [...new Set(clubs.map(item => String(item.category || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  return (
    <Dialog
      side
      wide
      title={adding ? 'Add a club' : row.name}
      note={adding ? 'Goes live right away.' : row.category}
      onClose={onClose}
      footer={
        <>
          {error && (
            <p className="ad-error" role="alert">
              {error}
            </p>
          )}
          <Button data-close>Cancel</Button>
          <Button kind="primary" type="submit" form="clubEditorForm" busy={busy} disabled={!adding && !details.data}>
            {adding ? 'Add club' : 'Save changes'}
          </Button>
        </>
      }
    >
      {!adding && (
        <nav className="ad-jump" aria-label={`More about ${row.name}`}>
          <Button small icon="door" href={`/admin/committees?club=${id}`}>
            Committees
          </Button>
          <Button small icon="form" href={`/admin/application-forms?club=${id}`}>
            Questions
          </Button>
          <Button small icon="addressBook" href={`/admin/members?club=${id}`}>
            Members
          </Button>
          <Button small icon="clipboard" href={`/admin/applications?club=${id}`}>
            Applications
          </Button>
          <Button small icon="switch" onClick={() => void openDashboard({ role: 'president', clubId: row.id }).catch(toastError)}>
            Open as President
          </Button>
          <Button small icon="external" href={`/?club=${id}`}>
            View page
          </Button>
        </nav>
      )}
      <Loaded sources={adding ? [] : [details]}>
        {() => (
          <form id="clubEditorForm" className="ad-form" autoComplete="off" onSubmit={submit}>
            <h3>Club profile</h3>
            <Field label="Club name">
              <input name="name" defaultValue={club.name} required maxLength="80" autoFocus={adding} />
            </Field>
            <Field label="Category">
              <input
                name="category"
                defaultValue={club.category}
                required
                maxLength="80"
                list="clubCategories"
                placeholder="Technology, Cultural, Media…"
              />
            </Field>
            <datalist id="clubCategories">
              {categories.map(category => (
                <option key={category} value={category} />
              ))}
            </datalist>
            <Field wide label="Tagline" hint="What the club does, in a few words. Students see it under the club’s name.">
              <input name="tagline" placeholder="Art workshops and activities" defaultValue={club.tagline} required maxLength="140" />
            </Field>
            <Field wide label="About the club">
              <textarea
                name="description"
                defaultValue={club.description}
                required
                maxLength="1200"
                rows="5"
                placeholder="What the club does, its activities and its mission"
              />
            </Field>
            <div className="ad-picture is-wide">
              <Avatar key={picture || club.image} name={club.name || 'Club'} src={picture || clubImage(club)} />
              <Field label="Logo" optional={!adding} hint={adding ? 'Square PNG, JPG or WebP' : 'Empty keeps the current logo'}>
                <input
                  name="photo"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  required={adding}
                  onChange={event => setPicture(event.target.files[0] ? URL.createObjectURL(event.target.files[0]) : '')}
                />
              </Field>
            </div>
            <h3>Registration and links</h3>
            <Field label="Registration" hint="Opening notifies everyone">
              <select name="status" defaultValue={club.status}>
                {statusOptions.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Main committee" optional hint="Empty uses the category">
              <input name="committee" defaultValue={club.committee !== club.category ? club.committee : ''} maxLength="100" />
            </Field>
            <label className="ad-switch">
              <input type="checkbox" name="pinned" defaultChecked={club.pinned} />
              <span>
                <strong>Pin on the home page</strong>
                <small>On top while registration is open.</small>
              </span>
            </label>
            <Field wide optional label="Introduction to the application" hint="Shown before the questions">
              <textarea name="applicationIntro" defaultValue={club.applicationIntro} maxLength="240" rows="2" />
            </Field>
            <Field wide optional label="Social media links" hint="One https:// link per line, up to 8">
              <textarea
                name="socialLinks"
                defaultValue={(club.socialLinks || []).join('\n')}
                rows="3"
                placeholder="https://www.instagram.com/…"
              />
            </Field>
            {adding ? (
              <>
                <h3>Who runs it</h3>
                <p>Can be added later.</p>
                <Field optional label="President’s MIU email">
                  <MiuEmail name="clubLoginEmail" required={false} />
                </Field>
                <Field optional label="Faculty Advisor’s MIU email">
                  <MiuEmail name="supervisorEmail" required={false} />
                </Field>
              </>
            ) : (
              <>
                <h3>Who runs it</h3>
                <ul className="ad-lines is-wide">
                  {[
                    ['president', 'President'],
                    ['vice_president', 'Vice President'],
                    ['supervisor', 'Faculty Advisor']
                  ].map(([role, label]) => (
                    <li key={role}>
                      <div>
                        <strong>{(people[role] || []).join(', ') || 'Nobody yet'}</strong>
                        <span>{label}</span>
                      </div>
                      <Button
                        small
                        href={`/admin/${role === 'supervisor' ? 'staff' : 'club-leaders'}?email=${people[role] ? encodeURIComponent(people[role][0]) : `new&club=${id}&role=${role}`}`}
                      >
                        {people[role] ? 'Change' : 'Add'}
                      </Button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </form>
        )}
      </Loaded>
    </Dialog>
  );
}

export function ArchivedClubs() {
  const clubs = useData('/api/admin/clubs/archived', 'archives');
  const restore = list => moveClubs(list, 'restore', clubs.reload);
  return (
    <Loaded sources={[clubs]}>
      {list => (
        <DataList
          rows={list}
          noun={['archived club']}
          searchLabel="Search archived clubs"
          search={club => [club.name, club.category]}
          columns={[
            {
              key: 'name',
              label: 'Club',
              sort: club => club.name,
              text: club => club.name,
              cell: club => <RowTitle avatar title={club.name} image={clubImage(club)} note={club.category} />
            },
            { key: 'date', label: 'Archived', sort: club => Date.parse(club.archivedAt) || 0, cell: club => shortDate(club.archivedAt) },
            {
              key: 'members',
              label: 'Members',
              align: 'right',
              sort: club => Number(club.members || 0),
              cell: club => number(club.members)
            }
          ]}
          actions={club => (
            <Button small icon="refresh" onClick={() => void restore([club])}>
              Restore
            </Button>
          )}
          bulk={(chosen, clear) => (
            <Button small icon="refresh" onClick={() => void restore(chosen).then(clear)}>
              Restore
            </Button>
          )}
          empty={
            <Empty icon="archive" title="No archived clubs" action={<Button href="/admin/clubs">Open the club list</Button>}>
              Archived clubs wait here.
            </Empty>
          }
        />
      )}
    </Loaded>
  );
}

const GROUPS = ['Open, pinned on top', 'Open', 'Opening soon', '', 'Full', '', 'Closed', ''],
  groupName = group => GROUPS[group] || GROUPS[group - 1];
export function ClubOrder() {
  const clubs = useData(CLUBS, 'clubs');
  return <Loaded sources={[clubs]}>{list => <OrderList list={homeOrder(list)} setData={clubs.setData} reload={clubs.reload} />}</Loaded>;
}
function OrderList({ list, setData, reload }) {
  const [view, setView] = useAddress({ status: '' });
  const [state, setState] = useState(''),
    [dragged, setDragged] = useState(null),
    [over, setOver] = useState(null);
  const saving = useRef(Promise.resolve()),
    latest = useRef(0);
  // Every move is saved at once, in order; the last answer decides what the line below the title says.
  const save = ordered => {
    const turn = ++latest.current;
    setData(ordered.map((club, index) => ({ ...club, sortOrder: index + 1 })));
    setState('Saving…');
    saving.current = saving.current
      .then(() => (turn === latest.current ? send('PUT', '/api/admin/clubs/order', { ids: ordered.map(club => club.id) }) : null))
      .then(() => {
        if (turn === latest.current) setState('Order saved.');
      })
      .catch(error => {
        setState('');
        toastError(error);
        void reload();
      });
  };
  const shift = (club, target) => {
    const from = list.indexOf(club),
      to = list.indexOf(target);
    if (from < 0 || to < 0 || from === to || orderGroup(club) !== orderGroup(target)) return;
    const next = [...list];
    next.splice(from, 1);
    next.splice(to, 0, club);
    save(next);
  };
  const change = async (club, status) => {
    try {
      await saving.current;
      if (await setClubStatus([club], status)) await reload();
    } catch (error) {
      toastError(error);
    }
  };
  const groups = [...new Set(list.filter(club => !view.status || club.status === view.status).map(orderGroup))],
    stop = () => {
      setDragged(null);
      setOver(null);
    };
  return (
    <div className="ad-order-page">
      <PageActions>
        <Button icon="external" href="/">
          View home page
        </Button>
      </PageActions>
      <div className="ad-section-head">
        <div>
          <h2>Club cards</h2>
          <p role="status">{state || 'Drag a club, or choose its number. A club that opens goes first.'}</p>
        </div>
      </div>
      <div className="ad-toolbar">
        <Segmented
          label="Registration"
          value={view.status}
          onChange={status => setView({ status })}
          options={[{ value: '', label: 'All' }, ...statusOptions].map(option => ({
            ...option,
            count: list.filter(club => !option.value || club.status === option.value).length
          }))}
        />
      </div>
      {!groups.length && <Empty title="No clubs here" />}
      {groups.map(group => {
        const members = list.filter(club => orderGroup(club) === group);
        return (
          <Panel key={group} title={groupName(group)} note={`${members.length} ${members.length === 1 ? 'club' : 'clubs'}`}>
            <ol className="ad-order">
              {members.map((club, index) => (
                <li
                  key={club.id}
                  draggable={members.length > 1}
                  data-dragged={dragged === club || undefined}
                  data-over={
                    over === club && dragged && dragged !== club ? (members.indexOf(dragged) < index ? 'after' : 'before') : undefined
                  }
                  onDragStart={event => {
                    event.dataTransfer.effectAllowed = 'move';
                    setDragged(club);
                  }}
                  onDragEnd={stop}
                  onDragOver={event => {
                    if (dragged && orderGroup(dragged) === group) {
                      event.preventDefault();
                      setOver(club);
                    }
                  }}
                  onDrop={event => {
                    event.preventDefault();
                    if (dragged) shift(dragged, club);
                    stop();
                  }}
                >
                  <Icon name="grip" />
                  <select
                    data-native-select="true"
                    aria-label={`Place of ${club.name}`}
                    value={index}
                    disabled={members.length < 2}
                    onChange={event => shift(club, members[event.target.value])}
                  >
                    {members.map((_, place) => (
                      <option key={place} value={place}>
                        {place + 1}
                      </option>
                    ))}
                  </select>
                  <RowTitle
                    avatar
                    title={club.name}
                    image={clubImage(club)}
                    note={`${club.category} · ${number(club.members)} ${Number(club.members) === 1 ? 'member' : 'members'}`}
                  />
                  <StatusSelect club={club} onChange={status => void change(club, status)} />
                  <span>
                    <Button
                      kind="quiet"
                      small
                      icon="up"
                      aria-label={`Move ${club.name} up`}
                      title="Move up"
                      disabled={index === 0}
                      onClick={() => shift(club, members[index - 1])}
                    />
                    <Button
                      kind="quiet"
                      small
                      icon="down"
                      aria-label={`Move ${club.name} down`}
                      title="Move down"
                      disabled={index === members.length - 1}
                      onClick={() => shift(club, members[index + 1])}
                    />
                  </span>
                </li>
              ))}
            </ol>
          </Panel>
        );
      })}
    </div>
  );
}
