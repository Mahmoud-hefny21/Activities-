import { afterEach, expect, test } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

afterEach(cleanup);

test('usher page accepts the task, then offers Take my attendance (self only) and the scanner', async () => {
  const task = {
    eventTitle: 'MIU event',
    eventDate: 'today',
    accepted: false,
    attendanceAsUsher: false,
    profile: { name: 'Verified Student', universityId: '2024/00012', major: 'Engineering' }
  };
  const calls = [];
  const api = async (url, options = {}) => {
    calls.push({ url, ...options });
    if (url.endsWith('/accept')) {
      task.accepted = true;
      return { accepted: true };
    }
    if (url.endsWith('/check-in')) {
      task.attendanceAsUsher = true;
      return { savedToDatabase: true, message: 'Recorded as an usher.' };
    }
    return { task: { ...task } };
  };
  window.MiuUI = { createJsonClient: () => api };
  const { App: MyAttendanceTask } = await import('../../client/views/pages/my-attendance-task.jsx');
  await act(async () => {
    render(<MyAttendanceTask />);
  });

  const form = document.getElementById('usherSelfCheckinForm');
  expect(form.hidden).toBe(true);
  await act(async () => {
    fireEvent.click(screen.getByText('Accept task'));
  });
  expect(form.hidden).toBe(false);
  expect(document.getElementById('usherUniversityId').value).toBe('2024/00012');
  expect(document.getElementById('openUsherQr').textContent).toBe('Open attendance scanner');
  const take = document.getElementById('recordUsherAttendance');
  expect(take.textContent).toBe('Take my attendance');
  // A complete verified profile needs no typing: the detail fields stay hidden.
  expect(document.getElementById('usherName').hidden).toBe(true);
  expect(calls.some(call => call.url.endsWith('/check-in'))).toBe(false);

  await act(async () => {
    fireEvent.submit(form);
  });
  expect(calls.filter(call => call.url.endsWith('/check-in')).length).toBe(1);
  expect(take.textContent).toBe('Attendance recorded ✓');
  expect(take.disabled).toBe(true);
});
