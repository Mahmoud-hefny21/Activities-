import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { Applications } from '../../client/components/admin/admin-applications.jsx';
import { Advisors, Heads, Members, Staff } from '../../client/components/admin/admin-people.jsx';
import { closeAdmin, openAdmin, settle, text } from './admin-page.jsx';

const mail = name => `${name}@miuegypt.edu.eg`;
const clubs = [
  { id: 1, name: 'Tuners', category: 'Music', status: 'open' },
  { id: 2, name: 'Rawi', category: 'Trips', status: 'open' }
];
const applicant = (id, studentName, more = {}) => ({
  id,
  studentName,
  email: mail('s' + id),
  clubId: 1,
  committee: 'PR',
  status: 'pending',
  rating: 0,
  notes: '',
  answers: [],
  createdAt: '2026-12-01T10:00:00Z',
  ...more
});
const applications = [
  applicant(3, 'Salma'),
  applicant(2, 'Omar', { motivation: '<img src=x onerror=alert(1)>', answers: [{ label: 'Year', value: 'Second' }] }),
  applicant(1, 'Nour', { status: 'accepted', clubId: 2 })
];
const rosters = [
  {
    id: 1,
    name: 'Tuners',
    members: [
      { name: 'Hana Ali', email: mail('hana'), committee: 'PR', position: 'Co-Head of PR', memberType: 'senior' },
      { name: 'Adam Said', email: mail('adam'), committee: 'IT', position: 'Member', memberType: 'new', universityId: '2024/00001' }
    ]
  },
  { id: 2, name: 'Rawi', members: [] }
];
const accounts = [
  {
    email: mail('hana'),
    updatedAt: '2026-12-01',
    assignments: [
      { role: 'head', clubId: 1, assignedClubIds: [], committee: 'PR' },
      { role: 'supervisor', clubId: 1, assignedClubIds: [1, 9], committee: '' },
      { role: 'custom_media', clubId: 0, assignedClubIds: [] }
    ]
  },
  {
    email: mail('boss'),
    isGlobalAdmin: true,
    updatedAt: '2026-11-01',
    assignments: [{ role: 'software_development', clubId: 0, assignedClubIds: [] }]
  }
];
const roles = {
  president: 'Club President',
  head: 'Committee Head',
  supervisor: 'Faculty Advisor',
  pr: 'PR',
  software_development: 'Software Development team'
};
const answers = {
  '/api/clubs?media=links': clubs,
  '/api/admin/applications': applications,
  'PATCH /api/admin/applications/': {},
  'DELETE /api/admin/applications/': {},
  '/api/admin/club-members': rosters,
  '/api/admin/club-heads': [{ clubId: 1, clubName: 'Tuners', email: mail('hana'), committee: 'PR' }],
  'PATCH /api/admin/club-heads/': {},
  'POST /api/admin/club-heads': {},
  'DELETE /api/admin/club-heads/': {},
  '/api/admin/clubs/1/committee-availability': [{ committee: 'PR', status: 'open' }],
  '/api/admin/staff-accounts': { accounts, clubs, roles },
  '/api/admin/custom-roles': { roles: [{ key: 'custom_media', name: 'Media team' }] },
  'PUT /api/admin/staff-accounts': body => ({
    email: body.email,
    assignments: body.assignments.map(item => ({ ...item, clubId: item.assignedClubIds[0] || 0 })),
    savedToDatabase: true
  }),
  'DELETE /api/admin/staff-accounts': {},
  '/api/admin/supervisors': { accounts: [{ email: mail('hana'), assignedClubIds: [1] }], clubs },
  'PUT /api/admin/supervisors': { savedToDatabase: true },
  'DELETE /api/admin/supervisors': {}
};
const row = name => screen.getByRole('button', { name }).closest('tr');
const press = async (scope, name) => {
  await act(async () => fireEvent.click(within(scope).getByRole('button', { name })));
  await settle();
};
const type = (label, value) => fireEvent.change(screen.getByLabelText(new RegExp('^' + label)), { target: { value } });
const dialog = () => document.querySelector('dialog.ad-dialog');
const submit = async () => {
  await act(async () => fireEvent.submit(dialog().querySelector('form')));
  await settle();
};
const asked = () => window.miuConfirmAction.mock.calls.at(-1)[0];
afterEach(closeAdmin);

