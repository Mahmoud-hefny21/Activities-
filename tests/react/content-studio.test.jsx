// Club content forms (client/components/content/content-studio.jsx and the form pages): what content-studio.js did.
import { afterEach, beforeEach, expect, test } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { App as EventForm } from '../../client/views/pages/event-form.jsx';
import { App as BoothForm } from '../../client/views/pages/booth-form.jsx';
import { App as SponsorForm } from '../../client/views/pages/sponsor-form.jsx';
import { App as PermitForm } from '../../client/views/pages/entry-permit-form.jsx';
import { App as ClubContent, Body as ClubContentBody } from '../../client/views/pages/club-content.jsx';
import { App as FeedForm, Body as FeedFormBody } from '../../client/views/pages/feed-form.jsx';

let session, content, sent, reads, mutationResult;
const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
beforeEach(() => {
  session = { authenticated: true, club: { name: 'Robotics', role: 'president' } };
  content = [
    {
      id: 1,
      type: 'event',
      title: 'Expo',
      status: 'draft',
      date: '2026-12-10',
      location: 'Hall',
      attendanceAudience: 'members',
      registrationEnabled: false
    },
    { id: 2, type: 'booth', title: 'Booth', status: 'published' },
    { id: 3, type: 'event', title: 'Review', status: 'pending_pr' }
  ];
  sent = [];
  reads = [];
  mutationResult = { id: 1, status: 'draft' };
  window.MiuUI = { plainWords: value => value.replaceAll('_', ' '), facultyAdvisorText: value => value };
  window.FeedMedia = { isVideo: () => false };
  window.formatSiteTime = value => value;
  window.miuConfirmAction = async () => true;
  window.fetch = async (url, init = {}) => {
    const path = String(url);
    if (init.method && init.method !== 'GET') {
      sent.push({ path, method: init.method, headers: init.headers, body: init.body && JSON.parse(init.body) });
      return reply(mutationResult);
    }
    reads.push(path);
    if (path === '/api/club-auth/session') return reply(session);
    if (path === '/api/club/heads') return reply([{ committee: 'Media', email: 'm@x.test' }]);
    if (path === '/api/club/content') return reply(content);
    return reply({}, 404);
  };
});
afterEach(cleanup);
const settle = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 20));
  });
const $ = selector => document.querySelector(selector);

test('the list of a request form stays closed until its button is pressed; a head sees the assigned tasks at once', async () => {
  render(<EventForm />);
  await settle();
  const list = $('details.content-list-collapse');
  expect(list.open).toBe(false);
  expect(list.querySelector('summary').textContent).toBe('Your events (2)');
  expect(list.querySelector('#contentList').textContent).toContain('Expo');
  cleanup();
  session = { authenticated: true, club: { name: 'Robotics', role: 'head', hasAssignedContent: true } };
  render(<EventForm />);
  await settle();
  expect($('details.content-list-collapse')).toBeNull();
  expect($('#contentList')).not.toBeNull();
});

test('signed-out visitors see the sign-in message and no studio', async () => {
  session = { authenticated: false };
  render(<EventForm />);
  await settle();
  expect($('#sessionMessage').textContent).toBe('Sign in as a club president or head to manage content.');
  expect($('#contentLayout').hidden).toBe(true);
});

test.each([
  [ClubContentBody, ClubContent, '/api/club/heads'],
  [FeedFormBody, FeedForm, '/api/club/stories']
])('private studio panels only read their API after the session check', async (Body, App, endpoint) => {
  session = { authenticated: false };
  render(<Body />);
  render(<App />);
  await settle();
  expect(reads).toContain('/api/club-auth/session');
  expect(reads).not.toContain(endpoint);
  cleanup();
  reads = [];
  session = { authenticated: true, club: { name: 'Robotics', role: 'president' } };
  render(<Body />);
  render(<App />);
  await settle();
  expect(reads).toContain(endpoint);
});

