import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import { countMissingHeads, countWaitingMembers } from '../../client/lib/club-menu-counts.js';
import {
  initializeCommitteeHeads,
  loadCommitteeHeads,
  loadVicePresidents
} from '../../client/components/club-dashboard/committee-heads-controls.jsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// A small server: what it answers is in `now`, what it was asked is in `calls`.
function open({ heads = [], committees = [], people = [], refuse = {} } = {}) {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  const get = id => container.querySelector('#' + id),
    now = { heads, committees, people, refuse },
    calls = [];
  const lists = {
    '/api/club/heads': () => now.heads,
    '/api/club/committees': () => ({ committees: now.committees, needCommittee: 0 }),
    '/api/club/vice-presidents': () => now.people
  };
  const update = vi.fn(),
    ask = vi.fn(async () => true);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, options = {}) => {
      const method = options.method || 'GET';
      if (method === 'GET') return { ok: true, status: 200, json: async () => lists[url]() };
      const call = [method, url, ...(options.body ? [JSON.parse(options.body)] : [])],
        message = now.refuse[method + ' ' + url];
      calls.push(call);
      if (message) return { ok: false, status: 409, json: async () => ({ message }) };
      return { ok: true, status: 200, json: async () => now.answer?.(call) || {} };
    })
  );
  vi.stubGlobal('committeeHeadList', get('committeeHeadList'));
  vi.stubGlobal('committeeHeadFeedback', get('committeeHeadFeedback'));
  vi.stubGlobal('dashboardUnread', { update });
  vi.stubGlobal('miuConfirmAction', ask);
  initializeCommitteeHeads();
  return {
    get,
    now,
    calls,
    update,
    ask,
    button: (host, text) => [...host.querySelectorAll('button')].find(item => item.textContent === text)
  };
}
const design = { committee: 'Design', status: 'full', heads: [{ email: 'head@example.test', title: 'Co-Head' }], members: 3 };

test('the numbers in the menu count only what is missing', () => {
  const update = vi.fn();
  vi.stubGlobal('dashboardUnread', { update });
  countMissingHeads([design, { committee: 'Media', heads: [] }]);
  countWaitingMembers([{ email: 'in@example.test' }, { email: 'waits@example.test', unassignedFrom: 'PR' }]);
  expect(update.mock.calls).toEqual([
    ['committeeHeads', ['Media']],
    ['clubMembers', ['waits@example.test']]
  ]);
});

test('committee head editing and availability preserve requests, feedback and empty states', async () => {
  const { get, now, calls, update, button } = open({
    heads: [{ committee: 'Design', email: 'head@example.test', title: 'Co-Head' }],
    committees: [design]
  });
  const list = get('committeeHeadList');
  await act(() => loadCommitteeHeads());
  expect(list.querySelector('strong').textContent).toBe('Design Co-Head');
  expect(get('committeeHeadCount').textContent).toBe('1 committee');
  expect(update).toHaveBeenLastCalledWith('committeeHeads', []); // nothing is missing
  const select = get('presidentCommitteeAvailability').querySelector('select');
  expect(select.value).toBe('full');
  fireEvent.change(select, { target: { value: 'closed' } });
  await act(async () => {
    fireEvent.click(get('saveCommitteeAvailabilityBtn'));
  });
  expect(get('committeeAvailabilityFeedback').textContent).toBe('Committee availability saved.');
  expect(calls.at(-1)).toEqual(['PUT', '/api/club/committee-availability', { committees: [{ committee: 'Design', status: 'closed' }] }]);

  fireEvent.click(button(list, 'Edit'));
  const edit = list.querySelector('form');
  expect(edit.elements.email.value).toBe('head@example.test');
  fireEvent.input(edit.elements.committee, { target: { value: 'Studio' } });
  Object.assign(now, { heads: [], committees: [] });
  await act(async () => {
    fireEvent.submit(edit);
  });
  expect(calls.at(-1)).toEqual([
    'PATCH',
    '/api/club/heads/head%40example.test',
    { committee: 'Studio', email: 'head@example.test', title: 'co_head' }
  ]);
  expect(get('committeeHeadFeedback').textContent).toContain('existing applications moved');
  expect(list.textContent).toBe('No committee heads have been added yet.');
  expect(get('presidentCommitteeAvailability').textContent).toBe('No committees yet.');
});