it('decides from the list, after a question that says what happens', async () => {
  const waiting = [];
  const listen = event => waiting.push(event.detail);
  window.addEventListener('admin:pending', listen);
  const { writes } = await openAdmin('applications', answers, <Applications />);
  expect(text(row('Nour'))).toContain('Rawi, PR');
  window.miuConfirmAction.mockResolvedValueOnce(false);
  await press(row('Salma'), 'Accept');
  expect(asked().message).toMatch(/gets a notification/);
  expect(writes()).toHaveLength(0);
  await press(row('Salma'), 'Accept');
  expect(writes()[0]).toMatchObject({ method: 'PATCH', url: '/api/admin/applications/3/status', body: { status: 'accepted' } });
  expect(text(row('Salma'))).toContain('Accepted');
  expect(waiting).toEqual([2, 1]);
  window.removeEventListener('admin:pending', listen);
});

it('reads one application, keeps the notes with the decision and opens the next one', async () => {
  history.replaceState(null, '', '/admin/applications?application=3');
  const { writes } = await openAdmin('applications', answers, <Applications />);
  expect(text(dialog().querySelector('h2'))).toBe('Salma');
  fireEvent.click(screen.getByRole('button', { name: '4 of 5' }));
  type('Interview notes', 'Strong');
  await press(dialog(), 'Reject');
  expect(writes()[0].body).toEqual({ status: 'rejected', rating: 4, notes: 'Strong' });
  expect(text(dialog().querySelector('h2'))).toBe('Omar');
  expect(dialog().querySelector('.ad-text').textContent).toBe('<img src=x onerror=alert(1)>');
  expect(dialog().querySelector('img')).toBeNull();
  await submit();
  expect(writes()[1].body).toEqual({ rating: 0, notes: '' });
  await press(dialog(), 'Delete the application of Omar');
  expect(writes()[2]).toMatchObject({ method: 'DELETE', url: '/api/admin/applications/2' });
  expect(dialog()).toBeNull();
});

it('knows Co-Heads from the rosters and only sends the role when it was chosen', async () => {
  const { writes } = await openAdmin('heads', answers, <Heads />);
  expect(text(row('Hana Ali'))).toContain('Co-Head');
  await press(row('Hana Ali'), 'Hana Ali');
  type('Committee', 'Media');
  await submit();
  expect(writes()[0]).toMatchObject({
    method: 'PATCH',
    url: `/api/admin/club-heads/${encodeURIComponent(mail('hana'))}`,
    body: { clubId: 1, email: mail('hana'), committee: 'Media' }
  });
  expect(writes()[0].body).not.toHaveProperty('title');
  await act(async () => fireEvent.click(within(row('Hana Ali')).getByText('Remove', { selector: 'span' })));
  await settle();
  expect(writes()[1].url).toBe(`/api/admin/club-heads/${encodeURIComponent(mail('hana'))}?clubId=1`);
});

it('adds a head from a link with everything filled in', async () => {
  history.replaceState(null, '', `/admin/heads?email=new&club=1&person=${encodeURIComponent(mail('adam'))}&committee=IT`);
  const { writes } = await openAdmin('heads', answers, <Heads />);
  await submit();
  expect(writes()[0]).toMatchObject({ method: 'POST', body: { clubId: 1, email: mail('adam'), committee: 'IT', title: 'head' } });
  expect(location.search).toBe('?club=1');
});

