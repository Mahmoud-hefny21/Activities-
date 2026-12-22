import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/templates/admin-dashboard-v2.jsx';
import { CustomRoles } from '../../client/components/admin-hosted.jsx';

const base = { roles: [], modules: ['requests', 'notifications'], types: ['event'], permissions: ['approve', 'reject'],
  clubs: [{ id: 1, name: 'Coding Club' }] };
const role = {
  key: 'custom_review', version: 3, name: 'Review team', description: '', enabled: true,
  scope: 'clubs', modules: ['requests', 'notifications'], requestTypes: ['event'], permissions: ['approve'],
  members: [{ email: 'reviewer@example.test', clubIds: [1] }]
};
const response = (data, ok = true) => ({ ok, json: async () => data });

let host;
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  host = undefined;
});

async function mount(fetch) {
  vi.stubGlobal('fetch', fetch);
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  host = container.querySelector('#toolContent');
  host.replaceChildren();
  await act(async () => { render(<CustomRoles />, { container: host }); });
  return selector => host.querySelector(selector);
}

test('renders the empty tool, saves the same form payload and loads the saved role', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(response(base))
    .mockResolvedValueOnce(response({ key: role.key })).mockResolvedValueOnce(response({ ...base, roles: [role] }));
  const get = await mount(fetch);
  expect(get('.custom-role-list').textContent).toBe('No custom roles yet. Create the first one below.');
  fireEvent.change(get('[name="name"]'), { target: { value: 'Review team' } });
  fireEvent.change(get('[name="email"]'), { target: { value: 'reviewer@example.test' } });
  fireEvent.click(get('[name="clubIds"]'));
  await act(async () => { fireEvent.submit(get('[data-role-form]')); });

  expect(fetch.mock.calls.map(([url, options]) => [url, options.method || 'GET'])).toEqual([
    ['/api/admin/custom-roles', 'GET'], ['/api/admin/custom-roles', 'POST'], ['/api/admin/custom-roles', 'GET']
  ]);
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({
    name: 'Review team', description: '', scope: 'clubs', enabled: true, modules: ['requests', 'notifications'],
    requestTypes: ['event'], permissions: ['approve', 'reject'], members: [{ email: 'reviewer@example.test', clubIds: [1] }]
  });
  expect(get('[data-role-form] button[type="submit"]').textContent).toBe('Save role');
  expect(get('[data-role-feedback]').textContent).toContain('Saved. The assigned staff');
});

test('editing keeps version, hides unused assignments and preserves the server error', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(response({ ...base, roles: [role] })).mockResolvedValueOnce(response({ message: 'Already changed.' }, false));
  const get = await mount(fetch);
  fireEvent.click(get('[data-edit-role="custom_review"]'));
  fireEvent.change(get('[name="scope"]'), { target: { value: 'global' } });
  fireEvent.click(get('[name="modules"][value="requests"]'));
  expect(get('[data-member-clubs]').hidden).toBe(true);
  expect(get('[data-review-settings]').hidden).toBe(true);
  fireEvent.click(get('[data-add-member]'));
  expect(host.querySelectorAll('[data-role-member]')).toHaveLength(2);
  fireEvent.click(host.querySelectorAll('[data-remove-member]')[1]);
  expect(host.querySelectorAll('[data-role-member]')).toHaveLength(1);
  await act(async () => { fireEvent.submit(get('[data-role-form]')); });
  expect(fetch.mock.calls[1][0]).toBe('/api/admin/custom-roles/custom_review');
  expect(fetch.mock.calls[1][1].method).toBe('PUT');
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toMatchObject({
    version: 3, scope: 'global', modules: ['notifications'], requestTypes: [],
    permissions: [], members: [{ email: 'reviewer@example.test', clubIds: [] }]
  });
  expect(get('[data-role-feedback]').className).toBe('workflow-error');
  expect(get('[data-role-feedback]').textContent).toBe('Already changed.');
  expect(get('[data-role-form] button[type="submit"]').disabled).toBe(false);
});

test('a role used by approval stages says where, and a refused change keeps the server explanation', async () => {
  const usedBy = [{ type: 'event', workflow: 'event approval', stageId: 'supervisor', stage: 'Faculty Advisor', permissions: ['approve'] }];
  const message = 'Review team is still used in approval stages that need what you are changing: "Faculty Advisor" in event approval (needs the role to stay active). Remove the role from those stages in Configure approval stages first.';
  const fetch = vi.fn().mockResolvedValueOnce(response({ ...base, roles: [{ ...role, usedBy }] })).mockResolvedValueOnce(response({ message, usedBy }, false));
  const get = await mount(fetch);
  expect(host.querySelector('[data-role-usage]')).toBeNull();
  fireEvent.click(get('[data-edit-role="custom_review"]'));
  expect(get('[data-role-usage]').textContent).toBe('Used in approval stages: "Faculty Advisor" in event approval. Remove it from those stages before turning it off or taking away what they need.');
  fireEvent.click(get('[name="enabled"]'));
  await act(async () => { fireEvent.submit(get('[data-role-form]')); });
  expect(JSON.parse(fetch.mock.calls[1][1].body).enabled).toBe(false);
  expect(get('[data-role-feedback]').className).toBe('workflow-error');
  expect(get('[data-role-feedback]').textContent).toBe(message);
});

test('a saved role has a Delete role button: it asks first, sends the version, and shows why the server refuses', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(response({ ...base, roles: [role] }))
    .mockResolvedValueOnce(response({ message: 'Review team cannot be deleted yet: 1 staff member is still assigned. Remove the staff first.' }, false))
    .mockResolvedValueOnce(response({ key: role.key, deleted: true })).mockResolvedValueOnce(response(base));
  const get = await mount(fetch);
  expect(get('[data-delete-role]')).toBeNull(); // a new role has nothing to delete
  fireEvent.click(get('[data-edit-role="custom_review"]'));
  vi.stubGlobal('confirm', vi.fn(() => false));
  await act(async () => { fireEvent.click(get('[data-delete-role]')); });
  expect(fetch).toHaveBeenCalledTimes(1);
  vi.stubGlobal('confirm', vi.fn(() => true));
  await act(async () => { fireEvent.click(get('[data-delete-role]')); });
  expect(get('[data-role-feedback]').textContent).toContain('still assigned');
  await act(async () => { fireEvent.click(get('[data-delete-role]')); });
  expect(fetch.mock.calls[2][0]).toBe('/api/admin/custom-roles/custom_review');
  expect(fetch.mock.calls[2][1].method).toBe('DELETE');
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({ version: 3 });
  expect(get('[data-role-feedback]').textContent).toBe('Role deleted. Its dashboard no longer exists.');
  expect(get('.custom-role-list').textContent).toBe('No custom roles yet. Create the first one below.');
});
