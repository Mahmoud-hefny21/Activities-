// Numbers and records of the admin dashboard: feedback, club and event performance, quiz points, visitors, data and activity.
import { useMemo, useState } from 'react';
import { count, dateTime, eventDay, isChange, number, plain, readLog, roleLabel, shortDate, smallImage, timeAgo, valueText } from '../lib/admin-api.mjs';
import { Button, DataList, Details, Dialog, Empty, Loaded, Meter, Notice, Panel, RowTitle, Stats, Status, STATUS_LABELS, useAddress, useData } from './admin-ui.jsx';

const CLUBS = '/api/clubs?media=links', percent = (part, total) => total ? Math.round(part / total * 100) : 0;
const outOfFive = value => `${Number(value).toFixed(1)} of 5`;

/* ---------- Feedback and polls ---------- */
export const ClubFeedback = () => <Feedback kind="club" />;
export const UniversityFeedback = () => <Feedback kind="university" />;
function Feedback({ kind }) {
  const results = useData(`/api/feedback/results/${kind}`, `${kind}-feedback`), club = kind === 'club';
  const [address, setAddress] = useAddress({ target: '' });
  const open = row => setAddress({ target: String(row.id) });
  const top = row => row.count ? [...row.counts].sort((a, b) => b.count - a.count)[0] : null;
  return <Loaded sources={[results]}>{rows => { const rated = rows.filter(row => row.average != null), answered = rows.filter(row => row.count > 0), chosen = address.target && rows.find(row => String(row.id) === address.target);
    return <>
      <Stats items={[{ icon: 'messageStar', label: 'Responses', value: number(rows.reduce((sum, row) => sum + row.count, 0)) }, { icon: 'badgeCheck', label: club ? 'Clubs with responses' : 'Polls and evaluations with responses', value: `${number(answered.length)} of ${number(rows.length)}` },
        { icon: 'star', label: 'Average rating', value: rated.length ? outOfFive(rated.reduce((sum, row) => sum + row.average * row.count, 0) / rated.reduce((sum, row) => sum + row.count, 0)) : '–' }]} />
      <DataList rows={rows} noun={[club ? 'club' : 'poll or evaluation', club ? 'clubs' : 'polls and evaluations']} searchLabel={club ? 'Search clubs' : 'Search titles and questions'} search={row => [row.title, row.question]} sort="-count" onOpen={open}
        columns={[{ key: 'title', label: club ? 'Club' : 'Title', sort: row => row.title, text: row => row.title, cell: row => <RowTitle title={row.title} note={row.question} onClick={() => open(row)} /> },
          { key: 'count', label: 'Responses', align: 'right', sort: row => row.count, cell: row => number(row.count) },
          { key: 'result', label: 'Result', sort: row => row.average || 0, cell: row => !row.count ? <span className="ad-quiet">No responses yet</span> : row.interaction === 'poll' ? `${top(row).option} leads with ${percent(top(row).count, row.count)}%` : <Meter value={row.average} max={5} label={outOfFive(row.average)} /> }]}
        filters={[{ key: 'rated', label: 'Responses', tabs: true, options: [{ value: 'yes', label: 'With responses' }, { value: 'no', label: 'No responses yet' }], test: (row, value) => (row.count > 0) === (value === 'yes') }]}
        empty={<Empty icon={club ? 'messageStar' : 'vote'} title={club ? 'No clubs to rate yet' : 'No polls or evaluations yet'} action={!club && <Button kind="primary" icon="megaphone" href="/admin/publishing">Publish one</Button>}>{club ? 'Students rate the clubs from their pages.' : 'A poll or evaluation you publish shows its answers here.'}</Empty>} />
      {chosen && <Responses row={chosen} onClose={() => setAddress({ target: '' })} />}
    </>; }}</Loaded>;
}
function Responses({ row, onClose }) {
  const [commented, setCommented] = useState(false), poll = row.interaction === 'poll', shown = row.responses.filter(item => !commented || item.comment);
  const bars = poll ? row.counts.map(({ option, count: votes }) => [option, votes]) : [5, 4, 3, 2, 1].map(value => [`${value} of 5`, row.responses.filter(item => Number(item.value) === value).length]);
  return <Dialog side title={row.title} note={row.question || `${count(row.count, 'response')}`} onClose={onClose}>
    <Stats items={[{ label: poll ? 'Votes' : 'Responses', value: number(row.count) }, ...(poll ? [] : [{ label: 'Average rating', value: row.average == null ? 'Not rated' : outOfFive(row.average) }])]} />
    <ul className="ad-results">{bars.map(([label, value]) => <li key={label}><span>{label}</span><Meter value={value} max={Math.max(1, row.count)} label={`${number(value)} (${percent(value, row.count)}%)`} /></li>)}</ul>
    {!poll && row.responses.length > 0 && <><div className="ad-section-head"><h2>Responses</h2><Button small aria-pressed={commented} onClick={() => setCommented(!commented)}>Only with a comment</Button></div>
      {shown.length ? <ul className="ad-lines">{shown.map((item, index) => <li key={index}><div><strong>{item.comment || 'No comment'}</strong><span>{item.email || 'Anonymous student'}, {timeAgo(item.updatedAt).toLowerCase()}</span></div><span className="ad-tag">{item.value} of 5</span></li>)}</ul> : <p className="ad-quiet">Nobody wrote a comment.</p>}</>}
  </Dialog>;
}