it('shows every member once per club, with the details in a panel', async () => {
  const { host } = await openAdmin('members', answers, <Members />);
  expect(host.querySelectorAll('tbody tr')).toHaveLength(2);
  expect(host.querySelector('a[href="/admin/clubs?needs=members"]').textContent).toBe('1 club without members');
  expect(document.querySelector('a[href="/api/admin/club-members.xlsx"]')).not.toBeNull();
  await press(row('Adam Said'), 'Adam Said');
  expect(text(dialog())).toContain('2024/00001');
});

it('saves a staff account with every role it had, and leaves custom roles to their own tool', async () => {
  history.replaceState(null, '', `/admin/staff?email=${encodeURIComponent(mail('hana'))}`);
  const { writes } = await openAdmin('staff', answers, <Staff />);
  expect(text(dialog())).toContain('Also has Media team');
  expect(screen.getByRole('checkbox', { name: 'Archived club 9' }).checked).toBe(true);
  await submit();
  expect(writes()[0].body).toEqual({
    email: mail('hana'),
    assignments: [
      { role: 'head', assignedClubIds: [1], committee: 'PR' },
      { role: 'supervisor', assignedClubIds: [1, 9], committee: '' }
    ]
  });
  expect(dialog()).toBeNull();
});

it('adds a role to someone who already has an account instead of replacing the old ones', async () => {
  history.replaceState(null, '', '/admin/staff?email=new&club=2&role=president');
  const { writes } = await openAdmin('staff', answers, <Staff />);
  await act(async () => type('MIU email', mail('hana')));
  expect(text(dialog())).toContain('Hana Ali already has these roles');
  await submit();
  expect(writes()[0].body.assignments.map(item => [item.role, item.assignedClubIds])).toEqual([
    ['head', [1]],
    ['supervisor', [1, 9]],
    ['president', [2]]
  ]);
});

it('lists club leaders apart from staff', async () => {
  const people = {
    ...answers,
    '/api/admin/staff-accounts': {
      ...answers['/api/admin/staff-accounts'],
      accounts: [
        ...accounts,
        { email: mail('adam'), updatedAt: '2026-12-01', assignments: [{ role: 'president', clubId: 2, assignedClubIds: [] }] }
      ]
    }
  };
  const staff = await openAdmin('staff', people, <Staff />);
  expect(text(staff.host.querySelector('tbody'))).not.toContain('Adam Said');
  closeAdmin();
  const leaders = await openAdmin('club-leaders', people, <Staff leaders />);
  expect(text(leaders.host.querySelector('tbody'))).toContain('Adam Said');
  expect([...leaders.host.querySelectorAll('tbody tr')]).toHaveLength(1); // a committee head is in Committee heads only
});

it('protects administrators when accounts are removed together', async () => {
  const { writes } = await openAdmin('staff', answers, <Staff />);
  fireEvent.click(screen.getByLabelText('Select all 2 staff accounts'));
  await press(document.querySelector('.ad-bulk'), 'Remove accounts');
  expect(writes().map(call => call.body)).toEqual([{ email: mail('hana') }]);
});

it('gives a club an advisor in one step and refuses an advisor without clubs', async () => {
  const { writes } = await openAdmin('supervisors', answers, <Advisors />);
  await act(async () => fireEvent.change(screen.getByLabelText('Faculty Advisor of Rawi'), { target: { value: mail('hana') } }));
  await settle();
  expect(writes()[0].body).toEqual({ email: mail('hana'), assignedClubIds: [1, 2] });
  await act(async () => window.showSavedToast.mock.calls.at(-1)[0].onUndo());
  expect(writes()[1].body).toEqual({ email: mail('hana'), assignedClubIds: [1] });
  await press(row('Hana Ali'), 'Hana Ali');
  fireEvent.click(screen.getByRole('checkbox', { name: 'Tuners' }));
  await submit();
  expect(writes()).toHaveLength(2);
  expect(text(dialog().querySelector('.ad-error'))).toBe('Choose at least one club.');
});
