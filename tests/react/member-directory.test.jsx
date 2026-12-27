// PR club member directory (client/components/staff/member-directory.jsx): what member-directory.js did in PR mode.
import { afterEach, beforeEach, expect, test } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { MemberDirectory } from '../../client/components/staff/member-directory.jsx';
import { Body } from '../../client/views/dashboards/pr-dashboard.jsx';

let unread, reports, calls;
const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => structuredClone(body) });
beforeEach(() => {
  unread = [];
  reports = [];
  calls = [];
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
  };
  window.dashboardUnread = { update: (key, keys) => unread.push([key, keys]) };
  window.dashboardSync = { report: (...args) => reports.push(args) };
  delete window.siteStartup;
  delete window.dashboardPanels;
  window.fetch = async url => {
    calls.push(String(url));
    if (url === '/api/clubs?media=links')
      return reply([
        { id: 1, name: 'Chess', members: 9 },
        { id: 2, name: 'Art', members: 4 }
      ]);
    if (url === '/api/committee/club-members')
      return reply([
        {
          id: 1,
          totalCount: 3,
          members: [
            { name: 'Ada', committee: 'HR', position: 'Head', memberType: 'senior', createdAt: 't1' },
            { name: '', source: 'accepted-application' }
          ]
        }
      ]);
    return reply({ message: 'Not found' }, 404);
  };
});
const realNow = Date.now;
afterEach(() => {
  cleanup();
  Date.now = realNow;
});
const settle = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 20));
  });
const $ = selector => document.querySelector(selector);

test('preloads after startup, opens, lists a club and keeps the unread badge in step', async () => {
  render(<Body />);
  render(<MemberDirectory />);
  await settle();
  expect(calls).toEqual(['/api/clubs?media=links', '/api/committee/club-members']);
  expect(unread.at(-1)).toEqual(['clubMembers', ['1:t1', '1:::']]);
  expect(reports.at(-1)).toEqual(['clubMembers', 'success']);
  await act(async () => {
    fireEvent.click($('#prMemberDirectoryBtn'));
  });
  await settle();
  expect(calls.length).toBe(2); // still fresh: no second load
  expect($('#memberDirectoryDialog').open).toBe(true);
  expect($('#memberDirectoryDescription').textContent).toBe('');
  expect([...$('#memberDirectoryClubSelect').options].map(option => option.textContent)).toEqual(['Choose a club', 'Chess', 'Art']);
  expect($('#memberDirectoryList').textContent).toBe('Choose a club to see its members.');
  const select = $('#memberDirectoryClubSelect');
  select.value = '1';
  await act(async () => {
    fireEvent.change(select);
  });
  const club = $('#memberDirectoryList .member-directory-club');
  expect(club.querySelector('header').textContent).toBe('Chess2 named · 3 total');
  expect([...club.querySelectorAll('.member-directory-person')].map(row => row.textContent)).toEqual([
    'AdaHeadHR committee',
    'Unnamed memberMemberNo committee'
  ]);
  expect(club.querySelector('.member-directory-note').textContent).toBe(
    '1 members are included in the club total but do not have named profiles yet.'
  );
  select.value = '2';
  await act(async () => {
    fireEvent.change(select);
  });
  expect($('#memberDirectoryList .member-directory-club').textContent).toBe(
    'Art0 named · 4 totalNo members yet.4 members are included in the club total but do not have named profiles yet.'
  );
  fireEvent.click($('[data-close-member-directory]'));
  expect($('#memberDirectoryDialog').open).toBe(false);
});

test('dashboard:refresh re-counts the badge; a load error shows in the list', async () => {
  render(<Body />);
  render(<MemberDirectory />);
  await settle();
  await act(async () => {
    window.dispatchEvent(new Event('dashboard:refresh'));
  });
  await settle();
  expect(reports.slice(-2)).toEqual([
    ['clubMembers', 'loading'],
    ['clubMembers', 'success']
  ]);
  window.fetch = async () => reply({ message: 'Down' }, 500);
  vi_advance();
  await act(async () => {
    fireEvent.click($('#prMemberDirectoryBtn'));
  });
  await settle();
  expect($('#memberDirectoryList .member-directory-empty.is-error').textContent).toBe('Down');
});

// Makes the cached directory stale, as if 25 s had passed.
function vi_advance() {
  const now = realNow();
  Date.now = () => now + 26_000;
}
