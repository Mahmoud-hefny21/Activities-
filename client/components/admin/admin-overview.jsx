// The admin overview: find anything, what needs a decision, the numbers, and what happened last.
import { useEffect, useState } from 'react';
import { CLUB_GAPS, clubGaps, count, eventDay, isSign, isStaff, number, readChanges, shortDate, timeAgo } from '../../lib/admin-api.mjs';
import { Button, Empty, Icon, Loading, Notice, Panel, Stats, STATUS_LABELS, useData } from './admin-ui.jsx';

const ACTIONS = [
  ['/admin/clubs?club=new', 'plus', 'Add a club'],
  ['/admin/publishing', 'megaphone', 'Publish'],
  ['/admin/staff?email=new', 'userPlus', 'Give access'],
  ['/admin/member-import', 'upload', 'Import members'],
  ['/admin/reports', 'download', 'Download reports']
];
const names = list =>
  list
    .slice(0, 3)
    .map(club => club.name)
    .join(', ') + (list.length > 3 ? ` and ${list.length - 3} more` : '');
const startOfToday = () => {
  const day = new Date();
  day.setHours(0, 0, 0, 0);
  return day;
};

function Attention({ clubs, applications, staff, blocked, support }) {
  const accounts = staff.data?.accounts;
  const pending = applications.filter(item => item.status === 'pending'),
    gaps = clubGaps(accounts);
  const oldest = Math.min(...pending.map(item => Date.parse(item.createdAt)).filter(Boolean)),
    days = Math.floor((Date.now() - oldest) / 86400000);
  const missing = Object.fromEntries(
    Object.keys(gaps).map(key => [
      key,
      accounts || !['president', 'advisor'].includes(key)
        ? clubs.filter(club => gaps[key](club) && (key !== 'members' || club.status === 'open'))
        : []
    ])
  );
  const items = [
    pending.length && [
      'bad',
      'clipboard',
      `${count(pending.length, 'application')} waiting for a decision`,
      days > 0 ? `The oldest has waited ${count(days, 'day')}.` : '',
      '/admin/applications?status=pending',
      'Review'
    ],
    support?.fresh + support?.open > 0 && [
      support.fresh ? 'bad' : 'warn',
      'mail',
      support.fresh ? `${count(support.fresh, 'chat')} with a new message` : `${count(support.open, 'chat')} waiting for an answer`,
      '',
      '/admin/support?state=waiting',
      'Open'
    ],
    blocked && ['bad', 'shield', `${count(blocked, 'approval request')} stuck`, 'Assign a reviewer.', '/admin/blocked-requests', 'Fix'],
    ...Object.entries({ president: 'crown', advisor: 'userCheck', members: 'users', logo: 'image' }).map(
      ([key, icon]) =>
        missing[key].length && [
          'warn',
          icon,
          `${count(missing[key].length, 'club')} with ${CLUB_GAPS[key].replace('No', 'no')}`,
          names(missing[key]),
          `/admin/clubs?needs=${key}`,
          'Show'
        ]
    )
  ].filter(Boolean);
  if (!accounts && staff.error)
    items.push([
      'warn',
      'alert',
      'Clubs without a President or Faculty Advisor could not be checked',
      staff.error,
      '/admin/staff',
      'Open staff'
    ]);
  if (!items.length && !accounts)
    return (
      <p className="ad-quiet ad-attention-wait" role="status">
        Checking the clubs…
      </p>
    );
  if (!items.length) return <Notice tone="good">All clear.</Notice>;
  return (
    <ul className="ad-attention">
      {items.map(([tone, icon, title, note, href, action]) => (
        <li key={href} className={`is-${tone}`}>
          <Icon name={icon} />
          <div>
            <strong>{title}</strong>
            {note && <span>{note}</span>}
          </div>
          <Button small href={href} aria-label={`${action}: ${title}`}>
            {action}
          </Button>
        </li>
      ))}
    </ul>
  );
}

