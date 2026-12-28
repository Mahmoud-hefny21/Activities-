// Request review on the PR / English / Security / Dean dashboards (client/components/staff/committee-review.jsx):
// what committee-dashboard.js did, on each page's server-rendered markup.
import { afterEach, beforeEach, expect, test } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import * as English from '../../client/views/dashboards/english-dashboard.jsx';
import * as Dean from '../../client/views/dashboards/dean-dashboard.jsx';
import * as PublicRelations from '../../client/views/dashboards/pr-dashboard.jsx';
import * as Security from '../../client/views/dashboards/security-dashboard.jsx';

let role, sent, alerts, pending, statuses;
const reply = (body, status = 200) => ({
  ok: status < 400,
  status,
  json: async () => structuredClone(body),
  clone() {
    return reply(body, status);
  }
}); // a fresh copy, like the network
const request = (extra = {}) => ({
  id: 1,
  type: 'event',
  title: 'Expo',
  clubName: 'Chess',
  date: '2099-01-01',
  location: 'Hall',
  status: 'pending_english',
  updatedAt: '2026-01-02T00:00:00Z',
  ...extra
});
beforeEach(() => {
  role = 'english';
  sent = [];
  alerts = [];
  pending = [request()];
  statuses = [
    request(),
    request({
      id: 2,
      title: 'Old fair',
      status: 'published',
      updatedAt: '2026-01-01T00:00:00Z',
      workflowHistory: [{ role: 'pr', action: 'approve', createdAt: '2026-01-01T00:00:00Z' }]
    })
  ];
  sessionStorage.clear();
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
  };
  Element.prototype.scrollIntoView = () => {};
  window.alert = message => alerts.push(message);
  window.miuConfirmAction = async () => true;
  window.MiuUI = {
    plainWords: value => String(value || '').replaceAll('_', ' '),
    facultyAdvisorText: value => value,
    button() {},
    openListDialog() {},
    createJsonClient: () => async url => (await fetch(url)).json()
  };
  window.FeedMedia = { poster: value => value, isVideo: () => false };
  window.formatSiteTime = value => (value ? String(value) : '');
  window.dashboardPanels = { show: id => document.getElementById(id).setAttribute('open', ''), showOverview() {} };
  window.MiuSearch = { matchesSearch: () => true };
  delete window.siteStartup;
  window.fetch = async (url, init = {}) => {
    const path = String(url);
    if (init.method && init.method !== 'GET') {
      sent.push({ path, method: init.method, body: init.body && JSON.parse(init.body) });
      if (init.method === 'POST' && path.endsWith('/action')) pending = [];
      return reply({ ok: true, deleted: init.method === 'DELETE' });
    }
    if (path === '/api/club-auth/session') return reply({ authenticated: true, club: { id: 9, role } });
    if (path === '/api/committee/requests') return reply(pending);
    if (path === '/api/committee/status') return reply(statuses);
    if (path === '/api/committee/status/2') return reply(statuses[1]);
    if (path.startsWith('/api/committee/attendance')) return reply(path.includes('reviews') ? { stage: 'pending_dean', reviews: [] } : []);
    return reply({ message: 'Not found' }, 404);
  };
});
afterEach(cleanup);
const settle = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 30));
  });
const $ = selector => document.querySelector(selector);
async function open(page) {
  render(<page.Body />);
  render(<page.App />);
  await settle();
}

test('English: session titles, the queue, and Request Edit needs a comment', async () => {
  await open(English);
  expect($('#committeeTitle').textContent).toBe('English Department');
  expect($('#requestChangesBtn').hidden).toBe(false);
  const card = $('#requestsList .req-card');
  expect(card.querySelector('strong').textContent).toBe('Expo');
  expect(card.querySelector('.req-meta').textContent).toBe('Chess · Event · 2099-01-01 · Hall');
  await act(async () => {
    fireEvent.click(card.querySelector('button.changes'));
  });
  expect(alerts).toEqual(['Add a comment explaining the edits required.']);
  fireEvent.change(card.querySelector('input[data-comment="1"]'), { target: { value: 'Fix the title' } });
  await act(async () => {
    fireEvent.click(card.querySelector('button.changes'));
  });
  await settle();
  expect(sent[0]).toEqual({
    path: '/api/committee/requests/1/action',
    method: 'POST',
    body: { action: 'request_edit', comment: 'Fix the title' }
  });
  expect($('#requestsList').textContent).toBe('No pending requests for your stage.');
});