test("a president sees only this module's content, edits it and saves a draft with the head assignment", async () => {
  render(<EventForm />);
  await settle();
  expect($('#studioTitle').textContent).toBe('Robotics — Event Studio');
  expect([...document.querySelectorAll('.content-card strong:first-child')].map(node => node.textContent)).toEqual(['Expo', 'Review']);
  expect($('#assignedHeadInput')).not.toBeNull();
  await act(async () => {
    fireEvent.click($('[data-edit="1"]'));
  });
  await settle();
  expect($('#formTitle').textContent).toBe('Edit Event');
  expect($('#titleInput').value).toBe('Expo');
  expect($('#registrationEnabledInput').value).toBe('false');
  fireEvent.change($('#assignedHeadInput'), { target: { value: 'm@x.test' } });
  await act(async () => {
    fireEvent.submit($('#contentForm'));
  });
  await settle();
  expect(sent[0]).toMatchObject({
    path: '/api/club/content/1',
    method: 'PUT',
    body: { title: 'Expo', location: 'Hall', submit: false, assignedHeadEmail: 'm@x.test', attendanceAudience: 'members' }
  });
  expect($('#formFeedback').textContent).toBe('Draft saved.');
  expect($('#formTitle').textContent).toBe('New event');
});

test('an unconfirmed event write preserves the draft form and shows no success', async () => {
  mutationResult = { message: 'OK' };
  render(<EventForm />);
  await settle();
  fireEvent.change($('#titleInput'), { target: { value: 'Still editing' } });
  await act(async () => {
    fireEvent.submit($('#contentForm'));
  });
  expect(sent[0].headers['X-Miu-Silent']).toBe('1');
  expect($('#titleInput').value).toBe('Still editing');
  expect($('#formFeedback').textContent).toContain('Could not confirm');
});

test('an event missing something needed is refused before any request; a draft is not', async () => {
  render(<EventForm />);
  await settle();
  const set = (id, value) => fireEvent.change($(id), { target: { value } });
  const submit = async () => {
    await act(async () => {
      fireEvent.click($('#submitReviewBtn'));
    });
    return $('#formFeedback').textContent;
  };
  set('#titleInput', 'New');
  for (const [id, value, message] of [
    ['#dateInput', '2020-01-01', 'Event date is required.'],
    ['#timeInput', '14:00', 'Start time is required.'],
    ['#endTimeInput', '13:00', 'End time is required.'],
    ['#locationInput', 'Hall', 'Location is required.'],
    ['#eventAudienceInput', 'members', 'Who can attend is required.'],
    ['#descInput', 'Text', 'Description is required.']
  ]) {
    expect(await submit()).toBe(message);
    expect(document.activeElement).toBe($(id));
    set(id, value);
  }
  expect(await submit()).toBe('End time must be after the start time.');
  set('#endTimeInput', '15:00');
  // An old date is fine: clubs also enter their past events.
  expect(await submit()).toBe('Add an image before submitting this content for review.');
  expect(sent).toEqual([]);
  set('#locationInput', '');
  await act(async () => {
    fireEvent.submit($('#contentForm'));
  });
  await settle();
  expect(sent[0].body).toMatchObject({ submit: false, time: '14:00', endTime: '15:00', location: '' });
});

test.each([
  [BoothForm, '#boothNameInput', 'Booth purpose is required.'],
  [SponsorForm, '#sponsorNameInput', 'Company name is required.'],
  [PermitForm, '#titleInput', 'Requested date is required.']
])('the other forms are refused the same way', async (Form, name, message) => {
  render(<Form />);
  await settle();
  fireEvent.change($(name), { target: { value: 'New' } });
  await act(async () => {
    fireEvent.click($('#submitReviewBtn'));
  });
  expect($('#formFeedback').textContent).toBe(message);
  expect(sent).toEqual([]);
});

test('"All content" says why a draft was not sent', async () => {
  render(<ClubContent />);
  await settle();
  const answer = window.fetch;
  window.fetch = async (url, init) => (init?.method === 'PUT' ? reply({ message: 'End time is required.' }, 422) : answer(url, init));
  await act(async () => {
    fireEvent.click($('[data-submit="1"]'));
  });
  await settle();
  expect($('#formFeedback').textContent).toBe('End time is required.');
});