test('a committee is added, chosen for its new head, and removed after a clear question', async () => {
  const { get, now, calls, ask, button } = open({ committees: [design, { committee: 'Writers', status: '', heads: [], members: 1 }] });
  const changed = vi.fn();
  window.addEventListener('miu:committees-changed', changed);
  await act(() => loadCommitteeHeads());
  const panel = get('presidentCommitteeAvailability'),
    form = get('createCommitteeForm'),
    feedback = get('committeeAvailabilityFeedback'),
    choices = () => [...get('committeeHeadName').options].map(option => option.value);
  expect(
    [...panel.querySelectorAll('.committee-head-details')].map(item =>
      [...item.querySelectorAll('strong, .committee-head-perms, .committee-title-line + *')].map(line => line.textContent)
    )
  ).toEqual([
    ['Design', '3 members', 'Co-Head: head@example.test'],
    ['Writers', '1 member', 'No head yet']
  ]);
  expect(choices()).toEqual(['', 'Design', 'Writers']);
  // A committee only its members have can be offered to students.
  now.answer = ([, , body]) => ({ committee: body.committee });
  await act(async () => {
    fireEvent.click(button(panel, 'Add to form'));
  });
  expect(calls.at(-1)).toEqual(['POST', '/api/club/committees', { committee: 'Writers' }]);

  now.refuse['POST /api/club/committees'] = 'Design is already a committee of this club.';
  form.elements.committee.value = 'design';
  await act(async () => {
    fireEvent.submit(form);
  });
  expect([feedback.textContent, feedback.classList.contains('is-error'), form.elements.committee.value]).toEqual([
    'Design is already a committee of this club.',
    true,
    'design'
  ]);
  now.refuse = {};
  now.committees = [design, { committee: 'Podcast', status: 'open', heads: [], members: 0 }];
  form.elements.committee.value = 'Podcast';
  await act(async () => {
    fireEvent.submit(form);
  });
  expect(feedback.textContent).toContain('Podcast was added.');
  expect([form.elements.committee.value, get('committeeHeadName').value]).toEqual(['', 'Podcast']);
  expect(changed).toHaveBeenCalledTimes(2);

  const remove = () =>
    act(async () => {
      fireEvent.click(panel.querySelector('[aria-label="Remove the Design committee"]'));
    });
  ask.mockResolvedValueOnce(false);
  const before = calls.length;
  await remove();
  expect(calls.length).toBe(before);
  expect(ask.mock.calls[0][0]).toMatchObject({ title: 'Remove the Design committee?', danger: true });
  expect(ask.mock.calls[0][0].list.join(' ')).toMatch(/3 members stay in the club as General members.*head@example\.test loses/);
  now.committees = [];
  now.answer = () => ({ committee: 'Design', moved: 3, heads: 1 });
  await remove();
  expect(calls.at(-1)).toEqual(['DELETE', '/api/club/committees/Design']);
  expect(feedback.textContent).toBe('Design was removed. 3 members need a new committee: open Club members to choose one.');
  expect(changed).toHaveBeenCalledTimes(3);
  window.removeEventListener('miu:committees-changed', changed);
});

test('a status chosen before a search is still saved', async () => {
  const names = ['Design', 'Podcast', 'Media', 'PR', 'HR'];
  const { get, calls } = open({ committees: names.map(committee => ({ committee, status: 'open', heads: [], members: 0 })) });
  await act(() => loadCommitteeHeads());
  const panel = get('presidentCommitteeAvailability'),
    search = panel.querySelector('input[type=search]');
  const shown = () =>
    [...panel.querySelectorAll('.committee-head-row')]
      .filter(row => row.style.display !== 'none')
      .map(row => row.querySelector('strong').textContent);
  fireEvent.change(panel.querySelector('[data-committee=Design]'), { target: { value: 'full' } });
  fireEvent.input(search, { target: { value: 'podc' } });
  expect(shown()).toEqual(['Podcast']);
  fireEvent.input(search, { target: { value: 'nothing' } });
  expect([shown(), panel.textContent.includes('No committees match that search.')]).toEqual([[], true]);
  await act(async () => {
    fireEvent.click(get('saveCommitteeAvailabilityBtn'));
  });
  expect(calls.at(-1)[2].committees.map(item => [item.committee, item.status])).toEqual(
    names.map(name => [name, name === 'Design' ? 'full' : 'open'])
  );
});

