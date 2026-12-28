// Attendance of the admin dashboard: today's event teams, what each student attended, and the Excel downloads.
import { useMemo, useState } from 'react';
import { confirmAction, count, eventDay, mailName, number, peopleNames, request, send, shortDate, toast } from '../../lib/admin-api.mjs';
import { save as download } from '../../views/pages/report-downloads.jsx';
import {
  Button,
  DataList,
  Details,
  Dialog,
  Empty,
  Field,
  Loaded,
  Menu,
  Meter,
  MiuEmail,
  PageActions,
  Panel,
  RowTitle,
  Segmented,
  Stats,
  Status,
  useAddress,
  useData,
  useSave
} from './admin-ui.jsx';
import { cairoToday, MAX_USHERS, teamAssignments } from '../../lib/helpers.js';

/* ---------- Event teams ---------- */
let lastTeam = 0;
const newTeam = () => ({ id: ++lastTeam, supervisor: '', ushers: [''] });
const loadToday = async () =>
  (await request('/api/report-downloads/events?clubId=0&period=all&audience=all_students')).events.filter(
    event => event.attendanceEnabled === true && event.date === cairoToday()
  );

export function EventTeams() {
  const events = useData(loadToday, 'miu-attendance'),
    roster = useData('/api/admin/club-members', 'members'),
    staff = useData('/api/admin/staff-accounts', 'staff');
  const names = useMemo(() => peopleNames(roster.data), [roster.data]);
  const advisors = (staff.data?.accounts || [])
    .filter(account => account.assignments.some(item => item.role === 'supervisor'))
    .map(({ email }) => [email, names.get(email.toLowerCase()) || mailName(email)]);
  const [chosen, setChosen] = useState(''),
    [teams, setTeams] = useState(() => [newTeam()]),
    [result, setResult] = useState(null),
    { busy, error, save } = useSave();
  const full = teamAssignments(teams).length >= MAX_USHERS;
  const edit = (id, patch) => setTeams(list => list.map(team => (team.id === id ? { ...team, ...patch } : team)));
  const end = async () => {
    if (
      !(await confirmAction({
        title: `End attendance for ${result.title}?`,
        message:
          'Every scanner of this event closes, and the lists go to the Faculty Advisors. Anyone who leaves from now on has full attendance.',
        confirm: 'End attendance',
        danger: true
      }))
    )
      return;
    await save(async () => {
      await send('POST', `/api/miu/attendance-events/${encodeURIComponent(result.eventId)}/end`, {});
      setResult(null);
      setTeams([newTeam()]);
      toast('Attendance ended and sent to the Faculty Advisors');
      await events.reload();
    });
  };
  const problem = error && (
    <p className="ad-error" role="alert">
      {error}
    </p>
  );
  if (result)
    return (
      <Panel
        title={result.title}
        note={`${count(result.sessions.length, 'usher')} assigned. They start from “Attendance usher task” in their menu.`}
        actions={
          <Button kind="danger" busy={busy} onClick={end}>
            End attendance
          </Button>
        }
      >
        {problem}
        <ul className="ad-lines">
          {result.sessions.map(session => (
            <li key={session.assignedMemberEmail}>
              <div>
                <strong>{session.assignedMemberEmail}</strong>
                <span>Faculty Advisor: {session.assignedSupervisorEmail}</span>
              </div>
            </li>
          ))}
        </ul>
      </Panel>
    );
  return (
    <Loaded sources={[events]}>
      {list => {
        if (!list.length)
          return (
            <Empty
              icon="calendarCheck"
              title="No MIU event takes attendance today"
              action={
                <Button kind="primary" icon="megaphone" href="/admin/publishing">
                  Publish an event
                </Button>
              }
            >
              Assigned on the event day.
            </Empty>
          );
        const eventId = chosen || (list.length === 1 ? String(list[0].attendanceId) : ''),
          event = list.find(item => String(item.attendanceId) === eventId);
        const submit = submitted =>
          save(async () => {
            if (!event) throw new Error('Choose an event.');
            const answer = await send('POST', '/api/club/attendance-sessions', {
              clubId: 0,
              itemType: 'event',
              eventRequestId: Number(eventId),
              assignments: teamAssignments(teams)
            });
            setResult({ eventId: Number(eventId), title: event.title || 'MIU event', sessions: answer.sessions || [] });
            toast('Teams assigned');
          }, submitted);
        return (
          <Panel title="Assign teams for today" note="One team for each entrance.">
            <form className="ad-form" autoComplete="off" onSubmit={submit}>
              <Field
                wide
                label="Event"
                hint={
                  event && `${event.attendanceAudience === 'members' ? 'Club members only' : 'All students'}, ${event.location || 'MIU'}`
                }
              >
                <select value={eventId} required onChange={change => setChosen(change.target.value)}>
                  <option value="">Choose an event</option>
                  {list.map(item => (
                    <option key={item.attendanceId} value={String(item.attendanceId)}>
                      {item.title || 'MIU event'}
                    </option>
                  ))}
                </select>
              </Field>
              <ol className="ad-questions is-wide">
                {teams.map((team, index) => (
                  <li key={team.id}>
                    <header>
                      <strong>Team {index + 1}</strong>
                      {teams.length > 1 && (
                        <Button
                          kind="quiet"
                          small
                          icon="trash"
                          aria-label={`Remove team ${index + 1}`}
                          title="Remove"
                          onClick={() => setTeams(teams.filter(item => item !== team))}
                        />
                      )}
                    </header>
                    <Field label="Faculty Advisor (approves)">
                      <MiuEmail
                        pattern={undefined}
                        title={undefined}
                        value={team.supervisor}
                        list={advisors}
                        onChange={change => edit(team.id, { supervisor: change.target.value })}
                      />
                    </Field>
                    {team.ushers.map((usher, position) => (
                      <Field key={position} label={position ? `Usher ${position + 1}` : 'Usher (scans)'}>
                        <MiuEmail
                          pattern={undefined}
                          title={undefined}
                          value={usher}
                          list={[...names]}
                          onChange={change =>
                            edit(team.id, { ushers: team.ushers.map((item, at) => (at === position ? change.target.value : item)) })
                          }
                        />
                      </Field>
                    ))}
                    <div className="ad-form-actions">
                      {team.ushers.length > 1 && (
                        <Button small onClick={() => edit(team.id, { ushers: team.ushers.slice(0, -1) })}>
                          Remove last usher
                        </Button>
                      )}
                      <Button small icon="plus" disabled={full} onClick={() => edit(team.id, { ushers: [...team.ushers, ''] })}>
                        Add usher
                      </Button>
                    </div>
                  </li>
                ))}
              </ol>
              {problem}
              <div className="ad-form-actions">
                <Button icon="plus" disabled={full} onClick={() => setTeams([...teams, newTeam()])}>
                  Add team
                </Button>
                <Button kind="primary" type="submit" busy={busy}>
                  Assign teams
                </Button>
              </div>
            </form>
          </Panel>
        );
      }}
    </Loaded>
  );
}

