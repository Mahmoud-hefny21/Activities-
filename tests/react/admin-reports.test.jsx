import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import {
  ActivityLog,
  ClubFeedback,
  ClubPerformance,
  DataStatus,
  EventPerformance,
  QuizPoints,
  UniversityFeedback,
  Visitors
} from '../../client/components/admin/admin-reports.jsx';
import { closeAdmin, openAdmin, settle, text } from './admin-page.jsx';

const dialog = () => document.querySelector('dialog.ad-dialog');
const row = name => screen.getByText(name).closest('tr');
const press = async name => {
  await act(async () => fireEvent.click(screen.getByRole('button', { name })));
  await settle();
};
afterEach(closeAdmin);

it('weighs the average rating by responses and shows each answer as text', async () => {
  const responses = [
    { value: 5, comment: '<img src=x>', email: 'a@miuegypt.edu.eg', updatedAt: '2026-12-01' },
    { value: 4, comment: '', updatedAt: '2026-12-01' }
  ];
  const { host } = await openAdmin(
    'club-feedback',
    {
      '/api/feedback/results/club': [
        { id: 1, title: 'Tuners', count: 2, average: 4.5, responses, counts: [] },
        { id: 2, title: 'Rawi', count: 0, average: null, responses: [], counts: [] }
      ]
    },
    <ClubFeedback />
  );
  expect(text(host.querySelector('.ad-stats'))).toContain('4.5 of 5');
  expect(text(row('Rawi'))).toContain('No responses yet');
  await press('Tuners');
  expect(text(dialog())).toContain('<img src=x>');
  expect(text(dialog())).toContain('Anonymous student');
  expect(dialog().querySelector('img')).toBeNull();
  await press('Only with a comment');
  expect(text(dialog())).not.toContain('Anonymous student');
});

it('names the leading option of a poll', async () => {
  await openAdmin(
    'university-feedback',
    {
      '/api/feedback/results/university': [
        {
          id: 1,
          title: 'Trip',
          question: 'Where?',
          interaction: 'poll',
          count: 4,
          average: null,
          responses: [],
          counts: [
            { option: 'Luxor', count: 1 },
            { option: 'Siwa', count: 3 }
          ]
        }
      ]
    },
    <UniversityFeedback />
  );
  expect(text(row('Trip'))).toContain('Siwa leads with 75%');
  await press('Trip');
  expect(text(dialog().querySelector('.ad-results'))).toContain('Luxor1 (25%)');
});

it('compares active and archived clubs, and events', async () => {
  await openAdmin(
    'club-analytics',
    {
      '/api/clubs?media=links': [{ id: 1, name: 'Tuners', status: 'open', members: 12 }],
      '/api/admin/clubs/archived': [{ id: 2, name: 'Old club', status: 'open', archivedAt: '2026-01-01' }],
      '/api/admin/applications': [
        { clubId: 1, status: 'accepted' },
        { clubId: 1, status: 'rejected' }
      ],
      '/api/admin/club-views': [{ clubId: 1, views: 1200 }]
    },
    <ClubPerformance />
  );
  expect(text(row('Tuners'))).toMatch(/1,200.*2.*50%.*12.*Open/);
  expect(text(row('Old club'))).toContain('Archived');
  closeAdmin();
  await openAdmin(
    'event-analytics',
    {
      '/api/admin/event-analytics': {
        totals: { views: 9 },
        events: [
          { title: 'Show', clubName: 'Tuners', date: '2020-01-02', views: 9 },
          { title: 'Fair', clubName: 'MIU', date: 'Soon' }
        ]
      }
    },
    <EventPerformance />
  );
  expect(text(row('Show'))).toContain('2 Jan 2020');
  expect(text(row('Fair'))).toContain('Soon');
});

it('ranks quiz points, lists who is online and survives an unavailable security check', async () => {
  await openAdmin(
    'quiz-points',
    {
      '/api/admin/quiz-points': {
        totalSubmissions: 3,
        clubs: [
          { clubId: 1, name: 'Rawi', points: 2 },
          { clubId: 2, name: 'Tuners', points: 8 }
        ]
      }
    },
    <QuizPoints />
  );
  expect([...document.querySelectorAll('tbody tr')].map(item => text(item.cells[1]))).toEqual(['Tuners', 'Rawi']);
  expect(row('Rawi').querySelector('i').style.getPropertyValue('--ad-part')).toBe('25%');
  closeAdmin();
  await openAdmin(
    'analytics',
    {
      '/api/admin/visitor-analytics': {
        activeVisitors: 1,
        activeWindowMinutes: 5,
        uniqueVisitors: 40,
        activePeople: [{ label: 'Guest', deviceCode: 'D-1', lastSeenAt: new Date().toISOString() }]
      }
    },
    <Visitors />
  );
  expect(text(row('Visitor'))).toContain('D-1');
  closeAdmin();
  const { host } = await openAdmin(
    'data',
    {
      '/api/admin/system/data-status': {
        database: { connected: true },
        checkedAt: '2026-12-22',
        sections: [{ title: 'Clubs', count: 48, detail: 'All' }]
      },
      '/api/admin/security/audit': new Error('Security activity is temporarily unavailable.')
    },
    <DataStatus />
  );
  expect(text(host)).toContain('Google sign-in could not be checked right now.');
  expect(text(host)).not.toContain('GOOGLE_CLIENT_ID');
});

it('lists changes first and shows what was sent, never as markup', async () => {
  const log = (action, details, more = {}) => ({
    action,
    actorEmail: 'boss@miuegypt.edu.eg',
    actorRole: 'admin',
    timestamp: '2026-12-01T10:00:00Z',
    details: JSON.stringify(details),
    ...more
  });
  const { calls } = await openAdmin(
    'all-activity-log',
    {
      '/api/admin/custom-roles': { roles: [] },
      '/api/admin/security/audit': {
        logs: [
          log('PUT /api/admin/homepage', { outcome: 'success', changes: [{ field: 'title', value: '<b>Hi</b>' }] }),
          log('POST /api/admin/login', { outcome: 'success' }),
          log('PATCH /api/admin/clubs/3', { outcome: 'denied-or-failed', status: 403 }),
          log(
            'PATCH /api/admin/clubs/4',
            {
              outcome: 'success',
              edits: [{ kind: 'Club', name: 'Rawi', how: 'edited', fields: [{ field: 'Seats', from: 10, to: 25 }, { field: 'Image' }] }]
            },
            { targetName: 'Rawi' }
          ),
          log('PUT /api/admin/x', { outcome: 'success', edits: [] }),
          log('workflow_approve', { revision: 2 }, { id: 7 }),
          log(
            'POST /api/committee/requests/:id/action',
            {
              outcome: 'success',
              own: { id: 7, action: 'workflow_approve' },
              edits: [{ kind: 'Club request', name: 'Trip', how: 'edited', fields: [] }]
            },
            { targetName: 'Trip' }
          )
        ]
      }
    },
    <ActivityLog />
  );
  expect(calls.some(call => call.url === '/api/admin/security/audit?limit=1000')).toBe(true);
  expect(screen.queryByText('Signed in')).toBeNull();
  expect(screen.getAllByText('Not saved: no permission')).toHaveLength(1);
  expect(screen.getAllByText('Approved a request')).toHaveLength(1);
  expect(document.querySelectorAll('tbody tr')).toHaveLength(4);
  await press('Edited the home page text');
  expect(text(within(dialog()).getByText('title').parentElement)).toBe('title<b>Hi</b>');
});