/* ---------- Performance ---------- */
export function ClubPerformance() {
  const clubs = useData(CLUBS, 'clubs'), archived = useData('/api/admin/clubs/archived', 'archives'), applications = useData('/api/admin/applications', 'applications'), views = useData('/api/admin/club-views', 'club-analytics');
  return <Loaded sources={[clubs, archived, applications, views]}>{(active, old, sent, seen) => {
    const rows = [...active, ...old].map(club => { const own = sent.filter(item => Number(item.clubId) === Number(club.id)), accepted = own.filter(item => item.status === 'accepted').length;
      return { ...club, state: club.archivedAt ? 'archived' : club.status, applied: own.length, accepted, rate: percent(accepted, own.length), views: seen.find(item => Number(item.clubId) === Number(club.id))?.views || 0 }; });
    const most = Math.max(1, ...rows.map(club => club.views)), accepted = sent.filter(item => item.status === 'accepted').length;
    return <>
      <Stats items={[{ icon: 'eye', label: 'Club page views', value: number(rows.reduce((sum, club) => sum + club.views, 0)) }, { icon: 'clipboard', label: 'Applications', value: number(sent.length), href: '/admin/applications' }, { icon: 'check', label: 'Accepted', value: `${percent(accepted, sent.length)}%`, note: `${number(accepted)} of ${number(sent.length)}` },
        { icon: 'door', label: 'Full or closed clubs', value: number(active.filter(club => ['full', 'closed'].includes(club.status)).length) }, { icon: 'archive', label: 'Archived clubs', value: number(old.length), href: '/admin/archives' }]} />
      <DataList rows={rows} noun={['club']} searchLabel="Search clubs" search={club => [club.name, club.category]} sort="-views"
        columns={[{ key: 'name', label: 'Club', sort: club => club.name, cell: club => <RowTitle avatar title={club.name} image={club.image && smallImage(club.image, 96)} note={club.category} href={club.archivedAt ? undefined : `/admin/clubs?club=${club.id}`} /> },
          { key: 'views', label: 'Page views', sort: club => club.views, cell: club => <Meter value={club.views} max={most} label={number(club.views)} /> },
          { key: 'applied', label: 'Applications', align: 'right', sort: club => club.applied, cell: club => number(club.applied) },
          { key: 'rate', label: 'Accepted', sort: club => club.rate, cell: club => club.applied ? <Meter value={club.rate} max={100} label={`${club.rate}%`} title={`${club.accepted} of ${club.applied}`} /> : <span className="ad-quiet">No applications</span> },
          { key: 'members', label: 'Members', align: 'right', sort: club => Number(club.members || 0), cell: club => number(club.members) },
          { key: 'state', label: 'Registration', sort: club => club.state, cell: club => club.state === 'archived' ? <Status tone="off">Archived</Status> : <Status value={club.state} /> }]}
        filters={[{ key: 'state', label: 'Registration', all: 'Any registration', options: [...['open', 'opening-soon', 'full', 'closed'].map(value => ({ value, label: STATUS_LABELS[value] })), { value: 'archived', label: 'Archived' }], test: (club, value) => club.state === value }]} />
    </>; }}</Loaded>;
}
export function EventPerformance() {
  const source = useData('/api/admin/event-analytics', 'event-analytics'), today = new Date().setHours(0, 0, 0, 0);
  const column = (key, label) => ({ key, label, align: 'right', sort: event => Number(event[key] || 0), cell: event => number(event[key]) });
  return <Loaded sources={[source]}>{({ totals = {}, events = [] }) => <>
    <Stats items={[{ icon: 'eye', label: 'Event page views', value: number(totals.views) }, { icon: 'star', label: 'Interested students', value: number(totals.studentsInterested) }, { icon: 'ticket', label: 'Registrations', value: number(totals.registrations) }, { icon: 'cap', label: 'Checked in', value: number(totals.checkIns) }]} />
    <DataList rows={events.map((event, index) => ({ ...event, id: index, day: eventDay(event.date) }))} noun={['event']} searchLabel="Search events or clubs" search={event => [event.title, event.clubName, event.date]} sort="-date"
      columns={[{ key: 'title', label: 'Event', sort: event => event.title, cell: event => <RowTitle title={event.title} note={event.clubName} /> }, { key: 'date', label: 'Date', sort: event => event.day?.getTime() || 0, cell: event => shortDate(event.day) || event.date },
        column('views', 'Views'), column('studentInterest', 'Interested'), column('registrations', 'Registrations'), column('studentRegistrations', 'Student registrations'), column('checkIns', 'Checked in')]}
      filters={[{ key: 'when', label: 'When', tabs: true, options: [{ value: 'next', label: 'Upcoming' }, { value: 'past', label: 'Past' }], test: (event, value) => Boolean(event.day && event.day >= today) === (value === 'next') }]}
      empty={<Empty icon="calendarChart" title="No events yet" action={<Button kind="primary" icon="megaphone" href="/admin/publishing">Publish an event</Button>}>Views, registrations and check-ins of every event appear here.</Empty>} />
  </>}</Loaded>;
}
export function QuizPoints() {
  const source = useData('/api/admin/quiz-points', 'quiz-points');
  return <Loaded sources={[source]}>{({ totalSubmissions, clubs }) => { const most = Math.max(1, ...clubs.map(club => club.points)), ranked = [...clubs].sort((a, b) => b.points - a.points).map((club, index) => ({ ...club, id: club.clubId, rank: index + 1 })); return <>
    <Stats items={[{ icon: 'users', label: 'Accounts counted', value: number(totalSubmissions), note: 'Each account counts once' }, { icon: 'star', label: 'Points given', value: number(clubs.reduce((sum, club) => sum + club.points, 0)) }, { icon: 'crown', label: 'Leading club', value: ranked[0]?.points ? ranked[0].name : '–' }]} />
    {!totalSubmissions && <Notice>No signed-in student finished the quiz yet. Points appear here as they do.</Notice>}
    <DataList rows={ranked} noun={['club']} searchLabel="Search clubs" search={club => [club.name]}
      columns={[{ key: 'rank', label: 'Place', sort: club => club.rank, cell: club => club.rank }, { key: 'name', label: 'Club', sort: club => club.name, cell: club => <RowTitle title={club.name} /> }, { key: 'points', label: 'Points', sort: club => club.points, cell: club => <Meter value={club.points} max={most} label={number(club.points)} /> }]} />
  </>; }}</Loaded>;
}
export function Visitors() {
  const source = useData('/api/admin/visitor-analytics', 'analytics');
  return <Loaded sources={[source]}>{data => { const minutes = data.activeWindowMinutes ?? 5; return <>
    <Stats items={[{ icon: 'eye', label: 'On the website now', value: number(data.activeVisitors), note: `In the last ${minutes} minutes` }, { icon: 'userCheck', label: 'Signed in now', value: number(data.activeSignedInAccounts) }, { icon: 'users', label: 'Guests now', value: number(data.activeGuestVisitors) },
      { icon: 'globe', label: 'Visitors in total', value: data.uniqueVisitors == null ? '–' : number(data.uniqueVisitors) }, { icon: 'database', label: 'IP addresses in total', value: data.uniqueIpAddresses == null ? '–' : number(data.uniqueIpAddresses) }]} />
    <DataList rows={(data.activePeople || []).map((person, index) => ({ ...person, id: person.deviceCode || index }))} noun={['person online', 'people online']} searchLabel="Search who is online" search={person => [person.name, person.email, person.label, person.deviceName, person.browserName, person.ipAddress, person.deviceCode]}
      columns={[{ key: 'name', label: 'Person', sort: person => person.name || person.email || person.label, cell: person => <RowTitle avatar title={person.name || person.email || 'Visitor'} note={person.name && person.email} /> }, { key: 'label', label: 'Account', sort: person => person.label, cell: person => person.label },
        { key: 'device', label: 'Device', sort: person => person.deviceName, cell: person => [person.deviceName, person.browserName].filter(Boolean).join(', ') }, { key: 'code', label: 'Device code', cell: person => person.deviceCode }, { key: 'ip', label: 'IP address', sort: person => person.ipAddress, cell: person => person.ipAddress },
        { key: 'seen', label: 'Last seen', sort: person => Date.parse(person.lastSeenAt) || 0, cell: person => <time dateTime={person.lastSeenAt} title={dateTime(person.lastSeenAt)}>{timeAgo(person.lastSeenAt)}</time> }]}
      empty={<Empty icon="users" title="Nobody is online right now">People appear here for {minutes} minutes after their last visit.</Empty>} />
  </>; }}</Loaded>;
}