test('English: the details dialog shows the request and accepts from the dialog', async () => {
  await open(English);
  await act(async () => {
    fireEvent.click($('#requestsList .view-details'));
  });
  expect($('#requestDialog').open).toBe(true);
  expect($('#detailTitle').textContent).toBe('Expo');
  expect($('#dialogApproveBtn').textContent).toBe('Accept');
  expect([...document.querySelectorAll('#requestDetails .detail-item h3')].map(node => node.textContent).slice(0, 5)).toEqual([
    'Club',
    'Type',
    'Status',
    'Date',
    'Location'
  ]);
  expect($('#requestDetails .request-not-filled').textContent).toBe('Not filled in: Time, Budget');
  expect($('#requestDetails').textContent).toContain('No attachments');
  await act(async () => {
    fireEvent.click($('#dialogApproveBtn'));
  });
  await settle();
  expect(sent[0]).toEqual({ path: '/api/committee/requests/1/action', method: 'POST', body: { action: 'approve', comment: '' } });
  expect($('#requestDialog').open).toBe(false);
});

test('All Requests: sort pill above the list, newest first by default', async () => {
  await open(English);
  await act(async () => {
    fireEvent.click($('#openStatusOverviewBtn'));
  });
  await settle();
  expect($('#statusOverviewSort').closest('label').nextElementSibling.id).toBe('statusOverviewList');
  const titles = () => [...document.querySelectorAll('#statusOverviewList .req-card strong')].map(node => node.textContent);
  expect(titles()).toEqual(['Expo', 'Old fair']);
  await act(async () => {
    fireEvent.change($('#statusOverviewSort'), { target: { value: 'oldest' } });
  });
  expect(titles()).toEqual(['Old fair', 'Expo']);
  expect($('#statusOverviewList .status-overview-pill.published').textContent).toBe('Published · Dean of Student Life approved');
});

test('Restart review lists and counts only what the English Department approved', async () => {
  const approved = { departmentApproved: true };
  statuses = [
    request({ id: 3, title: 'With the Dean', status: 'pending_dean', ...approved }),
    request({ id: 4, title: 'Published', status: 'published', ...approved }),
    request({ id: 5, title: 'With the advisor', status: 'pending_supervisor' }),
    request({ id: 6, title: 'With PR', status: 'pending_pr' }),
    request({ id: 7, title: 'Rejected by PR', status: 'rejected' }),
    request({ id: 8, title: 'Back at PR', status: 'pending_pr', ...approved }),
    request({ id: 9, title: 'Back at English', ...approved })
  ];
  const counted = {};
  window.dashboardUnread = { update: (section, keys) => (counted[section] = keys.length), setOverview() {}, activate() {} };
  await open(English);
  await act(async () => {
    window.dispatchEvent(new Event('dashboard:refresh'));
  });
  await settle();
  await act(async () => {
    fireEvent.click($('#openRestartOverviewBtn'));
  });
  await settle();
  delete window.dashboardUnread;
  expect([...document.querySelectorAll('#statusOverviewList .req-card strong')].map(node => node.textContent)).toEqual([
    'With the Dean',
    'Published'
  ]);
  expect(counted.restarts).toBe(2);
});

test.each([
  ['pr', PublicRelations, ['With English', 'Permit with Security']],
  ['security', Security, ['Permit back at PR']]
])('Restart review on the %s dashboard lists what that office approved', async (office, page, expected) => {
  role = office;
  const approved = { departmentApproved: true };
  statuses =
    office === 'pr'
      ? [
          request({ id: 3, title: 'With English', ...approved }),
          request({ id: 4, title: 'Permit with Security', type: 'entry_permit', status: 'pending_security', ...approved }),
          request({ id: 5, title: 'Waiting for PR', status: 'pending_pr' }),
          request({ id: 6, title: 'With the advisor', status: 'pending_supervisor' })
        ]
      : [
          request({ id: 3, title: 'Permit back at PR', type: 'entry_permit', status: 'pending_pr', ...approved }),
          request({ id: 4, title: 'Permit not seen yet', type: 'entry_permit', status: 'pending_pr' })
        ];
  await open(page);
  // Only what waits for a decision has a notification number.
  expect($('#openRestartOverviewBtn [data-unread-badge], #openStatusOverviewBtn [data-unread-badge]')).toBeNull();
  expect($('#overviewRestartsBtn [data-attention]')).toBeNull();
  await act(async () => {
    fireEvent.click($('#overviewRestartsBtn'));
  });
  await settle();
  const cards = [...document.querySelectorAll('#statusOverviewList .req-card')];
  expect(cards.map(card => card.querySelector('strong').textContent)).toEqual(expected);
  expect(cards.every(card => card.querySelector('.reopen-review'))).toBe(true);
});