test('permissions open in the site popup under the names of the tools, and a refusal stays in it', async () => {
  const head = {
    committee: 'PR',
    title: 'Head',
    email: 'head.pr@miuegypt.edu.eg',
    permissions: ['events', 'media'],
    already: { attendance: true }
  };
  const { get, now, calls, button } = open({ heads: [head], committees: [] });
  const list = get('committeeHeadList'),
    dialog = () => list.querySelector('dialog.site-dialog'),
    chosen = () => [...dialog().querySelectorAll('input:checked')].map(input => input.value);
  await act(() => loadCommitteeHeads());
  expect(list.querySelector('.committee-head-perms').textContent).toBe('Also manages: Events, Feed');
  expect(dialog()).toBeNull();
  fireEvent.click(button(list, 'Permissions'));
  expect(dialog().hasAttribute('open')).toBe(true);
  expect(dialog().querySelector('.modal-close-rail .site-dialog-close')).not.toBeNull();
  expect(
    [...dialog().querySelectorAll('section')].map(group => [
      group.getAttribute('aria-label'),
      ...[...group.querySelectorAll('strong')].map(item => item.textContent)
    ])
  ).toEqual([
    ['Content Studio', 'Events', 'Feed', 'Sponsors', 'Booths', 'Entry permits'],
    ['Club team', 'Attendance', 'Members', 'Recruitment', 'Speakers']
  ]);
  expect([...dialog().querySelectorAll('.site-dialog-point')].map(item => item.textContent).join()).toContain('Already manages attendance');
  expect(chosen()).toEqual(['events', 'media']);

  // Everything of one group at once, and closing without saving changes nothing.
  fireEvent.click(button(dialog(), 'Turn all on'));
  expect(chosen()).toEqual(['events', 'media', 'sponsors', 'booths', 'entry_permits']);
  fireEvent.click(button(dialog(), 'Cancel'));
  expect([dialog(), calls]).toEqual([null, []]);
  fireEvent.click(button(list, 'Permissions'));
  expect(chosen()).toEqual(['events', 'media']);
  fireEvent.click(dialog().querySelector('input[value=speakers]'));
  fireEvent.click(dialog().querySelector('input[value=events]'));
  now.refuse['PUT /api/club/heads/head.pr%40miuegypt.edu.eg/permissions'] = 'Try again.';
  await act(async () => {
    fireEvent.submit(dialog().querySelector('form'));
  });
  expect(dialog().querySelector('[role=alert]').textContent).toBe('Try again.');
  now.refuse = {};
  now.heads = [{ ...head, permissions: ['media', 'speakers'] }];
  await act(async () => {
    fireEvent.submit(dialog().querySelector('form'));
  });
  expect(calls.at(-1)).toEqual(['PUT', '/api/club/heads/head.pr%40miuegypt.edu.eg/permissions', { permissions: ['media', 'speakers'] }]);
  expect(dialog()).toBeNull();
  expect(list.querySelector('.committee-head-perms').textContent).toBe('Also manages: Feed, Speakers');
  expect(get('committeeHeadFeedback').textContent).toContain('Permissions saved');
});

test('the president adds and removes a vice president, and sees a refusal', async () => {
  const email = 'vice@miuegypt.edu.eg';
  const { get, now, calls } = open({ refuse: { 'POST /api/club/vice-presidents': 'Already the vice president of another club.' } });
  await act(() => loadVicePresidents());
  const list = get('vicePresidentList'),
    form = get('createVicePresidentForm');
  expect(list.textContent).toBe('No vice presidents have been added yet.');

  form.elements.email.value = email;
  await act(async () => {
    fireEvent.submit(form);
  });
  expect(get('vicePresidentFeedback').textContent).toBe('Already the vice president of another club.');
  expect(form.elements.email.value).toBe(email);
  Object.assign(now, { refuse: {}, people: [{ email }], answer: () => ({ email }) });
  await act(async () => {
    fireEvent.submit(form);
  });
  expect(calls.at(-1)).toEqual(['POST', '/api/club/vice-presidents', { email }]);
  expect(list.textContent).toContain(email);
  expect(get('vicePresidentFeedback').classList.contains('is-error')).toBe(false);

  now.people = [];
  await act(async () => {
    fireEvent.click(list.querySelector('.delete-btn'));
  });
  expect(calls.at(-1)).toEqual(['DELETE', '/api/club/vice-presidents/vice%40miuegypt.edu.eg']);
  expect(list.textContent).toBe('No vice presidents have been added yet.');
});
