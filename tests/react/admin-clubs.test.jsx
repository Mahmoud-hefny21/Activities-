import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ArchivedClubs, ClubOrder, Clubs, setClubStatus } from '../../client/components/admin/admin-clubs.jsx';
import { Committees } from '../../client/components/admin/admin-committees.jsx';
import { Questions } from '../../client/components/admin/admin-questions.jsx';
import { closeAdmin, openAdmin, settle, text } from './admin-page.jsx';

const club = (id, name, more = {}) => ({
  id,
  name,
  category: 'Media',
  committee: 'Media',
  tagline: 'Tagline',
  image: '',
  status: 'open',
  pinned: false,
  sortOrder: id,
  members: 5,
  applicants: 0,
  applicationFields: [],
  ...more
});
const clubs = [club(1, 'Tuners'), club(2, 'Rawi', { status: 'closed' }), club(3, 'ACPC', { pinned: true })];
const details = {
  id: 1,
  name: 'Tuners',
  category: 'Media',
  committee: 'Media',
  tagline: 'Tagline',
  description: 'About',
  status: 'open',
  pinned: false,
  imageFit: 'contain',
  members: 5,
  seats: 0,
  applicants: 0,
  requirements: 'Be kind',
  applicationIntro: 'Hi',
  applicationFields: []
};
const staff = { accounts: [{ email: 'lead@miuegypt.edu.eg', assignments: [{ role: 'president', clubId: 1, assignedClubIds: [1] }] }] };
const answers = {
  '/api/clubs?media=links': clubs,
  '/api/admin/staff-accounts': staff,
  '/api/admin/dashboard-clubs/1': details,
  '/api/admin/dashboard-clubs/2': { ...details, id: 2, name: 'Rawi', status: 'closed' },
  'PATCH /api/admin/clubs/': {},
  'POST /api/admin/clubs': { id: 9, name: 'New Club' },
  '/api/admin/clubs/archived': [club(7, 'Old Club', { archivedAt: '2026-01-01' })],
  'PUT /api/admin/clubs/order': {},
  '/api/admin/clubs/1/committee-availability': [
    { committee: 'PR', status: 'open' },
    { committee: 'HR', status: 'open' }
  ],
  '/api/admin/clubs/2/committee-availability': [],
  '/api/admin/clubs/3/committee-availability': [{ committee: 'PR', status: 'full' }],
  'PUT /api/admin/clubs/': {}
};
const row = name => screen.getByRole('button', { name }).closest('tr');
const type = (label, value) => fireEvent.input(screen.getByLabelText(new RegExp('^' + label)), { target: { value } });
const dialog = () => document.querySelector('dialog.ad-dialog');
afterEach(closeAdmin);

it('lists clubs in home page order and shows who is missing', async () => {
  const { host } = await openAdmin('clubs', answers, <Clubs />);
  expect([...host.querySelectorAll('.ad-row-name')].map(text)).toEqual(['ACPC', 'Tuners', 'Rawi']);
  expect(text(row('Tuners'))).toContain('lead');
  expect(within(row('Rawi')).getByText('Add a President').getAttribute('href')).toBe('/admin/club-leaders?email=new&club=2&role=president');
});

it('changes one status without losing the other details, and asks before it opens a club', async () => {
  const { writes } = await openAdmin('clubs', answers, <Clubs />);
  await act(async () => fireEvent.change(screen.getByLabelText('Registration of Tuners'), { target: { value: 'full' } }));
  await settle();
  expect(writes()[0]).toMatchObject({
    method: 'PATCH',
    url: '/api/admin/clubs/1',
    body: { status: 'full', requirements: 'Be kind', applicationIntro: 'Hi', description: 'About' }
  });
  expect(writes()[0].body).not.toHaveProperty('members');
  expect(window.miuConfirmAction).not.toHaveBeenCalled();
  window.miuConfirmAction.mockResolvedValueOnce(false);
  await act(async () => fireEvent.change(screen.getByLabelText('Registration of Rawi'), { target: { value: 'open' } }));
  await settle();
  expect(window.miuConfirmAction.mock.calls[0][0].message).toMatch(/gets a notification/);
  expect(writes()).toHaveLength(1);
});