test('Dean: a request another office wants back shows Accept and Decline, and sends the answer', async () => {
  role = 'dean';
  const pending = { kind: 'restart', by: 'pr', role: 'pr', comment: 'Wrong hall', waitingFor: ['dean'], canAnswer: true };
  const managed = { workflow: true, workflowRevision: 4, workflowActions: [], workflowEditableFields: [] };
  statuses = [
    request({ id: 'a1', status: 'pending_dean', ...managed, returns: { pending, restartAs: '', sendBackTo: [] } }),
    request({ id: 'a2', title: 'Mine', status: 'published', ...managed, returns: { pending: null, restartAs: 'dean', sendBackTo: [] } })
  ];
  await open(Dean);
  await act(async () => fireEvent.click($('#openStatusOverviewBtn')));
  await settle();
  const box = $('#statusOverviewList .return-request');
  expect(box.textContent).toContain('Public Relations wants this request back');
  expect(box.textContent).toContain('Wrong hall');
  await act(async () => fireEvent.click([...box.querySelectorAll('button')].find(node => node.textContent === 'Accept')));
  await settle();
  expect(sent[0]).toEqual({
    path: '/api/workflow/requests/content/a1/return/answer',
    method: 'POST',
    body: { revision: 4, comment: '', accept: true }
  });
  await act(async () => fireEvent.click($('#openRestartOverviewBtn')));
  await settle();
  expect([...document.querySelectorAll('#statusOverviewList .req-card strong')].map(node => node.textContent)).toEqual(['Mine']);
  await act(async () => fireEvent.click($('#statusOverviewList .reopen-review')));
  await act(async () => fireEvent.click($('#statusOverviewList .return-request .primary-btn')));
  expect($('#statusOverviewList .return-request [role="alert"]').textContent).toBe('Add a comment.');
  expect(sent).toHaveLength(1);
});

test('Dean: deleting from All Requests reloads the real list; Review All Edits can send a request back', async () => {
  role = 'dean';
  await open(Dean);
  await act(async () => {
    fireEvent.click($('#openStatusOverviewBtn'));
  });
  await settle();
  statuses = [statuses[0]];
  await act(async () => {
    fireEvent.click(document.querySelectorAll('#statusOverviewList .delete')[1]);
  });
  await settle();
  expect(sent[0]).toEqual({ path: '/api/committee/requests/2/action', method: 'POST', body: { action: 'delete', comment: '' } });
  expect([...document.querySelectorAll('#statusOverviewList .req-card strong')].map(node => node.textContent)).toEqual(['Expo']);
  statuses.push(
    request({
      id: 2,
      title: 'Old fair',
      status: 'published',
      workflowHistory: [{ role: 'pr', action: 'approve', createdAt: '2026-01-01T00:00:00Z' }]
    })
  );
  await act(async () => {
    window.dispatchEvent(new Event('dashboard:refresh'));
  });
  await settle();
  const history = [...document.querySelectorAll('#statusOverviewList .view-details')].find(
    button => button.textContent === 'Review all edits' && button.closest('.req-card').textContent.includes('Old fair')
  );
  await act(async () => {
    fireEvent.click(history);
  });
  await settle();
  expect($('#reviewHistoryTitle').textContent).toBe('Review All Edits · Old fair');
  const entry = $('#reviewHistoryList .review-history-entry');
  expect(entry.querySelector('h3').textContent).toBe('Public Relations Approved the requestDone');
  await act(async () => {
    fireEvent.click(entry.querySelector('.review-committee-links button'));
  });
  expect(entry.classList.contains('focused-review')).toBe(true);
  expect($('#historyReturnPanel').hidden).toBe(false);
  expect($('#submitHistoryReturnBtn').textContent).toBe('Send back to Public Relations');
  fireEvent.input($('#historyReturnComment'), { target: { value: 'Check again' } });
  expect($('#submitHistoryReturnBtn').disabled).toBe(false);
  await act(async () => {
    fireEvent.click($('#submitHistoryReturnBtn'));
  });
  await settle();
  expect(sent[1]).toEqual({
    path: '/api/committee/requests/2/return-to-committee',
    method: 'POST',
    body: { target: 'pr', comment: 'Check again' }
  });
});

test('a workflow request the team may delete has a Delete button that removes it for good', async () => {
  pending = [
    request({ workflow: true, workflowRevision: 4, canDelete: true, workflowActions: ['approve'] }),
    request({ id: 3, workflow: true, workflowRevision: 1, canDelete: false, workflowActions: [] })
  ];
  await open(English);
  const buttons = document.querySelectorAll('#requestsList .delete');
  expect(buttons).toHaveLength(1);
  await act(async () => {
    fireEvent.click(buttons[0]);
  });
  await settle();
  expect(sent.map(item => [item.method, item.path])).toEqual([['DELETE', '/api/workflow/requests/content/1?revision=4']]);
});

test('the buttons of a request card have one order everywhere: decisions, details, then delete', async () => {
  role = 'dean';
  pending = [
    request({ status: 'pending_dean' }),
    request({ id: 3, status: 'pending_dean', workflow: true, canDelete: true, workflowActions: ['approve', 'reject', 'request_changes'] })
  ];
  await open(Dean);
  const labels = [...document.querySelectorAll('#requestsList .req-actions')].map(row =>
    [...row.querySelectorAll('button')].map(button => button.textContent)
  );
  expect(labels).toEqual([
    ['Approve', 'Reject', 'View details', 'Delete'],
    ['Approve', 'Reject', 'Request edits', 'View details', 'Delete']
  ]);
});