function Events({ events }) {
  const today = startOfToday(),
    next = events
      .filter(event => event.day >= today)
      .sort((a, b) => a.day - b.day)
      .slice(0, 3);
  return (
    <Panel
      title="Upcoming events"
      actions={
        <Button small href="/admin/event-analytics">
          Event performance
        </Button>
      }
    >
      {next.length ? (
        <ul className="ad-lines is-tight">
          {next.map((event, index) => (
            <li key={index}>
              <div>
                <strong>{event.title}</strong>
                <span>
                  {event.owner}
                  {event.location ? `, ${event.location}` : ''}
                </span>
              </div>
              <time>{shortDate(event.day)}</time>
            </li>
          ))}
        </ul>
      ) : (
        <p className="ad-quiet">
          No upcoming events. <a href="/admin/publishing">Publish one</a>
        </p>
      )}
    </Panel>
  );
}

function Registration({ clubs }) {
  const groups = ['open', 'opening-soon', 'full', 'closed']
    .map(status => ({ status, total: clubs.filter(club => club.status === status).length }))
    .filter(group => group.total);
  return (
    <Panel
      title="Club registration"
      actions={
        <Button small href="/admin/clubs">
          Manage clubs
        </Button>
      }
    >
      <div className="ad-share" aria-hidden="true">
        {groups.map(group => (
          <i
            key={group.status}
            data-status={group.status}
            ref={part => {
              if (part) part.style.flexGrow = group.total;
            }}
          />
        ))}
      </div>
      <ul className="ad-legend">
        {groups.map(group => (
          <li key={group.status}>
            <a href={`/admin/clubs?status=${group.status}`} data-status={group.status}>
              <span>{STATUS_LABELS[group.status]}</span>
              <strong>{group.total}</strong>
            </a>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Recent({ logs }) {
  // Four saves of the same thing by the same person read as one line.
  const rows = [];
  for (const entry of readChanges(logs)) {
    if (entry.failed || isSign(entry)) continue;
    const last = rows.at(-1);
    if (last?.title === entry.title && last.actorEmail === entry.actorEmail) last.times += 1;
    else rows.push({ ...entry, times: 1 });
  }
  return (
    <Panel
      title="Recent changes"
      actions={
        <Button small href="/admin/all-activity-log">
          Activity log
        </Button>
      }
    >
      {rows.length ? (
        <ul className="ad-lines is-tight">
          {rows.slice(0, 4).map((entry, index) => (
            <li key={index}>
              <div>
                <strong>
                  {entry.title}
                  {entry.times > 1 && ` (${entry.times} times)`}
                </strong>
                <span>{String(entry.actorEmail || 'Unknown account').split('@')[0]}</span>
              </div>
              <time dateTime={entry.timestamp}>{timeAgo(entry.timestamp)}</time>
            </li>
          ))}
        </ul>
      ) : (
        <Empty icon="history" title="No recent changes" />
      )}
    </Panel>
  );
}

function Pending({ applications, clubs }) {
  const list = applications
    .filter(item => item.status === 'pending')
    .sort((a, b) => (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0));
  if (!list.length) return null;
  const club = new Map(clubs.map(item => [Number(item.id), item.name]));
  return (
    <Panel
      title="Longest waiting applications"
      actions={
        <Button small href="/admin/applications?status=pending">
          All {number(list.length)}
        </Button>
      }
    >
      <ul className="ad-lines">
        {list.slice(0, 5).map(item => (
          <li key={item.id}>
            <div>
              <strong>{item.studentName || item.email || 'Applicant'}</strong>
              <span>
                {club.get(Number(item.clubId)) || 'Club'}
                {item.committee ? `, ${item.committee}` : ''}
              </span>
            </div>
            <time dateTime={item.createdAt}>{timeAgo(item.createdAt)}</time>
            <Button small href={`/admin/applications?application=${encodeURIComponent(item.id)}`}>
              Review
            </Button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export function Overview() {
  const clubs = useData('/api/clubs?media=links', 'clubs'),
    applications = useData('/api/admin/applications', 'applications'),
    staff = useData('/api/admin/staff-accounts', 'staff');
  const university = useData('/api/university-content', 'website-content'),
    logs = useData('/api/admin/security/audit?limit=200', 'all-activity-log'),
    attendance = useData('/api/report-downloads/student-attendance', 'student-attendance'),
    support = useData('/api/chats/admin?count=1', 'support');
  const [blocked, setBlocked] = useState(
    () => parseInt(document.querySelector('[data-nav-count="blocked-requests"]')?.textContent, 10) || 0
  );
  useEffect(() => {
    const update = event => setBlocked(event.detail);
    window.addEventListener('admin:blocked', update);
    return () => window.removeEventListener('admin:blocked', update);
  }, []);
  const failed = [clubs, applications].find(source => source.data === undefined && source.error);
  const ready = clubs.data && applications.data;
  const events = [
    ...(clubs.data || []).flatMap(club => (club.events || []).map(event => ({ ...event, owner: club.name }))),
    ...(Array.isArray(university.data) ? university.data : [])
      .filter(item => item.type === 'event' && !item.cancelled)
      .map(event => ({ ...event, owner: event.organization?.name || 'MIU' }))
  ]
    .map(event => ({ ...event, day: eventDay(event.date) }))
    .filter(event => event.day);
  const today = startOfToday();
  return (
    <>
      <header className="ad-hero">
        <h1>What would you like to do?</h1>
        <div className="ad-hero-go">
          <button type="button" className="ad-find" aria-haspopup="dialog" onClick={() => window.dispatchEvent(new Event('admin:find'))}>
            <Icon name="search" />
            <span>Find a tool, club or person</span>
            <kbd>Ctrl K</kbd>
          </button>
          <Button icon="grid" onClick={() => document.getElementById('toolsHeading').scrollIntoView({ block: 'start' })}>
            All tools
          </Button>
        </div>
      </header>
      <nav className="ad-quick" aria-label="Quick actions">
        {ACTIONS.map(([href, icon, label]) => (
          <a key={href} href={href}>
            <Icon name={icon} />
            <strong>{label}</strong>
          </a>
        ))}
      </nav>
      {failed && (
        <Notice
          tone="bad"
          action={
            <Button
              small
              icon="refresh"
              onClick={() => {
                clubs.reload();
                applications.reload();
              }}
            >
              Try again
            </Button>
          }
        >
          {failed.error}
        </Notice>
      )}
      {!ready ? (
        !failed && <Loading>Loading the overview…</Loading>
      ) : (
        <>
          <Panel title="Needs your attention">
            <Attention clubs={clubs.data} applications={applications.data} staff={staff} blocked={blocked} support={support.data} />
          </Panel>
          <Stats
            label="Website totals"
            items={[
              { icon: 'users', label: 'Active clubs', value: number(clubs.data.length), href: '/admin/clubs' },
              {
                icon: 'addressBook',
                label: 'Club members',
                value: number(clubs.data.reduce((sum, club) => sum + Number(club.members || 0), 0)),
                href: '/admin/members'
              },
              { icon: 'clipboard', label: 'Applications', value: number(applications.data.length), href: '/admin/applications' },
              {
                icon: 'shield',
                label: 'Staff accounts',
                value: staff.data ? number(staff.data.accounts.filter(isStaff).length) : '–',
                href: '/admin/staff'
              },
              {
                icon: 'calendar',
                label: 'Upcoming events',
                value: number(events.filter(event => event.day >= today).length),
                href: '/admin/website-content?type=events'
              },
              {
                icon: 'cap',
                label: 'Students checked in',
                value: attendance.data ? number(attendance.data.totals?.students) : '–',
                href: '/admin/student-attendance'
              }
            ]}
          />
          <div className="ad-columns is-compact">
            <div>
              <Pending applications={applications.data} clubs={clubs.data} />
              {logs.data ? (
                <Recent logs={logs.data.logs || []} />
              ) : (
                !logs.error && (
                  <Panel title="Recent changes">
                    <Loading />
                  </Panel>
                )
              )}
            </div>
            <div>
              <Registration clubs={clubs.data} />
              <Events events={events} />
            </div>
          </div>
        </>
      )}
    </>
  );
}