it('archives with an undo, and restores from the archive', async () => {
  const { writes } = await openAdmin('clubs', answers, <Clubs />);
  await act(async () => fireEvent.click(within(row('Tuners')).getByText('Archive', { selector: 'span' })));
  await settle();
  expect(writes()[0].url).toBe('/api/admin/clubs/1/archive');
  await act(async () => window.showSavedToast.mock.calls.at(-1)[0].onUndo());
  expect(writes()[1].url).toBe('/api/admin/clubs/1/restore');
  closeAdmin();
  const archive = await openAdmin('archives', answers, <ArchivedClubs />);
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Restore' })));
  await settle();
  expect(archive.writes()[0].url).toBe('/api/admin/clubs/7/restore');
});

it('edits a club, keeps edits when a question is cancelled, and refuses a name that exists', async () => {
  history.replaceState(null, '', '/admin/clubs?club=2');
  const { writes } = await openAdmin('clubs', answers, <Clubs />);
  const form = document.getElementById('clubEditorForm');
  type('Tagline', 'Better');
  form.dataset.miuDirty = 'true';
  fireEvent.change(form.elements.status, { target: { value: 'open' } });
  window.miuConfirmAction.mockResolvedValueOnce(false);
  await act(async () => fireEvent.submit(form));
  await settle();
  expect(writes()).toHaveLength(0);
  expect(form.dataset.miuDirty).toBe('true');
  await act(async () => fireEvent.submit(form));
  await settle();
  expect(writes()[0].body).toMatchObject({ tagline: 'Better', status: 'open', socialLinks: [], pinned: false });
  expect(dialog()).toBeNull();
  closeAdmin();
  history.replaceState(null, '', '/admin/clubs?club=new');
  const added = await openAdmin('clubs', answers, <Clubs />);
  for (const [name, value] of [
    ['Club name', ' old  CLUB '],
    ['Category', 'Media'],
    ['Tagline', 'T'],
    ['About the club', 'A']
  ])
    type(name, value);
  await act(async () => fireEvent.submit(document.getElementById('clubEditorForm')));
  await settle();
  expect(text(screen.getByRole('alert'))).toContain('is in Archived clubs');
  expect(added.writes()).toHaveLength(0);
});

it('asks before Escape throws edits away', async () => {
  history.replaceState(null, '', '/admin/clubs?club=1');
  await openAdmin('clubs', answers, <Clubs />);
  const form = document.getElementById('clubEditorForm');
  form.dataset.miuDirty = 'true';
  const siteCloses = vi.fn();
  document.addEventListener('keydown', siteCloses);
  window.miuConfirmAction.mockResolvedValueOnce(false);
  await act(async () => fireEvent.keyDown(form.elements.name, { key: 'Escape' }));
  expect(dialog()).not.toBeNull();
  expect(siteCloses).not.toHaveBeenCalled();
  await act(async () => fireEvent.keyDown(form.elements.name, { key: 'Escape' }));
  await settle();
  expect(dialog()).toBeNull();
  document.removeEventListener('keydown', siteCloses);
});

it('saves the order of cards after every move, inside its own group', async () => {
  const many = [club(1, 'A'), club(2, 'B'), club(3, 'C', { status: 'closed' })];
  const { writes } = await openAdmin('club-order', { ...answers, '/api/clubs?media=links': many }, <ClubOrder />);
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Move A down' })));
  await settle();
  expect(writes()[0]).toMatchObject({ method: 'PUT', body: { ids: [2, 1, 3] } });
  expect(screen.getByRole('button', { name: 'Move C up' }).disabled).toBe(true);
  await act(async () => fireEvent.change(screen.getByLabelText('Place of A'), { target: { value: '0' } }));
  await settle();
  expect(writes()[1].body.ids).toEqual([1, 2, 3]);
  expect(screen.getByLabelText('Registration of C').value).toBe('closed');
  await act(async () => fireEvent.click(screen.getByRole('button', { name: /^Closed/ })));
  await settle();
  expect(screen.queryByLabelText('Place of A')).toBeNull();
  expect(screen.getByLabelText('Place of C')).not.toBeNull();
});

