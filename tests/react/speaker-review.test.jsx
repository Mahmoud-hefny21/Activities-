// Dean dashboard speaker panels (client/components/staff/speaker-review.jsx, speaker-invitations.jsx): what speaker-review.js did.
import { afterEach, beforeEach, expect, test } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { App, Body } from '../../client/views/dashboards/dean-dashboard.jsx';

let sent, requests;
const reply = (body, status = 200) => ({
  ok: status < 400,
  status,
  json: async () => structuredClone(body),
  clone() {
    return reply(body, status);
  }
});
beforeEach(() => {
  sent = [];
  requests = [
    {
      id: 'a1',
      speakerName: 'Dr. Ada',
      clubName: 'Chess',
      requesterType: 'speaker',
      requesterEmail: 'ada@x.test',
      status: 'pending_dean',
      proposedTopic: 'AI',
      submittedAt: '2026-01-01T10:00:00Z',
      attachments: [{ index: 0, name: 'cv.pdf' }]
    },
    {
      id: 'b2',
      speakerName: 'Mr. Bo',
      clubName: 'Art',
      requesterType: 'club',
      requesterEmail: 'bo@x.test',
      status: 'approved',
      proposedTopic: 'Paint',
      submittedAt: '2026-01-02T10:00:00Z'
    }
  ];
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  window.MiuUI = {
    plainWords: value => String(value || '').replaceAll('_', ' '),
    facultyAdvisorText: value => value,
    createJsonClient: () => async url => (await fetch(url)).json()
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
  window.FeedMedia = { poster: value => value, isVideo: () => false };
  window.formatSiteTime = value => (value ? String(value) : '');
  window.ensureQRCode = async () => {
    throw new Error('no QR');
  };
  delete window.siteStartup;
  window.fetch = async (url, init = {}) => {
    const path = String(url);
    if (init.method === 'POST') {
      sent.push({ path, body: JSON.parse(init.body) });
      return reply(path.includes('invites') ? { url: '/pages/speaker-intake.html?invite=z', reused: true } : { ok: true });
    }
    if (path === '/api/club-auth/session') return reply({ authenticated: true, club: { id: 1, role: 'dean' } });
    if (path === '/api/dean/speaker-requests') return reply(requests);
    if (path === '/api/dean/speaker-invites/clubs') return reply([{ id: 3, name: 'Chess' }]);
    if (path === '/api/committee/requests' || path === '/api/committee/status' || path.startsWith('/api/committee/attendance-records'))
      return reply([]);
    if (path === '/api/committee/attendance-reviews') return reply({ stage: 'pending_dean', reviews: [] });
    return reply({ message: 'Not found' }, 404);
  };
});
afterEach(cleanup);
const settle = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 30));
  });
const $ = selector => document.querySelector(selector);

test('speaker requests: counts, search and status filter, and a Dean decision', async () => {
  render(<Body />);
  render(<App />);
  await settle();
  expect($('#speakerReviewMessage').textContent).toBe('1 waiting for Dean of Student Life review · 2 total');
  expect($('#speakerReviewTools').hidden).toBe(false);
  expect($('#speakerReviewExport').disabled).toBe(false);
  const cards = () =>
    [...document.querySelectorAll('#speakerReviewList .speaker-request-card')]
      .filter(card => !card.hidden)
      .map(card => card.querySelector('h2').textContent);
  expect(cards()).toEqual(['Dr. Ada', 'Mr. Bo']);
  expect($('[data-speaker-request-id="a1"]').textContent).toContain('Attached material: cv.pdf');
  fireEvent.input($('#speakerReviewSearch'), { target: { value: 'paint' } });
  expect(cards()).toEqual(['Mr. Bo']);
  fireEvent.input($('#speakerReviewSearch'), { target: { value: '' } });
  fireEvent.change($('#speakerReviewFilter'), { target: { value: 'pending_dean' } });
  expect(cards()).toEqual(['Dr. Ada']);
  fireEvent.change($('[data-speaker-request-id="a1"] textarea'), { target: { value: 'Great' } });
  await act(async () => {
    fireEvent.click([...$('[data-speaker-request-id="a1"]').querySelectorAll('button')].find(button => button.textContent === 'Approve'));
  });
  await settle();
  expect(sent[0]).toEqual({ path: '/api/dean/speaker-requests/a1/decision', body: { action: 'approve', comment: 'Great' } });
});

test('Dean speaker invitations use the Dean endpoints and keep the setup row classes', async () => {
  render(<Body />);
  render(<App />);
  await settle();
  expect($('#speakerReviewPanel #deanSpeakerInviteSection')).toBeTruthy();
  expect($('[data-dashboard-panel="deanSpeakerInviteSection"]')).toBeNull();
  fireEvent.click($('#deanSpeakerInviteSection summary'));
  expect($('#deanSpeakerInviteClub').closest('div').className).toBe('speaker-form-actions speaker-invite-setup-actions');
  expect([...$('#deanSpeakerInviteClub').options].map(option => option.textContent)).toEqual(['Choose MIU or a club', 'Chess']);
  fireEvent.change($('#deanSpeakerInviteClub'), { target: { value: '3' } });
  await act(async () => {
    fireEvent.click($('#deanGenerateSpeakerInvite'));
  });
  await settle();
  expect(sent[0]).toEqual({ path: '/api/dean/speaker-invites', body: { clubId: 3, rotate: false } });
  expect($('#deanSpeakerInviteMessage').textContent).toBe('The existing permanent link is ready.');
  expect($('#deanSpeakerInviteResult').hidden).toBe(false);
});
