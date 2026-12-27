// Attendance panels shared by the PR, SSO and Dean dashboards (client/components/attendance/committee-attendance.jsx and
// attendance-approvals.jsx): what committee-attendance.js and attendance-approval-workflow.js did.
import { afterEach, beforeEach, expect, test } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { App, Body } from '../../client/views/dashboards/sso-dashboard.jsx';

let sent, sheets, reviews, lastSheet;
const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const record = (extra = {}) => ({
  clubId: 3,
  clubName: 'Chess',
  itemType: 'event',
  eventRequestId: 4,
  eventTitle: 'Open day',
  eventDate: '2020-01-01',
  name: 'Mo',
  email: 'mo@x.test',
  attendedAt: '2020-01-01T10:00:00Z',
  approvalStatus: 'pending_sso',
  attendanceAudience: 'all_students',
  membershipStatus: 'member',
  memberClubNames: ['Chess'],
  ...extra
});
beforeEach(() => {
  sent = [];
  sheets = [];
  reviews = {
    stage: 'pending_sso',
    reviews: [
      {
        clubId: 3,
        clubName: 'Chess',
        itemType: 'event',
        eventRequestId: 4,
        eventTitle: 'Open day',
        attendanceAudience: 'all_students',
        notes: [{ role: 'pr', action: 'approved', text: 'Fine' }],
        records: [record()]
      }
    ]
  };
  window.MiuUI = {
    plainWords: value => String(value || '').replaceAll('_', ' '),
    attendanceEventRoleLabel: () => 'Attendee',
    openListDialog: (title, subtitle, list) => {
      lastSheet = list;
      sheets.push({ title, subtitle, text: list.textContent });
    },
    createJsonClient:
      ({ defaults, fallbackMessage }) =>
      async (url, options) => {
        const response = await fetch(url, { ...defaults, ...options });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || fallbackMessage);
        return payload;
      }
  };
  window.MiuSearch = {
    matchesSearch: (query, ...values) =>
      !query ||
      values.some(value =>
        String(value || '')
          .toLowerCase()
          .includes(query)
      )
  };
  window.formatSiteTime = value => value || '';
  window.dashboardPanels = { show: id => document.getElementById(id).setAttribute('open', ''), showOverview() {} };
  delete window.siteStartup;
  window.fetch = async (url, init = {}) => {
    const path = String(url);
    if (init.method === 'POST') {
      const body = JSON.parse(init.body);
      sent.push({ path, body });
      if (path.includes('/people/remove')) return reply({ message: 'Mo was removed from the attendance list.' });
      if (path.includes('/people'))
        return reply(
          body.email === 'ghost@x.test'
            ? { message: 'No student account uses this email. The student must sign in to the site once first.' }
            : { message: 'Sara was added to the attendance list.' },
          body.email === 'ghost@x.test' ? 404 : 201
        );
      return reply({ action: body.action, recordsUpdated: 1, nextStage: 'complete' });
    }
    if (path === '/api/club-auth/session') return reply({ authenticated: true, club: { role: 'sso' } });
    if (path === '/api/committee/attendance-reviews') return reply(reviews);
    if (path === '/api/committee/attendance-records?clubId=all')
      return reply([
        record(),
        record({ name: 'Ali', email: 'ali@x.test', clubName: 'Art', clubId: 5, eventTitle: 'Gallery', approvalStatus: 'approved' })
      ]);
    return reply({ message: 'Not found' }, 404);
  };
});
afterEach(cleanup);
const settle = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 20));
  });
const $ = selector => document.querySelector(selector);
async function open() {
  render(<Body />);
  render(<App />);
  await settle();
}

test('attendance approvals: cards with notes; a reason is needed to reject; SSO approval is final', async () => {
  await open();
  await act(async () => {
    fireEvent.click($('#openAttendanceReviewBtn'));
  });
  await settle();
  const card = $('[data-attendance-review-list] .attendance-review-card');
  expect(card.querySelector('h3').textContent).toBe('Event · Open day');
  expect(card.querySelector('.attendance-review-meta').textContent).toBe('Chess · Open student attendance · 1 attendee');
  expect(card.querySelector('.attendance-review-notes').textContent).toBe('PR approval note: Fine');
  await act(async () => {
    fireEvent.click(card.querySelector('.attendance-review-reject'));
  });
  expect($('[data-attendance-review-message]').textContent).toBe('Add a short reason before rejecting this attendance list.');
  expect($('[data-attendance-review-message]').classList.contains('is-error')).toBe(true);
  fireEvent.click(card.querySelector('.attendance-review-sheet'));
  expect(sheets[0]).toMatchObject({ title: 'Attendance sheet', subtitle: 'Open day' });
  expect(sheets[0].text).toContain('Member · Chess');
  expect(card.querySelector('.attendance-review-approve').textContent).toBe('Approve all (final)');
  await act(async () => {
    fireEvent.click(card.querySelector('.attendance-review-approve'));
  });
  await settle();
  expect(sent[0]).toEqual({
    path: '/api/committee/attendance-reviews/3/event/4/approve?audience=all_students',
    body: { action: 'approve' }
  });
  expect($('[data-attendance-review-message]').textContent).toBe('Final approval saved for 1 attendance record.');
});

