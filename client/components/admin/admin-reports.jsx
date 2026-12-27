// Numbers and records of the admin dashboard: feedback, club and event performance, quiz points, visitors, data and activity.
import { useMemo, useState } from 'react';
import {
  confirmAction,
  count,
  dateTime,
  eventDay,
  isSign,
  number,
  plain,
  readChanges,
  request,
  roleLabel,
  safeUrl,
  send,
  shortDate,
  smallImage,
  timeAgo,
  toast,
  toastError,
  valueText
} from '../../lib/admin-api.mjs';
import {
  Button,
  DataList,
  Details,
  Dialog,
  Empty,
  Loaded,
  Meter,
  Notice,
  PageActions,
  RowTitle,
  Segmented,
  Stats,
  Status,
  STATUS_LABELS,
  useAddress,
  useData
} from './admin-ui.jsx';

const CLUBS = '/api/clubs?media=links',
  percent = (part, total) => (total ? Math.round((part / total) * 100) : 0);
const outOfFive = value => `${Number(value).toFixed(1)} of 5`;

/* ---------- Feedback and polls ---------- */
export const ClubFeedback = () => <Feedback kind="club" />;
export const UniversityFeedback = () => <Feedback kind="university" />;
function Feedback({ kind }) {
  const results = useData(`/api/feedback/results/${kind}`, `${kind}-feedback`),
    club = kind === 'club';
  const [address, setAddress] = useAddress({ target: '' });
  const open = row => setAddress({ target: String(row.id) });
  const top = row => (row.count ? [...row.counts].sort((a, b) => b.count - a.count)[0] : null);
  return (
    <Loaded sources={[results]}>
      {rows => {
        const rated = rows.filter(row => row.average != null),
          answered = rows.filter(row => row.count > 0),
          chosen = address.target && rows.find(row => String(row.id) === address.target);
        return (
          <>
            <Stats
              items={[
                { icon: 'messageStar', label: 'Responses', value: number(rows.reduce((sum, row) => sum + row.count, 0)) },
                {
                  icon: 'badgeCheck',
                  label: club ? 'Clubs with responses' : 'Polls and evaluations with responses',
                  value: `${number(answered.length)} of ${number(rows.length)}`
                },
                {
                  icon: 'star',
                  label: 'Average rating',
                  value: rated.length
                    ? outOfFive(
                        rated.reduce((sum, row) => sum + row.average * row.count, 0) / rated.reduce((sum, row) => sum + row.count, 0)
                      )
                    : '–'
                }
              ]}
            />
            <DataList
              rows={rows}
              noun={[club ? 'club' : 'poll or evaluation', club ? 'clubs' : 'polls and evaluations']}
              searchLabel={club ? 'Search clubs' : 'Search titles and questions'}
              search={row => [row.title, row.question]}
              sort="-count"
              onOpen={open}
              columns={[
                {
                  key: 'title',
                  label: club ? 'Club' : 'Title',
                  sort: row => row.title,
                  text: row => row.title,
                  cell: row => <RowTitle title={row.title} note={row.question} onClick={() => open(row)} />
                },
                { key: 'count', label: 'Responses', align: 'right', sort: row => row.count, cell: row => number(row.count) },
                {
                  key: 'result',
                  label: 'Result',
                  sort: row => row.average || 0,
                  cell: row =>
                    !row.count ? (
                      <span className="ad-quiet">No responses yet</span>
                    ) : row.interaction === 'poll' ? (
                      `${top(row).option} leads with ${percent(top(row).count, row.count)}%`
                    ) : (
                      <Meter value={row.average} max={5} label={outOfFive(row.average)} />
                    )
                }
              ]}
              filters={[
                {
                  key: 'rated',
                  label: 'Responses',
                  tabs: true,
                  options: [
                    { value: 'yes', label: 'With responses' },
                    { value: 'no', label: 'No responses yet' }
                  ],
                  test: (row, value) => row.count > 0 === (value === 'yes')
                }
              ]}
              empty={
                <Empty
                  icon={club ? 'messageStar' : 'vote'}
                  title={club ? 'No clubs to rate yet' : 'No polls or evaluations yet'}
                  action={
                    !club && (
                      <Button kind="primary" icon="megaphone" href="/admin/publishing">
                        Publish one
                      </Button>
                    )
                  }
                >
                  {club ? 'Ratings appear here.' : 'Answers appear here.'}
                </Empty>
              }
            />
            {chosen && <Responses row={chosen} onClose={() => setAddress({ target: '' })} />}
          </>
        );
      }}
    </Loaded>
  );
}
function Responses({ row, onClose }) {
  const [commented, setCommented] = useState(false),
    poll = row.interaction === 'poll',
    shown = row.responses.filter(item => !commented || item.comment);
  const bars = poll
    ? row.counts.map(({ option, count: votes }) => [option, votes])
    : [5, 4, 3, 2, 1].map(value => [`${value} of 5`, row.responses.filter(item => Number(item.value) === value).length]);
  return (
    <Dialog side title={row.title} note={row.question || `${count(row.count, 'response')}`} onClose={onClose}>
      <Stats
        items={[
          { label: poll ? 'Votes' : 'Responses', value: number(row.count) },
          ...(poll ? [] : [{ label: 'Average rating', value: row.average == null ? 'Not rated' : outOfFive(row.average) }])
        ]}
      />
      <ul className="ad-results">
        {bars.map(([label, value]) => (
          <li key={label}>
            <span>{label}</span>
            <Meter value={value} max={Math.max(1, row.count)} label={`${number(value)} (${percent(value, row.count)}%)`} />
          </li>
        ))}
      </ul>
      {!poll && row.responses.length > 0 && (
        <>
          <div className="ad-section-head">
            <h2>Responses</h2>
            <Button small aria-pressed={commented} onClick={() => setCommented(!commented)}>
              Only with a comment
            </Button>
          </div>
          {shown.length ? (
            <ul className="ad-lines">
              {shown.map((item, index) => (
                <li key={index}>
                  <div>
                    <strong>{item.comment || 'No comment'}</strong>
                    <span>
                      {item.email || 'Anonymous student'}, {timeAgo(item.updatedAt).toLowerCase()}
                    </span>
                  </div>
                  <span className="ad-tag">{item.value} of 5</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="ad-quiet">Nobody wrote a comment.</p>
          )}
        </>
      )}
    </Dialog>
  );
}

/* ---------- Performance ---------- */
export function ClubPerformance() {
  const clubs = useData(CLUBS, 'clubs'),
    archived = useData('/api/admin/clubs/archived', 'archives'),
    applications = useData('/api/admin/applications', 'applications'),
    views = useData('/api/admin/club-views', 'club-analytics');
  return (
    <Loaded sources={[clubs, archived, applications, views]}>
      {(active, old, sent, seen) => {
        const rows = [...active, ...old].map(club => {
          const own = sent.filter(item => Number(item.clubId) === Number(club.id)),
            accepted = own.filter(item => item.status === 'accepted').length;
          return {
            ...club,
            state: club.archivedAt ? 'archived' : club.status,
            applied: own.length,
            accepted,
            rate: percent(accepted, own.length),
            views: seen.find(item => Number(item.clubId) === Number(club.id))?.views || 0
          };
        });
        const most = Math.max(1, ...rows.map(club => club.views)),
          accepted = sent.filter(item => item.status === 'accepted').length;
        return (
          <>
            <Stats
              items={[
                { icon: 'eye', label: 'Club page views', value: number(rows.reduce((sum, club) => sum + club.views, 0)) },
                { icon: 'clipboard', label: 'Applications', value: number(sent.length), href: '/admin/applications' },
                {
                  icon: 'check',
                  label: `Accepted (${number(accepted)} of ${number(sent.length)})`,
                  value: `${percent(accepted, sent.length)}%`
                },
                {
                  icon: 'door',
                  label: 'Full or closed clubs',
                  value: number(active.filter(club => ['full', 'closed'].includes(club.status)).length)
                },
                { icon: 'archive', label: 'Archived clubs', value: number(old.length), href: '/admin/archives' }
              ]}
            />
            <DataList
              rows={rows}
              noun={['club']}
              searchLabel="Search clubs"
              search={club => [club.name, club.category]}
              sort="-views"
              columns={[
                {
                  key: 'name',
                  label: 'Club',
                  sort: club => club.name,
                  cell: club => (
                    <RowTitle
                      avatar
                      title={club.name}
                      image={club.image && smallImage(club.image, 96)}
                      note={club.category}
                      href={club.archivedAt ? undefined : `/admin/clubs?club=${club.id}`}
                    />
                  )
                },
                {
                  key: 'views',
                  label: 'Page views',
                  sort: club => club.views,
                  cell: club => <Meter value={club.views} max={most} label={number(club.views)} />
                },
                { key: 'applied', label: 'Applications', align: 'right', sort: club => club.applied, cell: club => number(club.applied) },
                {
                  key: 'rate',
                  label: 'Accepted',
                  sort: club => club.rate,
                  cell: club =>
                    club.applied ? (
                      <Meter value={club.rate} max={100} label={`${club.rate}%`} title={`${club.accepted} of ${club.applied}`} />
                    ) : (
                      <span className="ad-quiet">No applications</span>
                    )
                },
                {
                  key: 'members',
                  label: 'Members',
                  align: 'right',
                  sort: club => Number(club.members || 0),
                  cell: club => number(club.members)
                },
                {
                  key: 'state',
                  label: 'Registration',
                  sort: club => club.state,
                  cell: club => (club.state === 'archived' ? <Status tone="off">Archived</Status> : <Status value={club.state} />)
                }
              ]}
              filters={[
                {
                  key: 'state',
                  label: 'Registration',
                  all: 'Any registration',
                  options: [
                    ...['open', 'opening-soon', 'full', 'closed'].map(value => ({ value, label: STATUS_LABELS[value] })),
                    { value: 'archived', label: 'Archived' }
                  ],
                  test: (club, value) => club.state === value
                }
              ]}
            />
          </>
        );
      }}
    </Loaded>
  );
}
export function EventPerformance() {
  const source = useData('/api/admin/event-analytics', 'event-analytics'),
    today = new Date().setHours(0, 0, 0, 0);
  const column = (key, label) => ({
    key,
    label,
    align: 'right',
    sort: event => Number(event[key] || 0),
    cell: event => number(event[key])
  });
  return (
    <Loaded sources={[source]}>
      {({ totals = {}, events = [] }) => (
        <>
          <Stats
            items={[
              { icon: 'eye', label: 'Event page views', value: number(totals.views) },
              { icon: 'star', label: 'Interested students', value: number(totals.studentsInterested) },
              { icon: 'ticket', label: 'Registrations', value: number(totals.registrations) },
              { icon: 'cap', label: 'Checked in', value: number(totals.checkIns) }
            ]}
          />
          <DataList
            rows={events.map((event, index) => ({ ...event, id: index, day: eventDay(event.date) }))}
            noun={['event']}
            searchLabel="Search events or clubs"
            search={event => [event.title, event.clubName, event.date]}
            sort="-date"
            columns={[
              {
                key: 'title',
                label: 'Event',
                sort: event => event.title,
                cell: event => <RowTitle title={event.title} note={event.clubName} />
              },
              { key: 'date', label: 'Date', sort: event => event.day?.getTime() || 0, cell: event => shortDate(event.day) || event.date },
              column('views', 'Views'),
              column('studentInterest', 'Interested'),
              column('registrations', 'Registrations'),
              column('studentRegistrations', 'Student registrations'),
              column('checkIns', 'Checked in')
            ]}
            filters={[
              {
                key: 'when',
                label: 'When',
                tabs: true,
                options: [
                  { value: 'next', label: 'Upcoming' },
                  { value: 'past', label: 'Past' }
                ],
                test: (event, value) => Boolean(event.day && event.day >= today) === (value === 'next')
              }
            ]}
            empty={
              <Empty
                icon="calendarChart"
                title="No events yet"
                action={
                  <Button kind="primary" icon="megaphone" href="/admin/publishing">
                    Publish an event
                  </Button>
                }
              >
                Event numbers appear here.
              </Empty>
            }
          />
        </>
      )}
    </Loaded>
  );
}
export function QuizPoints() {
  const source = useData('/api/admin/quiz-points', 'quiz-points');
  return (
    <Loaded sources={[source]}>
      {({ totalSubmissions, clubs }) => {
        const most = Math.max(1, ...clubs.map(club => club.points)),
          ranked = [...clubs].sort((a, b) => b.points - a.points).map((club, index) => ({ ...club, id: club.clubId, rank: index + 1 }));
        return (
          <>
            <Stats
              items={[
                { icon: 'users', label: 'Accounts counted', value: number(totalSubmissions) },
                { icon: 'star', label: 'Points given', value: number(clubs.reduce((sum, club) => sum + club.points, 0)) },
                { icon: 'crown', label: 'Leading club', value: ranked[0]?.points ? ranked[0].name : '–' }
              ]}
            />
            {!totalSubmissions && <Notice>No quiz results yet.</Notice>}
            <DataList
              rows={ranked}
              noun={['club']}
              searchLabel="Search clubs"
              search={club => [club.name]}
              columns={[
                { key: 'rank', label: 'Place', sort: club => club.rank, cell: club => club.rank },
                { key: 'name', label: 'Club', sort: club => club.name, cell: club => <RowTitle title={club.name} /> },
                {
                  key: 'points',
                  label: 'Points',
                  sort: club => club.points,
                  cell: club => <Meter value={club.points} max={most} label={number(club.points)} />
                }
              ]}
            />
          </>
        );
      }}
    </Loaded>
  );
}
export function Visitors() {
  const source = useData('/api/admin/visitor-analytics', 'analytics');
  return (
    <Loaded sources={[source]}>
      {data => {
        const minutes = data.activeWindowMinutes ?? 5;
        return (
          <>
            <Stats
              items={[
                { icon: 'eye', label: 'On the website now', value: number(data.activeVisitors) },
                { icon: 'userCheck', label: 'Signed in now', value: number(data.activeSignedInAccounts) },
                { icon: 'users', label: 'Guests now', value: number(data.activeGuestVisitors) },
                { icon: 'globe', label: 'Visitors in total', value: data.uniqueVisitors == null ? '–' : number(data.uniqueVisitors) },
                {
                  icon: 'database',
                  label: 'IP addresses in total',
                  value: data.uniqueIpAddresses == null ? '–' : number(data.uniqueIpAddresses)
                }
              ]}
            />
            <DataList
              rows={(data.activePeople || []).map((person, index) => ({ ...person, id: person.deviceCode || index }))}
              noun={['person online', 'people online']}
              searchLabel="Search who is online"
              search={person => [
                person.name,
                person.email,
                person.label,
                person.deviceName,
                person.browserName,
                person.ipAddress,
                person.deviceCode
              ]}
              columns={[
                {
                  key: 'name',
                  label: 'Person',
                  sort: person => person.name || person.email || person.label,
                  cell: person => <RowTitle avatar title={person.name || person.email || 'Visitor'} note={person.name && person.email} />
                },
                { key: 'label', label: 'Account', sort: person => person.label, cell: person => person.label },
                {
                  key: 'device',
                  label: 'Device',
                  sort: person => person.deviceName,
                  cell: person => [person.deviceName, person.browserName].filter(Boolean).join(', ')
                },
                { key: 'code', label: 'Device code', cell: person => person.deviceCode },
                { key: 'ip', label: 'IP address', sort: person => person.ipAddress, cell: person => person.ipAddress },
                {
                  key: 'seen',
                  label: 'Last seen',
                  sort: person => Date.parse(person.lastSeenAt) || 0,
                  cell: person => (
                    <time dateTime={person.lastSeenAt} title={dateTime(person.lastSeenAt)}>
                      {timeAgo(person.lastSeenAt)}
                    </time>
                  )
                }
              ]}
              empty={
                <Empty icon="users" title="Nobody is online right now">
                  People appear here for {minutes} minutes after their last visit.
                </Empty>
              }
            />
          </>
        );
      }}
    </Loaded>
  );
}

/* ---------- Data and activity ---------- */
const AUDIT = '/api/admin/security/audit';
export function DataStatus() {
  const status = useData('/api/admin/system/data-status', 'data'),
    audit = useData(`${AUDIT}?limit=1`, 'all-activity-log'),
    online = status.data?.database?.connected,
    google = audit.data?.googleSignInConfigured;
  return (
    <Loaded sources={[status]}>
      {data => (
        <>
          <Notice tone={online ? 'good' : 'bad'}>
            {online ? 'The database is connected.' : 'The database is not connected. Nothing can be saved until it is back.'} Checked{' '}
            {dateTime(data.checkedAt) || 'just now'}.
          </Notice>
          {audit.data
            ? !google && <Notice tone="warn">Google sign-in is off. Set GOOGLE_CLIENT_ID on the server to turn it on.</Notice>
            : audit.error && <Notice tone="warn">Google sign-in could not be checked right now.</Notice>}
          <Stats
            label="Saved records"
            items={(data.sections || []).map(section => ({
              label: section.title,
              value: section.count == null ? '–' : number(section.count),
              note: section.detail
            }))}
          />
        </>
      )}
    </Loaded>
  );
}
// Each record that was changed, with the value before and after.
const HOW = { added: 'Added', edited: 'Edited', removed: 'Removed' };
const Value = ({ field, value }) =>
  !/^https?:\/\//.test(value) ? (
    valueText(value)
  ) : (
    <a href={safeUrl(value)} target="_blank" rel="noreferrer">
      {/image|photo|logo/i.test(field) ? <img src={smallImage(value, 240)} alt={field} loading="lazy" /> : value}
    </a>
  );
function Edits({ edits, more }) {
  return (
    <>
      {edits.map((edit, index) => (
        <section key={index}>
          <div className="ad-section-head is-spaced">
            <h2>
              {HOW[edit.how]}: {edit.name || edit.kind}
            </h2>
            <p>{[edit.name && edit.kind, edit.club].filter(Boolean).join(', ')}</p>
          </div>
          {edit.fields.length > 0 && (
            <ul className="ad-edits">
              {edit.fields.map((change, row) => (
                <li key={row}>
                  <strong>{change.field}</strong>
                  {!Object.hasOwn(change, 'to') ? (
                    <span>Changed</span>
                  ) : (
                    <>
                      {edit.how !== 'added' && (
                        <span className="is-before">
                          {edit.how === 'edited' && <small>Before</small>}
                          <Value field={change.field} value={change.from} />
                        </span>
                      )}
                      {edit.how !== 'removed' && (
                        <span>
                          {edit.how === 'edited' && <small>After</small>}
                          <Value field={change.field} value={change.to} />
                        </span>
                      )}
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
          {edit.more > 0 && <p className="ad-quiet">and {count(edit.more, 'more field')}</p>}
        </section>
      ))}
      {more > 0 && <p className="ad-quiet is-spaced">and {count(more, 'more record')}</p>}
    </>
  );
}
const AT_ONCE = 1000,
  url = `${AUDIT}?limit=${AT_ONCE}`;
export function ActivityLog() {
  const source = useData(url, 'all-activity-log'),
    custom = useData('/api/admin/custom-roles', 'custom-roles');
  const [open, setOpen] = useState(null),
    [older, setOlder] = useState(null),
    [loading, setLoading] = useState(false);
  const names = useMemo(() => Object.fromEntries((custom.data?.roles || []).map(role => [role.key, role.name])), [custom.data]);
  const newest = source.data?.logs || [];
  const showAll = async () => {
    setLoading(true);
    try {
      const all = [];
      for (let part = newest; part.length === AT_ONCE;) all.push(...(part = (await request(`${url}&skip=${AT_ONCE + all.length}`)).logs));
      setOlder(all);
    } catch (error) {
      toastError(error);
    }
    setLoading(false);
  };
  const clear = async () => {
    if (
      !(await confirmAction({
        title: 'Clear the whole activity log?',
        message: 'Every record is deleted for everyone. This cannot be undone.',
        confirm: 'Clear all',
        danger: true
      }))
    )
      return;
    try {
      await send('DELETE', AUDIT);
      setOlder(null);
      await source.reload();
      toast('Activity log cleared');
    } catch (error) {
      toastError(error);
    }
  };
  const rows = useMemo(
    () =>
      readChanges([...newest, ...(older || []).filter(entry => !newest.some(item => item.id === entry.id))]).map((entry, id) => ({
        ...entry,
        id,
        role: roleLabel(entry.actorRole, names)
      })),
    [source.data, older, names]
  );
  const Result = ({ entry }) => (
    <Status tone={entry.result === 'Not recorded' ? 'off' : entry.failed ? 'bad' : 'good'}>{entry.result}</Status>
  );
  return (
    <Loaded sources={[source]}>
      {() => (
        <>
          <PageActions>
            <Button kind="danger" icon="trash" onClick={() => void clear()}>
              Clear all
            </Button>
          </PageActions>
          <DataList
            rows={rows}
            pageSize={20}
            noun={['record']}
            searchLabel="Search what or who"
            search={entry => [entry.title, entry.targetName, entry.actorEmail, entry.role, entry.targetId]}
            onOpen={setOpen}
            note={
              !older &&
              newest.length >= AT_ONCE && (
                <>
                  Only the newest are shown.{' '}
                  <button type="button" className="ad-link" disabled={loading} onClick={() => void showAll()}>
                    {loading ? 'Loading…' : 'Show all'}
                  </button>
                </>
              )
            }
            actions={entry => (
              <Button small aria-label={`Details: ${entry.title}`} onClick={() => setOpen(entry)}>
                Details
              </Button>
            )}
            columns={[
              {
                key: 'title',
                label: 'What happened',
                sort: entry => entry.title,
                cell: entry => <RowTitle title={entry.title} note={entry.targetName} onClick={() => setOpen(entry)} />
              },
              {
                key: 'who',
                label: 'Who',
                sort: entry => entry.actorEmail,
                cell: entry => <RowTitle title={entry.actorEmail || 'Unknown account'} note={entry.role} />
              },
              { key: 'result', label: 'Result', sort: entry => entry.result, cell: entry => <Result entry={entry} /> },
              {
                key: 'time',
                label: 'When',
                sort: entry => Date.parse(entry.timestamp) || 0,
                cell: entry => (
                  <RowTitle title={<time dateTime={entry.timestamp}>{timeAgo(entry.timestamp)}</time>} note={dateTime(entry.timestamp)} />
                )
              }
            ]}
            filters={[
              {
                key: 'show',
                label: 'Show',
                all: 'Edits and sign-ins',
                options: [
                  { value: 'edits', label: 'Edits' },
                  { value: 'signs', label: 'Sign-ins' }
                ],
                test: (entry, value) => isSign(entry) === (value === 'signs')
              },
              {
                key: 'result',
                label: 'Result',
                all: 'Any result',
                options: [
                  { value: 'saved', label: 'Saved' },
                  { value: 'failed', label: 'Not saved' }
                ],
                test: (entry, value) => Boolean(entry.failed) === (value === 'failed')
              },
              {
                key: 'role',
                label: 'Role',
                all: 'All roles',
                options: [...new Set(rows.map(entry => entry.role))]
                  .sort((a, b) => a.localeCompare(b))
                  .map(value => ({ value, label: value })),
                test: (entry, value) => entry.role === value
              }
            ]}
            empty={<Empty icon="history" title="Nothing recorded yet" />}
          />
          {open && (
            <Dialog side title={open.title} note={dateTime(open.timestamp)} onClose={() => setOpen(null)}>
              <Details
                items={[
                  ['Who', open.actorEmail || 'Unknown account'],
                  ['Role', open.role],
                  ['When', dateTime(open.timestamp)],
                  ['Result', open.result],
                  ['Record', open.edits ? '' : open.targetId]
                ]}
              />
              {open.edits ? (
                <Edits edits={open.edits} more={open.more} />
              ) : (
                <>
                  <div className="ad-section-head is-spaced">
                    <h2>What was sent</h2>
                  </div>
                  {open.changes?.length ? (
                    <Details
                      items={open.changes.map(change => [
                        plain(change.field),
                        Object.hasOwn(change, 'value') ? valueText(change.value) : 'Changed'
                      ])}
                    />
                  ) : (
                    <p className="ad-quiet">
                      {open.changes ? 'Nothing was typed in for this action.' : 'This older record has no details.'}
                    </p>
                  )}
                </>
              )}
              <p className="ad-quiet is-spaced">Passwords are never recorded.</p>
            </Dialog>
          )}
        </>
      )}
    </Loaded>
  );
}
