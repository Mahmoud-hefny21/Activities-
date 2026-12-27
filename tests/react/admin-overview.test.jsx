import { afterEach, expect, test } from 'vitest';
import { Overview } from '../../client/components/admin/admin-overview.jsx';
import { closeAdmin, openAdmin, settle, text } from './admin-page.jsx';

afterEach(closeAdmin);
const club = (id, name, more = {}) => ({ id, name, status: 'open', image: '/logo.webp', members: 12, events: [], ...more });
const daysAgo = days => new Date(Date.now() - days * 86400000).toISOString();
const day = shift => {
  const date = new Date();
  date.setDate(date.getDate() + shift);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
};
const complete = {
  accounts: [
    {
      email: 'p@miuegypt.edu.eg',
      assignments: [
        { role: 'president', clubId: 1 },
        { role: 'president', clubId: 2 },
        { role: 'supervisor', clubId: 1, assignedClubIds: [1, 2] }
      ]
    }
  ]
};
const answers = {
  '/api/clubs': [
    club(1, 'Chess', { events: [{ title: 'Chess Day', date: day(2), location: 'Hall A' }] }),
    club(2, 'Drama', { status: 'full' })
  ],
  '/api/admin/applications': [],
  '/api/admin/staff-accounts': complete,
  '/api/university-content': [
    { type: 'event', title: 'Open Day', date: day(1), organization: { name: 'MIU Events' } },
    { type: 'event', title: 'Cancelled', date: day(1), cancelled: true }
  ],
  '/api/admin/security/audit': { logs: [] },
  '/api/report-downloads/student-attendance': { totals: { students: 7 } }
};
const attention = page => [...page.host.querySelectorAll('.ad-attention li')].map(text);

test('names what needs a decision, the oldest wait first', async () => {
  const page = await openAdmin(
    '',
    {
      ...answers,
      '/api/clubs': [club(1, 'Chess'), club(2, 'Drama', { image: '' }), club(3, 'Music', { members: 0 })],
      '/api/admin/applications': [
        { id: 'new', status: 'pending', studentName: 'New Student', clubId: 1, createdAt: daysAgo(1) },
        { id: 'old', status: 'pending', studentName: 'Old Student', clubId: 2, createdAt: daysAgo(6) },
        { id: 'done', status: 'accepted', clubId: 1 }
      ]
    },
    <Overview />
  );
  expect(attention(page)).toEqual([
    '2 applications waiting for a decisionThe oldest has waited 6 days.Review',
    '1 club with no PresidentMusicShow',
    '1 club with no Faculty AdvisorMusicShow',
    '1 club with no membersMusicShow',
    '1 club with no logoDramaShow'
  ]);
  const waiting = [...page.host.querySelectorAll('h2')]
    .find(title => title.textContent === 'Longest waiting applications')
    .closest('section');
  expect([...waiting.querySelectorAll('li strong')].map(text)).toEqual(['Old Student', 'New Student']);
  expect(waiting.querySelector('li a').getAttribute('href')).toBe('/admin/applications?application=old');
});

test('says everything is in order only after every check has finished', async () => {
  let finish;
  const slow = new Promise(resolve => {
    finish = resolve;
  });
  const page = await openAdmin('', { ...answers, '/api/admin/staff-accounts': () => slow }, <Overview />);
  expect(text(page.host)).toContain('Checking the clubs…');
  expect(text(page.host)).not.toContain('All clear');
  finish(complete);
  await settle();
  expect(text(page.host)).toContain('All clear');
});

test('a check that failed is reported instead of hidden', async () => {
  const page = await openAdmin('', { ...answers, '/api/admin/staff-accounts': new Error('The database is busy.') }, <Overview />);
  expect(attention(page)).toEqual(['Clubs without a President or Faculty Advisor could not be checkedThe database is busy.Open staff']);
});

test('counts upcoming club and MIU events, without the cancelled ones, nearest first', async () => {
  const page = await openAdmin('', answers, <Overview />);
  const stats = Object.fromEntries(
    [...page.host.querySelectorAll('.ad-stats > *')].map(item => [text(item.querySelector('span')), text(item.querySelector('strong'))])
  );
  expect(stats).toEqual({
    'Active clubs': '2',
    'Club members': '24',
    Applications: '0',
    'Staff accounts': '1',
    'Upcoming events': '2',
    'Students checked in': '7'
  });
  const events = [...page.host.querySelectorAll('h2')].find(title => title.textContent === 'Upcoming events').closest('section');
  expect([...events.querySelectorAll('.ad-lines strong')].map(text)).toEqual(['Open Day', 'Chess Day']);
});