it('opens several clubs from the last to the first, so they keep their order on the home page', async () => {
  const { writes } = await openAdmin('clubs', { ...answers, '/api/admin/dashboard-clubs/': details }, <Clubs />);
  await act(async () => {
    await setClubStatus([club(4, 'D', { status: 'closed' }), club(5, 'E', { status: 'full' }), club(6, 'F', { status: 'closed' })], 'open');
  });
  expect(writes().map(call => call.url)).toEqual(['/api/admin/clubs/6', '/api/admin/clubs/4', '/api/admin/clubs/5']);
});

it('opens, fills or closes one committee at a time and can undo it', async () => {
  const { host, writes } = await openAdmin('committees', answers, <Committees />);
  expect(text(host.querySelector('.ad-notice'))).toContain('Rawi has no committees yet');
  await act(async () => fireEvent.change(screen.getByLabelText('Registration of HR in Tuners'), { target: { value: 'full' } }));
  await settle();
  expect(writes()[0]).toMatchObject({
    url: '/api/admin/clubs/1/committee-availability',
    body: { committees: [{ committee: 'HR', status: 'full' }] }
  });
  await act(async () => window.showSavedToast.mock.calls.at(-1)[0].onUndo());
  expect(writes()[1].body.committees).toEqual([{ committee: 'HR', status: 'open' }]);
});

it('shows the open committees of a closed club as closed, and keeps their own setting', async () => {
  const both = { ...answers, '/api/admin/clubs/2/committee-availability': [{ committee: 'PR', status: 'open' }] };
  const { host } = await openAdmin('committees', both, <Committees />);
  const pr = screen.getByLabelText('Registration of PR in Rawi');
  expect([pr.dataset.status, pr.value, pr.selectedOptions[0].textContent]).toEqual(['closed', 'open', 'Opens with club']);
  expect(screen.getByLabelText('Registration of HR in Tuners').dataset.status).toBe('open');
  await act(async () => fireEvent.click(within(host.querySelector('.ad-segmented')).getByRole('button', { name: /^Closed/ })));
  await settle();
  expect(screen.queryByLabelText('Registration of HR in Tuners')).toBeNull();
  expect(screen.getByLabelText('Registration of PR in Rawi')).not.toBeNull();
});

it('keeps the committee of every question and checks choices before saving', async () => {
  const fields = [{ key: 'why', label: 'Why us?', type: 'textarea', required: true, options: [], committee: 'PR' }];
  history.replaceState(null, '', '/admin/application-forms?club=1');
  const { writes } = await openAdmin(
    'application-forms',
    { ...answers, '/api/admin/dashboard-clubs/1': { ...details, applicationFields: fields } },
    <Questions />
  );
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add question' })));
  const added = [...document.querySelectorAll('.ad-questions > li')].at(-1);
  fireEvent.change(within(added).getByLabelText('Question'), { target: { value: 'Which year?' } });
  fireEvent.change(within(added).getByLabelText('Answer'), { target: { value: 'select' } });
  await act(async () => fireEvent.submit(document.getElementById('questionsForm')));
  await settle();
  expect(text(screen.getByRole('alert'))).toContain('Question 2 needs 2 to 20 choices');
  fireEvent.change(within(added).getByLabelText(/^Choices/), { target: { value: 'First\n Second \n' } });
  await act(async () => fireEvent.submit(document.getElementById('questionsForm')));
  await settle();
  await waitFor(() => expect(writes()).toHaveLength(1));
  expect(writes()[0].body.applicationFields).toEqual([
    fields[0],
    expect.objectContaining({ label: 'Which year?', type: 'select', options: ['First', 'Second'], required: false, committee: '' })
  ]);
  expect(writes()[0].body.applicationFields[1].key).toMatch(/^[a-z0-9_-]{1,40}$/);
});
