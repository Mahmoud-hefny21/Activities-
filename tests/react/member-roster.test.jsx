import { act, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import { initializeMemberRoster, loadClubMembers } from '../../client/components/club-dashboard/member-roster-controls.jsx';

afterEach(() => vi.unstubAllGlobals());

test('club member roster keeps search, badge edits, removal feedback and interview intake', async () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  const get = id => container.querySelector('#' + id);
  const list = get('clubMemberList');
  const member = { id: 7, name: 'Test Member', email: 'student@example.test', committee: 'Media', position: 'Writer', memberType: 'new' };
  const response = { members: [member], committees: ['Media', 'Design'], badges: ['Writer'], totalCount: 5, canManage: true };
  const ok = data => ({ ok: true, json: async () => data });
  const fetch = vi.fn()
    .mockResolvedValueOnce(ok(response))
    .mockResolvedValueOnce(ok({ sections: [{ title: 'Intake', questions: [{ key: 'why', label: 'Why?', type: 'textarea', required: true }] }] }))
    .mockResolvedValueOnce({ ok: false, json: async () => ({ message: 'Badge unavailable' }) })
    .mockResolvedValueOnce(ok({ member: { ...member, position: 'Editor', committee: 'Design' } }))
    .mockResolvedValueOnce(ok(response))
    .mockResolvedValueOnce({ ok: false, json: async () => ({ message: 'Removal unavailable' }) })
    .mockResolvedValueOnce(ok({ deleted: true }))
    .mockResolvedValueOnce(ok({ ...response, members: [], committees: [], totalCount: 0 }));
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('state', { clubAccount: { role: 'president' } });
  get('memberManagerDialog').showModal = vi.fn(() => { get('memberManagerDialog').open = true; });
  initializeMemberRoster();
  await act(() => loadClubMembers(true));
  expect(get('memberRosterCount').textContent).toBe('1 listed \u00b7 5 total club members');
  expect(list.querySelector('.member-type-pill').textContent).toBe('Media committee');
  expect(list.querySelector('.member-roster-card p').textContent).toBe('Writer');

  fireEvent.input(get('memberSearchInput'), { target: { value: 'missing' } });
  expect(list.querySelector('article').hidden).toBe(true);
  expect(get('memberSearchStatus').textContent).toContain('No members match');
  fireEvent.keyDown(get('memberSearchInput'), { key: 'Escape' });
  expect(list.querySelector('article').hidden).toBe(false);
  // Closing the window, by the button or by Escape, clears the search for the next opening.
  fireEvent.input(get('memberSearchInput'), { target: { value: 'missing' } });
  get('memberManagerDialog').dispatchEvent(new Event('close'));
  expect(get('memberSearchInput').value).toBe('');
  expect(list.querySelector('article').hidden).toBe(false);
  expect(get('memberSearchStatus').hidden).toBe(true);

  await act(async () => { fireEvent.click(get('openMemberManagerBtn')); });
  expect(get('memberManagerDialog').showModal).toHaveBeenCalled();
  expect(get('directMemberInterviewQuestions').querySelector('textarea').required).toBe(true);

  fireEvent.click(list.querySelector('.secondary-btn'));
  let form = list.querySelector('form');
  expect(document.activeElement.name).toBe('position');
  // Opening the editor focuses the field but keeps the badge list closed until the person asks for it.
  expect(form.querySelector('.badge-combobox-menu')).toBeNull();
  fireEvent.click(form.elements.position);
  expect([...form.querySelectorAll('.badge-combobox-option')].map(option => option.textContent)).toEqual(['Writer', 'Member']);
  fireEvent.keyDown(form.elements.position, { key: 'Escape' });
  fireEvent.change(form.elements.committee, { target: { value: 'Design' } });
  fireEvent.change(form.elements.position, { target: { value: 'Editor' } });
  await act(async () => { fireEvent.submit(form); });
  expect(form.querySelector('.member-role-edit-error').textContent).toBe('Badge unavailable');
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({ position: 'Editor', committee: 'Design' });
  await act(async () => { fireEvent.submit(form); });
  expect(list.querySelector('.member-role-edit-form')).toBeNull();

  fireEvent.click(list.querySelector('.delete-btn'));
  form = list.querySelector('form');
  expect(document.activeElement.textContent).toBe('Cancel');
  await act(async () => { fireEvent.submit(form); });
  expect(form.querySelector('[role=alert]').textContent).toBe('Removal unavailable');
  await act(async () => { fireEvent.submit(form); });
  expect(list.textContent).toBe('No members yet. Add a member with their MIU email.');
  expect(fetch.mock.calls.map(([url, options]) => [url, options?.method || 'GET'])).toEqual([
    ['/api/club/members', 'GET'], ['/api/club/interview-form', 'GET'], ['/api/club/members/7', 'PATCH'],
    ['/api/club/members/7', 'PATCH'], ['/api/club/members', 'GET'], ['/api/club/members/7', 'DELETE'],
    ['/api/club/members/7', 'DELETE'], ['/api/club/members', 'GET']
  ]);
});

test('a badge saved while the list is loading still shows, cancel keeps the list, and the note explains titles', async () => {
  document.body.innerHTML = renderToStaticMarkup(<Body />);
  const list = document.getElementById('clubMemberList');
  const data = position => ({ members: [{ id: 7, name: 'Test Member', committee: 'IT', position }], committees: ['IT', 'PR'], badges: ['Member'], totalCount: 1, canManage: true });
  let position = 'Member', release;
  const fetch = vi.fn(async (_url, options) => {
    if (options?.method === 'PATCH') { position = JSON.parse(options.body).position; return { ok: true, json: async () => ({ member: { id: 7 } }) }; }
    const seen = position;
    if (release === null) await new Promise(resolve => { release = resolve; });
    return { ok: true, json: async () => data(seen) };
  });
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('state', { clubAccount: { role: 'president' } });
  await act(() => loadClubMembers(true));
  const edit = () => fireEvent.click(list.querySelector('.member-role-edit-btn'));
  edit();
  const calls = fetch.mock.calls.length;
  fireEvent.click([...list.querySelectorAll('.member-role-edit-form button')].find(button => button.textContent === 'Cancel'));
  expect(list.querySelector('form')).toBeNull();
  expect(fetch.mock.calls.length).toBe(calls);

  edit();
  const card = list.querySelector('article');
  fireEvent.change(list.querySelector('[name=position]'), { target: { value: 'Head of IT' } });
  expect(list.querySelector('.member-role-edit-note').textContent).toContain('opens the dashboard of the chosen committee');
  fireEvent.change(list.querySelector('[name=position]'), { target: { value: 'Vice President' } });
  expect(list.querySelector('.member-role-edit-note').textContent).toContain('opens the Vice President dashboard');
  fireEvent.change(list.querySelector('[name=position]'), { target: { value: 'Head of IT' } });
  window.loadVicePresidents = vi.fn();
  release = null; // a background refresh starts first and answers with the old badge
  let background;
  await act(async () => { background = loadClubMembers(true); await Promise.resolve(); });
  await act(async () => { fireEvent.submit(list.querySelector('form')); });
  await act(async () => { const done = release; release = undefined; done(); await background; await new Promise(resolve => setTimeout(resolve, 20)); });
  expect(list.querySelector('form')).toBeNull();
  expect(list.querySelector('.member-roster-card p').textContent).toBe('Head of IT');
  expect(window.loadVicePresidents).toHaveBeenCalled(); // the Vice Presidents list follows the badge
  delete window.loadVicePresidents;
  expect(list.querySelector('article')).toBe(card); // the list is refreshed in place, not rebuilt
});