test("attendance history: grouped by activity, searchable, and the reviewer's stage can approve", async () => {
  await open();
  await act(async () => {
    fireEvent.click($('#openCommitteeAttendanceBtn'));
  });
  await settle();
  const titles = () =>
    [...document.querySelectorAll('#committeeAttendanceRecords .attendance-activity-card h3')].map(node => node.textContent);
  expect(titles()).toEqual(['Gallery', 'Open day']); // same date: by club name
  const [art, first] = document.querySelectorAll('#committeeAttendanceRecords .attendance-activity-card');
  expect(art.querySelector('.attendance-activity-status').textContent).toBe('Student Support Office approved');
  expect(art.querySelector('.attendance-activity-approve')).toBeNull();
  expect(first.querySelector('.attendance-activity-status').textContent).toBe('Waiting for Student Support Office');
  expect(first.querySelector('.attendance-activity-approve')).not.toBeNull();
  fireEvent.input($('#committeeAttendanceSearch'), { target: { value: 'ali' } });
  expect(titles()).toEqual(['Gallery']);
  fireEvent.input($('#committeeAttendanceSearch'), { target: { value: 'nobody' } });
  expect($('#committeeAttendanceRecords').textContent).toBe('No event or booth matches your search.');
  fireEvent.input($('#committeeAttendanceSearch'), { target: { value: '' } });
  await act(async () => {
    fireEvent.click($('#committeeAttendanceRecords .attendance-activity-approve'));
  });
  await settle();
  expect(sent[0]).toEqual({
    path: '/api/committee/attendance-reviews/3/event/4/approve?audience=all_students',
    body: { action: 'approve' }
  });
  expect($('#committeeAttendanceFeedback').textContent).toBe('Approved 1 check-in. Final approval saved.');
});

test('PR and SSO add a person by MIU email and remove one from the sheet while the list waits for them', async () => {
  window.miuConfirmAction = async () => true;
  await open();
  await act(async () => {
    fireEvent.click($('#openAttendanceReviewBtn'));
  });
  await settle();
  const card = $('[data-attendance-review-list] .attendance-review-card');
  const email = card.querySelector('.attendance-review-add input');
  fireEvent.input(email, { target: { value: 'Ghost@x.test' } });
  await act(async () => {
    fireEvent.submit(card.querySelector('.attendance-review-add'));
  });
  await settle();
  expect(sent[0]).toEqual({
    path: '/api/committee/attendance-reviews/3/event/4/people?audience=all_students',
    body: { email: 'ghost@x.test' }
  });
  expect($('[data-attendance-review-message]').textContent).toBe(
    'No student account uses this email. The student must sign in to the site once first.'
  );
  fireEvent.input(email, { target: { value: 'sara@x.test' } });
  await act(async () => {
    fireEvent.submit(card.querySelector('.attendance-review-add'));
  });
  await settle();
  expect($('[data-attendance-review-message]').textContent).toBe('Sara was added to the attendance list.');
  fireEvent.click($('[data-attendance-review-list] .attendance-review-sheet'));
  const remove = lastSheet.querySelector('.attendance-review-person .attendance-review-reject');
  expect(remove.textContent).toBe('Remove');
  await act(async () => {
    remove.click();
  });
  await settle();
  expect(sent[2]).toEqual({
    path: '/api/committee/attendance-reviews/3/event/4/people/remove?audience=all_students',
    body: { email: 'mo@x.test' }
  });
  expect($('[data-attendance-review-message]').textContent).toBe('Mo was removed from the attendance list.');
});

test('the Dean edits lists until SSO approves them, and has no approve, reject or note buttons', async () => {
  window.miuConfirmAction = async () => true;
  reviews = { stage: 'pending_dean', reviews: [{ ...reviews.reviews[0], status: 'pending_sso' }] };
  await open();
  await act(async () => {
    fireEvent.click($('#openAttendanceReviewBtn'));
  });
  await settle();
  const card = $('[data-attendance-review-list] .attendance-review-card');
  expect(card.querySelector('.attendance-review-processing').textContent).toBe('Waiting for Student Support Office');
  expect(card.querySelector('.attendance-review-approve')).toBeNull();
  expect(card.querySelector('.attendance-review-note-field:not(input)')).toBeNull();
  fireEvent.input(card.querySelector('.attendance-review-add input'), { target: { value: 'sara@x.test' } });
  await act(async () => {
    fireEvent.submit(card.querySelector('.attendance-review-add'));
  });
  await settle();
  expect(sent[0]).toEqual({
    path: '/api/committee/attendance-reviews/3/event/4/people?audience=all_students',
    body: { email: 'sara@x.test' }
  });
  fireEvent.click($('[data-attendance-review-list] .attendance-review-sheet'));
  await act(async () => {
    lastSheet.querySelector('.attendance-review-reject').click();
  });
  await settle();
  expect(sent[1].path).toBe('/api/committee/attendance-reviews/3/event/4/people/remove?audience=all_students');
});
