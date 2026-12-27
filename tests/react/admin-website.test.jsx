import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Homepage, WebsiteContent } from '../../client/components/admin/admin-website.jsx';
import { closeAdmin, openAdmin, settle, text } from './admin-page.jsx';

const clubs = () => [
  {
    id: 7,
    name: 'Tuners',
    posts: [{ title: 'New album' }],
    booths: [],
    sponsors: [],
    events: [
      { title: 'Winter Show & Tell', date: 'Fri 9 Jan', time: '18:00', location: 'Hall', description: 'Songs' },
      { title: 'Jam', date: '2026-02-01' }
    ]
  }
];
const university = [{ id: 4, type: 'event', title: 'Open day', date: '2027-01-10', publishAt: '2027-01-01T09:00:00Z' }];
const content = {
  '/api/admin/dashboard-content-clubs': clubs(),
  '/api/admin/university-content': university,
  'PUT /api/admin/published-content/': {},
  'DELETE /api/admin/published-content/': {},
  'DELETE /api/admin/university-content/': {}
};
const dialog = () => document.querySelector('dialog.ad-dialog');
const press = async (scope, name) => {
  await act(async () => fireEvent.click(within(scope).getByRole('button', { name })));
  await settle();
};
const submit = async form => {
  await act(async () => fireEvent.submit(form));
  await settle();
};
beforeEach(() => vi.stubGlobal('FeedMedia', { isVideo: () => false, poster: url => url }));
afterEach(closeAdmin);

it("previews what visitors see: the website's own headline while the default title is saved", async () => {
  const { host, writes } = await openAdmin(
    'homepage',
    {
      '/api/admin/homepage': { title: 'University Clubs', subtitle: 'Explore all clubs and apply to the ones that match your interests.' },
      'PUT /api/admin/homepage': { saved: true }
    },
    <Homepage />
  );
  const preview = host.querySelector('.is-preview');
  expect(text(preview)).toContain('Find Your People. Find Your Place.');
  expect(text(preview)).toContain('More than a university.');
  fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: ' Hello <b> ' } });
  expect(text(preview.querySelector('h3'))).toBe('Hello <b>');
  await submit(host.querySelector('form'));
  expect(writes()[0]).toMatchObject({ method: 'PUT', url: '/api/admin/homepage', body: { title: 'Hello <b>' } });
});

it('sends only what was typed, so a date the date box cannot show is kept', async () => {
  const { writes } = await openAdmin('website-content', content, <WebsiteContent />);
  await press(document.body, 'Winter Show & Tell');
  expect(text(dialog())).toContain('Saved as “Fri 9 Jan”');
  fireEvent.change(within(dialog()).getByLabelText('Place'), { target: { value: 'Theatre' } });
  await submit(dialog().querySelector('form'));
  expect(writes()).toEqual([
    { method: 'PUT', url: '/api/admin/published-content/7/events/0', body: { location: 'Theatre', expectedTitle: 'Winter Show & Tell' } }
  ]);
  expect(dialog()).toBeNull();
  await press(document.body, 'Jam');
  await submit(dialog().querySelector('form'));
  expect(writes()).toHaveLength(1);
  expect(dialog()).toBeNull();
});

it('keeps the opened item when a live update puts another one in its place', async () => {
  const answers = { ...content },
    { writes } = await openAdmin('website-content', answers, <WebsiteContent />);
  await press(document.body, 'Winter Show & Tell');
  const [club] = clubs();
  answers['/api/admin/dashboard-content-clubs'] = [{ ...club, events: [club.events[1]] }];
  await act(async () => window.dispatchEvent(new Event('admin:reload')));
  await settle();
  expect(text(dialog().querySelector('h2'))).toBe('Winter Show & Tell');
  fireEvent.change(within(dialog()).getByLabelText('Place'), { target: { value: 'Theatre' } });
  await submit(dialog().querySelector('form'));
  expect(writes()[0].body.expectedTitle).toBe('Winter Show & Tell');
});

it('deletes the last items first and names each one in the address', async () => {
  const { writes } = await openAdmin('website-content', content, <WebsiteContent />);
  fireEvent.click(screen.getByLabelText('Select Winter Show & Tell'));
  fireEvent.click(screen.getByLabelText('Select Jam'));
  fireEvent.click(screen.getByLabelText('Select Open day'));
  expect(text(screen.getByLabelText('Select Open day').closest('tr'))).toContain('Scheduled for');
  await press(document.querySelector('.ad-bulk'), 'Delete');
  expect(window.miuConfirmAction.mock.calls.at(-1)[0]).toMatchObject({ title: 'Delete 3 items?', danger: true });
  expect(
    writes()
      .map(call => call.url)
      .sort()
  ).toEqual([
    '/api/admin/published-content/7/events/0?expectedTitle=Winter%20Show%20%26%20Tell',
    '/api/admin/published-content/7/events/1?expectedTitle=Jam',
    '/api/admin/university-content/4'
  ]);
  const club = writes()
    .map(call => call.url)
    .filter(url => url.includes('/events/'));
  expect(club[0]).toContain('/events/1');
});
