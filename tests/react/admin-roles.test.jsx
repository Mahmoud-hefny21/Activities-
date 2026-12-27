import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { Roles } from '../../client/components/admin/admin-roles.jsx';
import { closeAdmin, openAdmin, settle, text } from './admin-page.jsx';

const URL = '/api/admin/custom-roles',
  email = 'reviewer@example.test';
const base = {
  roles: [],
  modules: ['requests', 'notifications'],
  types: ['event'],
  permissions: ['approve', 'reject'],
  clubs: [{ id: 1, name: 'Coding Club' }]
};
const role = {
  key: 'custom_review',
  version: 3,
  name: 'Review team',
  description: '',
  enabled: true,
  scope: 'clubs',
  modules: ['requests', 'notifications'],
  requestTypes: ['event'],
  permissions: ['approve'],
  members: [{ email, clubIds: [1] }]
};
const open = async (answers, address = 'new') => {
  history.replaceState(null, '', '/admin/custom-roles?role=' + address);
  return openAdmin('custom-roles', { '/api/admin/club-members': [], ...answers }, <Roles />);
};
const get = selector => document.querySelector('#roleForm ' + selector);
const click = async node => {
  await act(async () => fireEvent.click(node));
  await settle();
};
const submit = async () => {
  await act(async () => fireEvent.submit(document.getElementById('roleForm')));
  await settle();
};
afterEach(closeAdmin);

it('adds a role with the staff and the clubs of each', async () => {
  let saved = base;
  const { host, writes } = await open({
    [URL]: () => saved,
    ['POST ' + URL]: () => {
      saved = { ...base, roles: [role] };
      return { key: role.key };
    }
  });
  expect(text(host)).toContain('No custom roles yet');
  fireEvent.change(get('[name="name"]'), { target: { value: 'Review team' } });
  fireEvent.change(get('[name="email"]'), { target: { value: email } });
  await click(get('[name="clubIds"]'));
  await submit();
  expect(writes()[0]).toMatchObject({
    method: 'POST',
    url: URL,
    body: {
      name: 'Review team',
      scope: 'clubs',
      enabled: true,
      modules: ['requests', 'notifications'],
      requestTypes: ['event'],
      members: [{ email, clubIds: [1] }]
    }
  });
  expect(document.getElementById('roleForm')).toBeNull();
  expect(text(host.querySelector('tbody'))).toContain('Review team');
});

it('sends the version, leaves out what no longer counts and keeps the form when the server refuses', async () => {
  const { writes } = await open(
    {
      [URL]: { ...base, roles: [{ ...role, usedBy: [{ workflow: 'event approval', stage: 'Faculty Advisor' }] }] },
      [`PUT ${URL}/custom_review`]: new Error('Already changed.')
    },
    'custom_review'
  );
  expect(text(get('.ad-notice'))).toContain('Used in “Faculty Advisor” (event approval)');
  fireEvent.change(get('[name="scope"]'), { target: { value: 'global' } });
  await click(get('[name="modules"][value="requests"]'));
  expect(get('[name="clubIds"]')).toBeNull();
  expect(get('[name="permissions"]')).toBeNull();
  await submit();
  expect(writes()[0].body).toMatchObject({
    version: 3,
    scope: 'global',
    modules: ['notifications'],
    requestTypes: [],
    permissions: [],
    members: [{ email, clubIds: [] }]
  });
  expect(text(screen.getByRole('alert'))).toBe('Already changed.');
  expect(get('[name="scope"]').value).toBe('global');
});

it('asks before deleting, takes the staff out first and shows why the server refuses', async () => {
  const { writes } = await open(
    {
      [URL]: { ...base, roles: [role] },
      [`PUT ${URL}/custom_review`]: { version: 4 },
      [`DELETE ${URL}/custom_review`]: new Error('It is still used in approval stages.')
    },
    'custom_review'
  );
  window.miuConfirmAction.mockResolvedValueOnce(false);
  await click(screen.getByRole('button', { name: 'Delete' }));
  expect(writes()).toHaveLength(0);
  await click(screen.getByRole('button', { name: 'Delete' }));
  expect(writes()[0].body).toMatchObject({ version: 3, name: role.name, members: [] });
  expect(writes()[1].body).toEqual({ version: 4 });
  expect(text(screen.getByRole('alert'))).toContain('still used');
});

it('a role in an approval stage is not deleted, and one in no stage says so', async () => {
  const { writes } = await open(
    { [URL]: { ...base, roles: [{ ...role, usedBy: [{ type: 'event', workflow: 'event approval', stage: 'Dean' }] }] } },
    'custom_review'
  );
  await click(screen.getByRole('button', { name: 'Delete' }));
  expect(writes()).toHaveLength(0);
  expect(text(screen.getByRole('alert'))).toContain('“Dean” (Events)');
});
