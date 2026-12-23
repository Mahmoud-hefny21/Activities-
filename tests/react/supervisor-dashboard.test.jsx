// Faculty Advisor dashboard (client/views/dashboards/supervisor-dashboard.jsx): what supervisor-dashboard.js
// and supervisor-speaker-invitations.js did, on the server-rendered page markup.
import { afterEach, beforeEach, expect, test } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { App, Body } from '../../client/views/dashboards/supervisor-dashboard.jsx';

let sent, sheets, club;
const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`);
beforeEach(() => {
  sent = []; sheets = [];
  history.replaceState(null, '', '/dashboards/supervisor-dashboard.html');
  club = {
    club: { id: 7, name: 'Robotics', description: 'Robots.', status: 'active', events: [{ index: 0, title: 'Expo', date: '2099-01-01', time: '10:00', location: 'Hall', description: 'Show' }] },
    requests: [
      { id: 5, type: 'event', title: 'Expo', clubName: 'Robotics', date: '2099-01-01', status: 'pending_supervisor', workflowRevision: 3, workflowActions: ['approve', 'request_changes', 'reject'], workflowEditableFields: [{ id: 'title', label: 'Title' }] },
      { id: 6, type: 'booth', title: 'Old', status: 'approved' }
    ],
    speakers: [{ id: 5, speakerName: 'Dr. Ada', status: 'pending_supervisor', proposedTopic: 'AI', workflowRevision: 2, workflowActions: ['approve', 'request_changes'], workflowEditableFields: [{ id: 'bio', label: 'Bio' }] }],
    attendance: [{ title: 'Expo', date: '2099-01-01', count: 2, _id: { approvalStatus: 'pending_supervisor', itemType: 'event', attendanceAudience: 'members', eventRequestId: 5 }, people: [] }],
    reviews: []
  };
  HTMLDialogElement.prototype.showModal = function showModal() { this.open = true; };
  HTMLDialogElement.prototype.close = function close() { this.open = false; };
  window.MiuUI = {
    escapeHtml, plainWords: value => String(value || '').replaceAll('_', ' '), facultyAdvisorText: value => value,
    attendanceEventRoleLabel: () => 'Attendee', openListDialog: (title, subtitle, list) => sheets.push({ title, subtitle, html: list.innerHTML }),
    createJsonClient: ({ defaults, fallbackMessage }) => async (url, options) => {
      const response = await fetch(url, { ...defaults, ...options });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || fallbackMessage);
      return payload;
    }
  };
  window.ensureQRCode = async () => { throw new Error('no QR'); };
  window.fetch = async (url, init = {}) => {
    const path = String(url);
    if (init.method && init.method !== 'GET') { sent.push({ path, method: init.method, body: init.body && JSON.parse(init.body) }); return reply({ url: '/pages/speaker-intake.html?invite=abc', reused: false }); }
    if (path === '/api/supervisor/clubs') return reply({ profile: { name: 'Dr. Lee', email: 'lee@x.test' }, clubs: [{ id: 7 }] });
    if (path === '/api/my-details/missing') return reply({ missing: window.missingDetails || [] });
    if (path === '/api/supervisor/clubs/7') return reply(club);
    if (path === '/api/supervisor/clubs/7/registrations') return reply({ events: [{ title: 'Expo', date: '2099-01-01', registrations: [{ name: 'Sam', email: 's@x.test' }] }] });
    if (path === '/api/supervisor/miu-attendance') return reply({ reviews: [{ eventRequestId: 9, eventTitle: 'Gala', eventDate: '2099-02-02', attendanceAudience: 'all_students', records: [{ name: 'Mo', email: 'm@x.test', membershipStatus: 'member', memberClubNames: ['Chess'] }] }] });
    if (path === '/api/supervisor/speaker-invites/clubs') return reply([{ id: 0, name: 'MIU' }, { id: 7, name: 'Robotics' }]);
    return reply({ message: 'Not found' }, 404);
  };
});
afterEach(cleanup);
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
const $ = selector => document.querySelector(selector);
const content = () => $('#supervisorContent');
async function open() {
  render(<Body />);
  render(<App />);
  await settle();
}
const panel = async name => { await act(async () => { fireEvent.click($(`.committee-sidebar [data-panel="${name}"]`)); }); await settle(); };

test('an advisor whose phone is missing is asked for it here', async () => {
  window.missingDetails = ['phone'];
  await open();
  delete window.missingDetails;
  expect([...document.querySelectorAll('.site-dialog .field-group label')].map(label => label.textContent)).toEqual(['Phone number']);
});

test('loads the assigned club: title, profile, overview counts and the club in the address', async () => {
  await open();
  expect($('#supervisorTitle').textContent).toBe('Robotics');
  expect($('#facultyAdvisorProfile').textContent).toBe('Dr. Lee · lee@x.test');
  expect($('#facultyAdvisorProfile').hidden).toBe(false);
  expect($('#supervisorFeedback').textContent).toBe('');
  expect(content().getAttribute('aria-busy')).toBe('false');
  expect(location.search).toBe('?club=7');
  expect([...content().querySelectorAll('.overview-stat-card strong')].map(node => node.textContent)).toEqual(['1', '1', '1', '2']);
  // The club description card was removed from the overview (only the counts stay).
  expect(content().textContent).not.toContain('Robots.');
  expect(content().querySelector('h2').textContent).toBe('Overview');
  // What waits for the advisor is listed under the counts, each with a button that opens it.
  const waiting = [...content().querySelectorAll('.staff-todo .president-todo-item')];
  expect(waiting.map(item => item.querySelector('strong').textContent)).toEqual(['Pending club requests', 'Speaker requests', 'Attendance approvals', 'MIU event attendance']);
  await act(async () => { fireEvent.click(waiting[1].querySelector('button')); });
  await settle();
  expect(content().querySelector('form[data-decision-type="speaker"]')).not.toBeNull();
});

test('a club request: "Request changes" carries the comment into the dialog, which needs a field', async () => {
  await open();
  await panel('requests');
  expect($('.committee-sidebar [data-panel="requests"]').classList.contains('is-active')).toBe(true);
  expect(content().querySelector('h2').textContent).toBe('Club requests awaiting review (1)');
  const form = content().querySelector('form[data-decision-type="content"]');
  fireEvent.change(form.elements.comment, { target: { value: 'Fix the title' } });
  await act(async () => { fireEvent.click(form.querySelector('button.changes')); });
  await settle();
  expect($('#supervisorRequestDialog').open).toBe(true);
  expect($('#supervisorRequestDetailTitle').textContent).toBe('Expo');
  const dialogForm = $('form[data-modal-decision-id="5"]');
  expect(dialogForm.elements.comment.value).toBe('Fix the title');
  await act(async () => { fireEvent.click(dialogForm.querySelector('button.changes')); });
  expect(dialogForm.querySelector('[role="status"]').textContent).toBe('Select at least one field to correct.');
  fireEvent.click(dialogForm.querySelector('input[name="fields"]'));
  await act(async () => { fireEvent.click(dialogForm.querySelector('button.changes')); });
  await settle();
  expect(sent[0]).toEqual({ path: '/api/workflow/requests/content/5/decision', method: 'POST', body: { action: 'request_changes', comment: 'Fix the title', revision: 3, fields: ['title'] } });
  expect($('#supervisorRequestDialog').open).toBe(false);
});

test('a speaker request asks for changes from its own card (never opens a club request with the same id)', async () => {
  await open();
  await panel('speakers');
  const form = content().querySelector('form[data-decision-type="speaker"]');
  fireEvent.change(form.elements.comment, { target: { value: 'Add a bio' } });
  fireEvent.click(form.querySelector('input[name="fields"]'));
  await act(async () => { fireEvent.click(form.querySelector('button.changes')); });
  await settle();
  expect($('#supervisorRequestDialog').open).toBeFalsy();
  expect(sent[0]).toEqual({ path: '/api/workflow/requests/speaker/5/decision', method: 'POST', body: { action: 'request_changes', comment: 'Add a bio', revision: 2, fields: ['bio'] } });
});

test('MIU attendance needs a reason to reject; its sheet lists members with their clubs', async () => {
  await open();
  await panel('miuAttendance');
  expect(content().querySelector('h2').textContent).toBe('MIU event attendance');
  const form = content().querySelector('form[data-miu-attendance-id="9"]');
  await act(async () => { fireEvent.click(form.querySelector('button[value="reject"]')); });
  expect(form.querySelector('[role="status"]').textContent).toBe('Add a reason before rejecting.');
  expect(sent).toEqual([]);
  fireEvent.click(content().querySelector('[data-supervisor-sheet="0"]'));
  expect(sheets[0].title).toBe('Attendance sheet');
  expect(sheets[0].subtitle).toBe('Gala');
  expect(sheets[0].html).toContain('Member · Chess');
});

test('club attendance and registrations', async () => {
  await open();
  await panel('reports');
  const form = content().querySelector('form[data-attendance-type="event"]');
  fireEvent.change(form.elements.comment, { target: { value: 'ok' } });
  await act(async () => { fireEvent.click(form.querySelector('button[value="approve"]')); });
  await settle();
  expect(sent[0]).toEqual({ path: '/api/supervisor/clubs/7/attendance/event/5/decision?audience=members', method: 'POST', body: { action: 'approve', comment: 'ok' } });
  await panel('registrations');
  expect(content().querySelector('[data-registration-message]').textContent).toBe('1 event · 1 registration.');
  expect(content().querySelector('.club-registration-event a').getAttribute('href')).toBe('mailto:s@x.test');
});

test('speaker invitations: a club is required, then the permanent link is shown', async () => {
  await open();
  await panel('speakers');
  expect($('[data-panel="speakerInvite"]')).toBeNull();
  fireEvent.click($('#deanSpeakerInvitePanel summary'));
  expect($('#deanSpeakerInvitePanel').hidden).toBe(false);
  expect(content().hidden).toBe(false);
  expect([...$('#deanSpeakerInviteClub').options].map(option => option.textContent)).toEqual(['Choose MIU or a club', 'MIU', 'Robotics']);
  await act(async () => { fireEvent.click($('#deanGenerateSpeakerInvite')); });
  expect($('#deanSpeakerInviteMessage').textContent).toBe('Choose MIU or a hosting club first.');
  expect($('#deanSpeakerInviteMessage').className).toBe('speaker-message is-error');
  fireEvent.change($('#deanSpeakerInviteClub'), { target: { value: '0' } });
  await act(async () => { fireEvent.click($('#deanGenerateSpeakerInvite')); });
  await settle();
  expect(sent[0]).toEqual({ path: '/api/supervisor/speaker-invites', method: 'POST', body: { clubId: 0, rotate: false } });
  expect($('#deanSpeakerInviteResult').hidden).toBe(false);
  expect($('#deanSpeakerInviteUrl').value).toBe(location.origin + '/pages/speaker-intake.html?invite=abc');
  expect($('#deanSpeakerInviteMessage').textContent).toBe('Permanent link created. It stays the same unless you revoke it.');
  expect($('#deanSpeakerInviteQr').textContent).toBe('QR generation is unavailable in this browser. Copy and share the link above.');
});