test('entry permit rows can be added, cleared and are sent with the request', async () => {
  render(<PermitForm />);
  await settle();
  expect(document.querySelectorAll('#entryPermitItemsBody tr').length).toBe(1);
  fireEvent.click($('#addEntryPermitRowBtn'));
  const rows = () => [...document.querySelectorAll('#entryPermitItemsBody tr')];
  expect(rows().length).toBe(2);
  fireEvent.change(rows()[0].querySelector('[name="number"]'), { target: { value: ' A1 ' } });
  fireEvent.click(rows()[1].querySelector('button'));
  expect(rows().length).toBe(1);
  fireEvent.change($('#titleInput'), { target: { value: 'Parts' } });
  await act(async () => {
    fireEvent.submit($('#contentForm'));
  });
  await settle();
  expect(sent[0].body).toMatchObject({ title: 'Parts', permitItems: [{ quantity: 1, number: 'A1', details: '' }] });
  expect(sent[0].path).toBe('/api/club/content/entry_permit');
  expect(sent[0].body.assignedHeadEmail).toBeUndefined();
});

test('the content hub filters by status and committee heads only see their assigned tasks', async () => {
  render(<ClubContent />);
  await settle();
  const chips = () => [...document.querySelectorAll('.content-status-chip')].map(node => node.textContent);
  expect(chips()).toEqual(['Needs your action · 1', 'In review · 1', 'Published · 1', 'All · 3']);
  fireEvent.click(document.querySelector('.content-status-chip.is-review'));
  expect([...document.querySelectorAll('.content-card')].map(card => card.hidden)).toEqual([true, true, false]);
  cleanup();
  reads = [];
  session = { authenticated: true, club: { name: 'Robotics', role: 'head', hasAssignedContent: true } };
  render(<ClubContent />);
  await settle();
  expect($('#studioTitle').textContent).toBe('Robotics · Assigned content');
  expect($('.module-cards').closest('.panel').classList.contains('hidden')).toBe(true);
  expect($('.content-card a.mini-btn').getAttribute('href')).toBe('/pages/event-form.html?edit=1');
  expect($('a[href="/pages/year-plan.html"]')).toBeNull();
});

test('the Head of Media works in the studio like the president, without assigning heads', async () => {
  session = { authenticated: true, club: { name: 'Robotics', role: 'head', committee: 'Media & Press', canManageContent: true } };
  render(<ClubContent />);
  await settle();
  expect($('#studioTitle').textContent).not.toContain('Assigned content');
  expect(document.querySelectorAll('.content-card').length).toBe(3);
  expect(document.querySelector('[data-assign-content]')).toBeNull(); // assigning tasks to heads stays the president's
  expect(reads).not.toContain('/api/club/heads');
  cleanup();
  render(<EventForm />);
  await settle();
  expect($('#assignedHeadInput')).toBeNull();
  await act(async () => {
    fireEvent.click($('[data-edit="1"]'));
  });
  await settle();
  expect($('#titleInput').value).toBe('Expo');
  await act(async () => {
    fireEvent.submit($('#contentForm'));
  });
  await settle();
  expect(sent[0]).toMatchObject({ method: 'PUT', path: '/api/club/content/1' });
  expect(sent[0].body.assignedHeadEmail).toBeUndefined();
});

test('scheduled publishing: the club chooses a time, sends it, and sees the scheduled status', async () => {
  content = [...content, { id: 4, type: 'event', title: 'Gala', status: 'scheduled', publishAt: '2030-01-05T08:00:00.000Z' }];
  render(<EventForm />);
  await settle();
  expect($('input[name="publishTiming"][value="approval"]').checked).toBe(true);
  expect($('#publishAtInput')).toBeNull();
  const gala = [...document.querySelectorAll('.content-card')].find(card => card.textContent.includes('Gala'));
  expect(gala.querySelector('.status-badge').textContent).toBe('Approved & scheduled');
  expect(gala.querySelector('.content-publish-time').textContent).toMatch(/^Goes live: /);
  fireEvent.change($('#titleInput'), { target: { value: 'Later' } });
  fireEvent.click($('input[name="publishTiming"][value="later"]'));
  fireEvent.change($('#publishAtInput'), { target: { value: '2001-01-01T10:00' } });
  await act(async () => {
    fireEvent.submit($('#contentForm'));
  });
  expect($('#formFeedback').textContent).toBe('Choose a publication time in the future.');
  expect(sent).toEqual([]);
  fireEvent.change($('#publishAtInput'), { target: { value: '2030-01-05T10:00' } });
  await act(async () => {
    fireEvent.submit($('#contentForm'));
  });
  await settle();
  expect(sent[0].body.publishAt).toBe(new Date('2030-01-05T10:00').toISOString());
  expect($('input[name="publishTiming"][value="approval"]').checked).toBe(true);
});

