import { act, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import { MyAttendance, loadMyAttendance } from '../../client/components/attendance/my-attendance.jsx';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('My Attendance preserves QR eligibility, verified history, counts and signed-out feedback', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2035-06-03T22:30:00Z'));
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  render(<MyAttendance />);
  const list = container.querySelector('#studentMyAttendanceList');
  const history = container.querySelector('#studentAttendanceHistory');
  const item = { title: 'Upcoming', date: '2035-06-04', time: '09:00', source: 'club', clubId: 8, eventIndex: 0, eventRequestId: 9 };
  const data = {
    registered: [item, { ...item, title: 'Past', date: '2035-06-03' }, { ...item, title: 'Checked in', attendance: { verified: true } }, { ...item, title: 'Checked out', attendance: { verified: true, attendedAt: '2035-06-04T07:00:00Z', checkedOutAt: '2035-06-04T09:15:00Z', timeStayed: '2 h 15 min' } }],
    history: [{ ...item, title: 'History', attendance: { verified: true, attendedAt: '2035-06-01', checkoutStatus: 'not_checked_out' } }],
    verifiedCount: 2
  };
  const fetch = vi.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => data })
    .mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({}) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({}) });
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('formatSiteTime', () => '9:00 AM');

  expect(list.textContent).toContain('Loading your attendance');
  await act(() => Promise.all([loadMyAttendance(), loadMyAttendance()]));
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(list.querySelectorAll('.student-attendance-card')).toHaveLength(4);
  // Checked in but not out: the same QR stays available for check-out; checked out: no QR.
  expect([...list.querySelectorAll('a')].map(link => link.textContent)).toEqual(['Show my QR', 'Show my QR to check out']);
  expect(list.querySelector('a').getAttribute('href')).toBe('/pages/attendance-qr.html?source=club&clubId=8&eventIndex=0&eventRequestId=9');
  expect(list.querySelectorAll('.student-attendance-card')[3].textContent).toContain('Checked out');
  expect(list.querySelectorAll('.student-attendance-card')[3].textContent).toContain('stayed 2 h 15 min');
  // Check-out time over without a check-out: marked on the card.
  expect(history.querySelector('.is-verified').textContent).toContain('Not checked out');
  expect(history.querySelector('.is-verified').textContent).toContain('1 Jun 2035');
  expect(history.previousElementSibling.hidden).toBe(false);
  expect(container.querySelector('#studentSidebarVerifiedCount').textContent).toBe('2');
  expect(container.querySelector('#studentProfileEventCount').textContent).toBe('4');
  await act(async () => { window.dispatchEvent(new CustomEvent('dashboard:refresh')); });
  expect(list.querySelector('.student-attendance-signin a').getAttribute('href')).toBe('/pages/applicant-login.html');
  expect(history.childElementCount).toBe(0);
  expect(history.previousElementSibling.hidden).toBe(true);
  expect(container.querySelector('#studentSidebarVerifiedCount').textContent).toBe('2');

  await act(() => loadMyAttendance());
  expect(list.textContent).toContain('No registered events yet.');
  expect(history.textContent).toContain('No other verified check-ins yet.');
  expect(container.querySelector('#studentSidebarVerifiedCount').textContent).toBe('0');
  expect(fetch.mock.calls).toEqual(Array.from({ length: 3 }, () => ['/api/reverse-attendance/my-attendance', { cache: 'no-store', credentials: 'same-origin' }]));
});
