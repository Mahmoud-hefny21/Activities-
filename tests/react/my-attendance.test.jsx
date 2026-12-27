import { act, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import { MyAttendance, loadMyAttendance } from '../../client/components/attendance/my-attendance.jsx';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('My Events & QR: only what is still to come, the nearest first, counts and signed-out feedback', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2035-06-03T22:30:00Z'));
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  render(<MyAttendance />);
  const list = container.querySelector('#studentMyAttendanceList');
  const item = { title: 'Upcoming', date: '2035-06-04', time: '09:00', source: 'club', clubId: 8, eventIndex: 0, eventRequestId: 9 };
  const data = {
    registered: [
      { ...item, title: 'Later', date: '2035-06-09' },
      item,
      { ...item, title: 'Past', date: '2035-06-03' },
      { ...item, title: 'Ended today', checkIn: { state: 'closed' } },
      { ...item, title: 'Inside', attendance: { verified: true, attendedAt: '2035-06-04T07:00:00Z', checkoutStatus: 'open' } },
      { ...item, title: 'Left', attendance: { verified: true, checkoutStatus: 'checked_out' } },
      { ...item, title: 'Added', attendance: { verified: true, checkoutStatus: 'added' } }
    ],
    verifiedCount: 2
  };
  const fetch = vi
    .fn()
    .mockResolvedValueOnce({ ok: true, json: async () => data })
    .mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({}) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({}) });
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('formatSiteTime', () => '9:00 AM');

  expect(list.textContent).toContain('Loading your events');
  await act(() => Promise.all([loadMyAttendance(), loadMyAttendance()]));
  expect(fetch).toHaveBeenCalledTimes(1);
  expect([...list.querySelectorAll('.student-attendance-card strong')].map(title => title.textContent)).toEqual([
    'Upcoming',
    'Inside',
    'Later'
  ]);
  // One button per event: Check in, then Check out instead.
  expect([...list.querySelectorAll('a')].map(link => link.textContent)).toEqual(['Check in', 'Check out', 'Check in']);
  expect(list.querySelector('a').getAttribute('href')).toBe('/pages/attendance-qr.html?source=club&clubId=8&eventIndex=0&eventRequestId=9');
  expect(container.querySelector('#studentSidebarEventCount').textContent).toBe('3');
  expect(container.querySelector('#studentProfileCheckInCount').textContent).toBe('2');
  await act(async () => {
    window.dispatchEvent(new CustomEvent('dashboard:refresh'));
  });
  expect(list.querySelector('.student-attendance-signin a').getAttribute('href')).toBe('/pages/applicant-login.html');
  expect(container.querySelector('#studentSidebarEventCount').textContent).toBe('3');

  await act(() => loadMyAttendance());
  expect(list.textContent).toContain('No upcoming events.');
  expect(container.querySelector('#studentSidebarEventCount').textContent).toBe('0');
  expect(fetch.mock.calls).toEqual(
    Array.from({ length: 3 }, () => ['/api/reverse-attendance/my-attendance', { cache: 'no-store', credentials: 'same-origin' }])
  );
});