test('an approved event that waits for a report says so and links to it, and the form still sends new events', async () => {
  content = [
    { id: 5, type: 'event', title: 'Held', status: 'scheduled', date: '2026-12-30' },
    { id: 6, type: 'event', title: 'Timed', status: 'scheduled', date: '2026-12-30', publishAt: new Date(Date.now() + 864e5).toISOString() }
  ];
  const answer = window.fetch;
  window.fetch = async (url, init) =>
    String(url) === '/api/post-event-reports/block-status'
      ? reply({
          blocked: true,
          message: 'They go live after the report.',
          pendingReports: [
            { title: 'Expo', statusLabel: 'Report Required', link: '/pages/post-event-reports.html?club=1&event=request%3A1' }
          ]
        })
      : answer(url, init);
  render(<EventForm />);
  await settle();
  expect($('.post-event-block-banner strong').textContent).toBe('Your new events are waiting for a report');
  expect($('.post-event-block-banner a').textContent).toBe('Expo — Report Required');
  const labels = [...document.querySelectorAll('.status-badge')].map(node => node.textContent);
  expect(labels).toEqual(['Approved · waiting for your event report', 'Approved & scheduled']);
  expect(document.querySelectorAll('.content-report-wait a')).toHaveLength(1);
  expect($('.content-report-wait a').getAttribute('href')).toBe('/pages/post-event-reports.html');
  expect($('#contentForm button[type="submit"], #contentForm .primary-btn').disabled).toBe(false);
});

test('a head given Events manages events like the president, and only events', async () => {
  session = {
    authenticated: true,
    club: { name: 'Robotics', role: 'head', committee: 'PR', contentTypes: ['event'], permissions: ['events'] }
  };
  render(<EventForm />);
  await settle();
  expect($('#contentLayout').hidden).toBe(false);
  expect($('#studioTitle').textContent).toBe('Robotics — Event Studio');
  const links = [...document.querySelectorAll('a[href^="/pages/"]')].map(link => link.textContent);
  expect(links).toContain('Events');
  for (const name of ['Feed', 'Sponsors', 'Booths']) expect(links).not.toContain(name);
  cleanup();
  // Entry permits stay closed without their own permission, and open with it.
  render(<PermitForm />);
  await settle();
  expect($('#contentLayout').hidden).toBe(true);
  cleanup();
  session.club = { ...session.club, contentTypes: ['entry_permit'], permissions: ['entry_permits'] };
  render(<PermitForm />);
  await settle();
  expect($('#contentLayout').hidden).toBe(false);
});

test('a head without permissions or tasks still gets no studio', async () => {
  session = { authenticated: true, club: { name: 'Robotics', role: 'head', committee: 'PR' } };
  render(<EventForm />);
  await settle();
  expect($('#contentLayout').hidden).toBe(true);
  expect($('#sessionMessage').textContent).toBe('No tasks for you.');
});

test('a request waiting for its first approval has a Delete button, also for the Head of Media; an approved one does not', async () => {
  session = { authenticated: true, club: { name: 'Robotics', role: 'head', committee: 'Media', canManageContent: true } };
  content = [
    { id: 5, type: 'event', title: 'New expo', status: 'pending_supervisor', workflow: { revision: 3 }, canDelete: true },
    { id: 6, type: 'event', title: 'Accepted expo', status: 'pending_pr', workflow: { revision: 4 }, canDelete: false }
  ];
  let asked;
  window.miuConfirmAction = async question => {
    asked = question;
    return true;
  };
  render(<ClubContentBody />);
  render(<ClubContent />);
  await settle();
  expect([...document.querySelectorAll('[data-delete]')].map(button => button.dataset.delete)).toEqual(['5']);
  await act(async () => {
    fireEvent.click($('[data-delete="5"]'));
  });
  await settle();
  expect(asked).toMatchObject({ title: 'Delete “New expo”?', confirm: 'Delete', danger: true });
  expect(sent.map(item => [item.method, item.path])).toEqual([['DELETE', '/api/workflow/requests/content/5?revision=3']]);
});
