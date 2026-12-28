import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Downloads, EventTeams, Students } from '../../client/components/admin/admin-attendance.jsx';
import { closeAdmin, openAdmin, settle, text } from './admin-page.jsx';

const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
const event = (attendanceId, title, more = {}) => ({
  attendanceId,
  key: 'k' + attendanceId,
  clubId: 0,
  clubName: 'MIU events',
  title,
  date: today,
  attendanceEnabled: true,
  ...more
});
const people = { '/api/admin/club-members': [], '/api/admin/staff-accounts': { accounts: [] } };
const press = async name => {
  await act(async () => fireEvent.click(screen.getByRole('button', { name })));
  await settle();
};
const type = (label, value, index = 0) => fireEvent.change(screen.getAllByLabelText(label)[index], { target: { value } });
afterEach(closeAdmin);

it('assigns teams for today only, then ends the attendance after asking', async () => {
  const { host, writes } = await openAdmin(
    'miu-attendance',
    {
      ...people,
      '/api/report-downloads/events': {
        events: [event(5, 'Open Day'), event(6, 'Old', { date: '2020-01-01' }), event(7, 'No QR', { attendanceEnabled: false })]
      },
      'POST /api/club/attendance-sessions': body => ({
        sessions: body.assignments.map(team => ({
          assignedMemberEmail: team.attendanceTakerEmail,
          assignedSupervisorEmail: team.supervisorEmail
        }))
      }),
      'POST /api/miu/attendance-events/5/end': {}
    },
    <EventTeams />
  );
  expect([...host.querySelectorAll('option')].map(text)).toEqual(['Choose an event', 'Open Day']);
  await press('Add usher');
  await press('Add team');
  type(/^Usher/, 'a@miuegypt.edu.eg');
  type(/^Faculty/, 'f@miuegypt.edu.eg');
  type(/^Usher/, 'c@miuegypt.edu.eg', 1);
  type(/^Usher/, 'b@miuegypt.edu.eg', 2);
  type(/^Faculty/, 'g@miuegypt.edu.eg', 1);
  await act(async () => fireEvent.submit(host.querySelector('form')));
  await settle();
  expect(writes()[0].body).toEqual({
    clubId: 0,
    itemType: 'event',
    eventRequestId: 5,
    assignments: [
      { supervisorEmail: 'f@miuegypt.edu.eg', attendanceTakerEmail: 'a@miuegypt.edu.eg' },
      { supervisorEmail: 'f@miuegypt.edu.eg', attendanceTakerEmail: 'c@miuegypt.edu.eg' },
      { supervisorEmail: 'g@miuegypt.edu.eg', attendanceTakerEmail: 'b@miuegypt.edu.eg' }
    ]
  });
  window.miuConfirmAction.mockResolvedValueOnce(false);
  await press('End attendance');
  expect(writes()).toHaveLength(1);
  await press('End attendance');
  expect(writes()[1].url).toBe('/api/miu/attendance-events/5/end');
});

it('says so when no event takes attendance today', async () => {
  const { host } = await openAdmin('miu-attendance', { ...people, '/api/report-downloads/events': { events: [] } }, <EventTeams />);
  expect(text(host)).toContain('No MIU event takes attendance today');
});

it('lists students by events attended and opens one with every event', async () => {
  const student = (name, attended) => ({
    name,
    email: name + '@miuegypt.edu.eg',
    account: name + '@miuegypt.edu.eg',
    major: 'CS',
    enrollmentYear: 2024,
    universityId: '1',
    attended,
    approved: 1,
    waiting: 0,
    clubs: ['Tuners'],
    lastDate: '2026-12-01',
    events: [{ title: 'Jam', club: 'Tuners', date: '2026-12-01', role: '', status: 'Approved' }]
  });
  const { host } = await openAdmin(
    'student-attendance',
    {
      '/api/report-downloads/student-attendance': {
        totals: { students: 2, checkIns: 5, events: 4, average: 2.5 },
        students: [student('Ali', 1), student('Hana', 4)]
      }
    },
    <Students />
  );
  expect([...host.querySelectorAll('tbody tr')].map(row => text(row.querySelector('.ad-row-name')))).toEqual(['Hana', 'Ali']);
  await press('Hana');
  expect(text(document.querySelector('.ad-dialog .ad-lines'))).toContain('Jam');
});

it('offers the registrations sheet for club members only', async () => {
  const answers = {
    '/api/report-downloads/clubs': { clubs: [{ id: 0, name: 'MIU events' }] },
    '/api/report-downloads/events': { events: [event(5, 'Open Day', { verifiedCount: 3 })] }
  };
  const { host, calls } = await openAdmin('reports', answers, <Downloads />);
  expect(text(host)).toContain('Download registrations');
  await press('Open events');
  expect(calls.some(call => call.url.includes('audience=all_students'))).toBe(true);
  expect(text(host)).not.toContain('Download registrations');
});

it('asks for the sheet of one event, and for reports of a year or of chosen days', async () => {
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }));
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  const { host, calls } = await openAdmin(
    'reports',
    {
      '/api/report-downloads/clubs': { clubs: [{ id: 0, name: 'MIU events' }] },
      '/api/report-downloads/events': { events: [event(5, 'Open Day')] },
      '/api/report-downloads/event-sheet.xlsx': {},
      '/api/report-downloads/reports.xlsx': {}
    },
    <Downloads />
  );
  const last = () => {
    const url = new URL(calls.at(-1).url, 'http://x');
    return [url.pathname.split('/').pop(), Object.fromEntries(url.searchParams)];
  };
  await press('Download the attendance of Open Day');
  expect(last()).toEqual(['event-sheet.xlsx', { clubId: '0', audience: 'members', period: 'all', eventKey: 'k5', sheet: 'verified' }]);
  await act(async () => fireEvent.click(screen.getByText('Download registrations')));
  await settle();
  expect(last()[1].sheet).toBe('registered');
  const submit = async () => {
    await act(async () => fireEvent.submit(host.querySelector('form')));
    await settle();
  };
  await submit();
  expect(last()).toEqual(['reports.xlsx', { clubId: '0', year: String(new Date().getFullYear()) }]);
  type('Period', 'range');
  type('From', '2026-03-02');
  type('To', '2026-03-01');
  const before = calls.length;
  await submit();
  expect(calls).toHaveLength(before);
  type('To', '2026-03-05');
  await submit();
  expect(last()[1]).toEqual({ clubId: '0', start: '2026-03-02', end: '2026-03-05' });
  expect(click).toHaveBeenCalledTimes(4);
  click.mockRestore();
});
