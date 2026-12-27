// Booth QR page (/attendance): "Attend" checks in, "Check out" closes the same student's check-in.
import { afterEach, expect, test, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { App } from '../../client/views/attendance.jsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('the Check out button posts a check-out, not a new check-in, and shows the time stayed', async () => {
  const token = 'a'.repeat(44);
  window.history.replaceState(null, '', `/attendance?token=${token}&code=123`);
  const calls = [];
  const api = vi.fn(async (url, options = {}) => {
    calls.push([url, options]);
    if (url.includes('/api/student-auth/session')) return { name: 'Student', email: 'student@miuegypt.edu.eg' };
    if (options.method === 'POST') return { savedToDatabase: true, message: 'You checked out. Time at the event: 1 h 5 min.' };
    return { itemType: 'booth', eventTitle: 'Robotics booth', clubName: 'IEEE', eventDate: '2099-01-01', eventTime: '' };
  });
  vi.stubGlobal('MiuUI', { createJsonClient: () => api });
  vi.stubGlobal('formatSiteTime', value => value);
  await act(async () => {
    render(
      <main>
        <App />
      </main>
    );
  });
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0));
  });

  const checkout = document.getElementById('attendanceCheckoutButton');
  expect(checkout.textContent).toBe('Check out');
  expect(document.getElementById('attendanceCheckinForm').className).not.toContain('hidden');
  await act(async () => {
    checkout.click();
  });

  const [url, options] = calls.find(([, call]) => call.method === 'POST');
  expect(url).toBe(`/api/attendance/${token}`);
  expect(JSON.parse(options.body)).toEqual({ action: 'checkout' });
  expect(document.getElementById('attendanceCheckinFeedback').textContent).toBe('You checked out. Time at the event: 1 h 5 min.');
});