/* ---------- Data and activity ---------- */
const AUDIT = '/api/admin/security/audit';
export function DataStatus() {
  const status = useData('/api/admin/system/data-status', 'data'), audit = useData(`${AUDIT}?limit=50`, 'all-activity-log'), online = status.data?.database?.connected, google = audit.data?.googleSignInConfigured;
  const signIn = !audit.data ? (audit.error ? 'Could not be checked right now.' : 'Checking…') : google ? 'Google asks for a second step when the account has one.' : 'Set GOOGLE_CLIENT_ID on the server to turn it on.';
  return <Loaded sources={[status]}>{data => <>
    <Notice tone={online ? 'good' : 'bad'}>{online ? 'The database is connected and everything below is saved in it.' : 'The database is not connected. Nothing can be saved until it is back.'} Checked {dateTime(data.checkedAt) || 'just now'}.</Notice>
    <Panel title="Saved records"><ul className="ad-lines">{(data.sections || []).map(section => <li key={section.title}><div><strong>{section.title}</strong><span>{section.detail}</span></div><b className="ad-number">{section.count == null ? '–' : number(section.count)}</b></li>)}</ul></Panel>
    <div className="ad-columns is-even">
      <Panel title="Sign-in security"><ul className="ad-lines"><li><div><strong>Google sign-in</strong><span>{signIn}</span></div>{audit.data && <Status tone={google ? 'good' : 'warn'}>{google ? 'On' : 'Not set up'}</Status>}</li>
        <li><div><strong>Two-step verification</strong><span>Protects your own Google account.</span></div><Button small icon="external" href="https://myaccount.google.com/signinoptions/two-step-verification" target="_blank" rel="noopener noreferrer">Protect account</Button></li></ul></Panel>
      <Panel title="Latest activity" actions={<Button small href="/admin/all-activity-log">Activity log</Button>}>{audit.error ? <Notice tone="bad">{audit.error}</Notice> : <ul className="ad-lines">{(audit.data?.logs || []).slice(0, 6).map(readLog).map((entry, index) => <li key={index}><div><strong>{entry.title}</strong><span>{entry.actorEmail || 'Unknown account'}</span></div><time dateTime={entry.timestamp}>{timeAgo(entry.timestamp)}</time></li>)}</ul>}</Panel>
    </div>
  </>}</Loaded>;
}
export const ActivityLog = () => <Log />;
export const DeveloperLog = () => <Log developer />;
function Log({ developer = false }) {
  const source = useData(`${AUDIT}?limit=1000${developer ? '&actorRole=software_development' : ''}`, developer ? 'developer-activity-log' : 'all-activity-log'), custom = useData('/api/admin/custom-roles', 'custom-roles');
  const [open, setOpen] = useState(null);
  const names = useMemo(() => Object.fromEntries((custom.data?.roles || []).map(role => [role.key, role.name])), [custom.data]);
  const rows = useMemo(() => (source.data?.logs || []).map((entry, id) => ({ ...readLog(entry), id, change: isChange(entry), role: roleLabel(entry.actorRole, names) })), [source.data, names]);
  const Result = ({ entry }) => <Status tone={entry.result === 'Not recorded' ? 'off' : entry.failed ? 'bad' : 'good'}>{entry.result}</Status>;
  return <Loaded sources={[source]}>{() => <>
    <DataList rows={rows} noun={['record']} searchLabel="Search what, who or record number" search={entry => [entry.title, entry.actorEmail, entry.role, entry.targetId]} onOpen={setOpen} note={rows.length >= 1000 && 'The newest 1,000 are shown.'}
      columns={[{ key: 'title', label: 'What happened', sort: entry => entry.title, cell: entry => <RowTitle title={entry.title} onClick={() => setOpen(entry)} /> }, { key: 'who', label: 'Who', sort: entry => entry.actorEmail, cell: entry => <RowTitle title={entry.actorEmail || 'Unknown account'} note={entry.role} /> },
        { key: 'result', label: 'Result', sort: entry => entry.result, cell: entry => <Result entry={entry} /> }, { key: 'time', label: 'When', sort: entry => Date.parse(entry.timestamp) || 0, cell: entry => <time dateTime={entry.timestamp} title={dateTime(entry.timestamp)}>{timeAgo(entry.timestamp)}</time> }]}
      filters={[{ key: 'show', label: 'Show', tabs: true, initial: 'changes', options: [{ value: 'changes', label: 'Changes' }, { value: 'visits', label: 'Sign-ins and personal actions' }], test: (entry, value) => entry.change === (value === 'changes') },
        { key: 'result', label: 'Result', all: 'Any result', options: [{ value: 'saved', label: 'Saved' }, { value: 'failed', label: 'Not saved' }], test: (entry, value) => Boolean(entry.failed) === (value === 'failed') },
        ...(developer ? [] : [{ key: 'role', label: 'Role', all: 'All roles', options: [...new Set(rows.map(entry => entry.role))].sort((a, b) => a.localeCompare(b)).map(value => ({ value, label: value })), test: (entry, value) => entry.role === value }])]}
      empty={<Empty icon="history" title="Nothing recorded yet">Every change made on the website is listed here.</Empty>} />
    {open && <Dialog side title={open.title} note={dateTime(open.timestamp)} onClose={() => setOpen(null)}>
      <Details items={[['Who', open.actorEmail || 'Unknown account'], ['Role', open.role], ['Result', open.result], ['Record', open.targetId]]} />
      <div className="ad-section-head is-spaced"><h2>What was sent</h2></div>
      {open.changes?.length ? <Details items={open.changes.map(change => [plain(change.field), Object.hasOwn(change, 'value') ? valueText(change.value) : 'Changed'])} /> : <p className="ad-quiet">{open.changes ? 'Nothing was typed in for this action.' : 'This older record has no details.'}</p>}
      <p className="ad-quiet is-spaced">Passwords and other private fields are never recorded.</p>
    </Dialog>}
  </>}</Loaded>;
}