/* ---------- Students ---------- */
const STUDENTS = '/api/report-downloads/student-attendance',
  year = new Date().getFullYear();
export function Students() {
  const [address, setAddress] = useAddress({ period: '', student: '' }),
    query = address.period ? `?year=${encodeURIComponent(address.period)}` : '';
  const source = useData(STUDENTS + query, 'student-attendance');
  const open = student => setAddress({ student: student.email });
  return (
    <>
      <PageActions>
        <Button icon="download" href={`${STUDENTS}.xlsx${query}`} download>
          Download Excel
        </Button>
      </PageActions>
      <Loaded sources={[source]}>
        {({ students, totals }) => {
          const most = Math.max(1, ...students.map(student => student.attended)),
            chosen = students.find(student => student.email === address.student);
          return (
            <>
              <Stats
                items={[
                  { icon: 'cap', label: 'Students', value: number(totals.students) },
                  { icon: 'check', label: 'Check-ins', value: number(totals.checkIns) },
                  { icon: 'calendar', label: 'Events', value: number(totals.events) },
                  { icon: 'trend', label: 'Events per student', value: totals.average }
                ]}
              />
              <DataList
                rows={students}
                getKey={student => student.email}
                noun={['student']}
                searchLabel="Search students, IDs or clubs"
                search={student => [student.name, student.email, student.account, student.universityId, student.major, student.clubs]}
                sort="-attended"
                onOpen={open}
                columns={[
                  {
                    key: 'name',
                    label: 'Student',
                    sort: student => student.name,
                    cell: student => <RowTitle avatar title={student.name} note={student.account} onClick={() => open(student)} />
                  },
                  { key: 'major', label: 'Major', sort: student => student.major, cell: student => student.major },
                  {
                    key: 'attended',
                    label: 'Events attended',
                    sort: student => student.attended,
                    cell: student => <Meter value={student.attended} max={most} label={number(student.attended)} />
                  },
                  {
                    key: 'last',
                    label: 'Last event',
                    sort: student => student.lastDate,
                    cell: student => shortDate(eventDay(student.lastDate)) || student.lastDate
                  }
                ]}
                filters={[
                  {
                    key: 'year',
                    label: 'Enrolled',
                    all: 'Any enrollment year',
                    options: [...new Set(students.map(student => student.enrollmentYear).filter(Boolean))]
                      .sort()
                      .reverse()
                      .map(value => ({ value: String(value), label: `Enrolled ${value}` })),
                    test: (student, value) => String(student.enrollmentYear) === value
                  }
                ]}
                tools={
                  <select aria-label="Events in" value={address.period} onChange={event => setAddress({ period: event.target.value })}>
                    <option value="">Events of all years</option>
                    <option value={year}>Events in {year}</option>
                    <option value={year - 1}>Events in {year - 1}</option>
                  </select>
                }
                empty={
                  <Empty icon="cap" title="Nobody checked in yet">
                    No check-ins yet.
                  </Empty>
                }
              />
              {chosen && (
                <Dialog side title={chosen.name} note={chosen.account} onClose={() => setAddress({ student: '' })}>
                  <Details
                    items={[
                      ['MIU ID', chosen.universityId],
                      ['Major', chosen.major],
                      ['Enrolled', chosen.enrollmentYear],
                      ['Clubs', chosen.clubs.join(', ')],
                      ['Approved', chosen.approved],
                      ['Waiting for review', chosen.waiting]
                    ]}
                  />
                  <div className="ad-section-head is-spaced">
                    <h2>{count(chosen.attended, 'event')}</h2>
                  </div>
                  <ul className="ad-lines">
                    {chosen.events.map((event, index) => (
                      <li key={index}>
                        <div>
                          <strong>{event.title}</strong>
                          <span>
                            {[event.club, shortDate(eventDay(event.date)) || event.date || 'No date', event.role]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </div>
                        <Status tone={event.status === 'Approved' ? 'good' : 'warn'}>{event.status}</Status>
                      </li>
                    ))}
                  </ul>
                </Dialog>
              )}
            </>
          );
        }}
      </Loaded>
    </>
  );
}

/* ---------- Downloads ---------- */
const AUDIENCES = [
  { value: 'members', label: 'Club members' },
  { value: 'all_students', label: 'Open events' }
];
export function Downloads() {
  const [address, setAddress] = useAddress({ audience: 'members' }),
    audience = address.audience === 'all_students' ? 'all_students' : 'members';
  const clubs = useData('/api/report-downloads/clubs', 'reports'),
    source = useData(`/api/report-downloads/events?clubId=all&audience=${audience}&period=all`, 'reports'),
    { busy, error, save } = useSave();
  const sheet = (event, kind) =>
    save(async () => {
      const empty = await download(
        '/event-sheet.xlsx?' + new URLSearchParams({ clubId: event.clubId, audience, period: 'all', eventKey: event.key, sheet: kind })
      );
      toast(empty ? `${event.title}: the sheet is empty, nobody is recorded yet` : `${event.title}: downloaded`);
    });
  return (
    <>
      <Loaded sources={[clubs]}>{data => <EventReports clubs={data.clubs} />}</Loaded>
      <div className="ad-section-head">
        <h2>Attendance sheets</h2>
        <Segmented label="Attendance of" value={audience} options={AUDIENCES} onChange={value => setAddress({ audience: value })} />
      </div>
      {error && (
        <p className="ad-error" role="alert">
          {error}
        </p>
      )}
      <Loaded sources={[source]}>
        {({ events }) => (
          <DataList
            rows={events.map(event => ({ ...event, id: `${event.clubId}:${event.key}`, day: eventDay(event.date) }))}
            noun={['event']}
            searchLabel="Search events or clubs"
            search={event => [event.title, event.clubName, event.date]}
            sort="-date"
            columns={[
              {
                key: 'title',
                label: 'Event',
                sort: event => event.title,
                cell: event => <RowTitle title={event.title} note={event.clubName + (event.itemType === 'booth' ? ', booth' : '')} />
              },
              {
                key: 'date',
                label: 'Date',
                sort: event => event.day?.getTime() || 0,
                cell: event => shortDate(event.day) || event.date || 'No date'
              },
              {
                key: 'checked',
                label: 'Checked in',
                align: 'right',
                sort: event => event.verifiedCount || 0,
                cell: event => number(event.verifiedCount)
              },
              {
                key: 'sheet',
                label: '',
                align: 'right',
                cell: event => (
                  <Button
                    small
                    icon="download"
                    disabled={busy}
                    aria-label={`Download the attendance of ${event.title}`}
                    onClick={() => sheet(event, 'verified')}
                  >
                    Attendance
                  </Button>
                )
              }
            ]}
            filters={[
              {
                key: 'club',
                label: 'Club',
                all: 'All clubs',
                options: [...new Map(events.map(event => [String(event.clubId), event.clubName]))]
                  .map(([value, label]) => ({ value, label }))
                  .sort((a, b) => a.label.localeCompare(b.label)),
                test: (event, value) => String(event.clubId) === value
              },
              {
                key: 'year',
                label: 'Year',
                all: 'All years',
                options: [...new Set(events.map(event => String(event.date || '').slice(0, 4)).filter(value => /^\d{4}$/.test(value)))]
                  .sort()
                  .reverse()
                  .map(value => ({ value, label: value })),
                test: (event, value) => String(event.date).startsWith(value)
              }
            ]}
            actions={
              audience === 'members'
                ? event => (
                    <Menu
                      label={`More for ${event.title}`}
                      items={[{ label: 'Download registrations', icon: 'ticket', onClick: () => sheet(event, 'registered') }]}
                    />
                  )
                : undefined
            }
            empty={<Empty icon="calendarCheck" title="No published events yet" />}
          />
        )}
      </Loaded>
    </>
  );
}
function EventReports({ clubs }) {
  const [period, setPeriod] = useState(String(year)),
    { busy, error, save } = useSave();
  const submit = event =>
    save(async form => {
      const { clubId, start, end } = Object.fromEntries(new FormData(form));
      if (period === 'range' && start > end) throw new Error('The first day is after the last one.');
      await download('/reports.xlsx?' + new URLSearchParams(period === 'range' ? { clubId, start, end } : { clubId, year: period }));
      toast('Event reports downloaded');
    }, event);
  return (
    <Panel title="Event reports">
      <form className="ad-form is-inline" onSubmit={submit}>
        <Field label="Club">
          <select name="clubId">
            {clubs.length > 1 && <option value="all">All clubs</option>}
            {clubs.map(club => (
              <option key={club.id} value={club.id}>
                {club.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Period">
          <select value={period} onChange={event => setPeriod(event.target.value)}>
            {[year, year - 1, year - 2].map(value => (
              <option key={value} value={String(value)}>
                {value}
              </option>
            ))}
            <option value="range">Choose dates</option>
          </select>
        </Field>
        {period === 'range' && (
          <>
            <Field label="From">
              <input name="start" type="date" required />
            </Field>
            <Field label="To">
              <input name="end" type="date" required />
            </Field>
          </>
        )}
        <Button kind="primary" type="submit" icon="download" busy={busy} disabled={!clubs.length}>
          Download Excel
        </Button>
        {error && (
          <p className="ad-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </Panel>
  );
}
