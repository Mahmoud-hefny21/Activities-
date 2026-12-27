import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { Requests, Stages, tidyStages } from '../../client/components/admin/admin-approvals.jsx';
import { Board } from '../../client/components/staff/requests-board.jsx';
import { closeAdmin, openAdmin, settle, text } from './admin-page.jsx';

const json = (data, ok = true) => ({ ok, json: async () => data });
const stage = {
  id: 'supervisor',
  name: 'Faculty Advisor',
  roles: ['custom_gone', 'pr'],
  enabled: true,
  next: '',
  resubmit: 'supervisor',
  approvalRule: 'any',
  permissions: { custom_gone: ['approve'], pr: ['approve'] },
  editableFields: ['title'],
  reviewFields: ['title'],
  escalationTargets: []
};
const admin = {
  definitions: [{ type: 'event', version: 4, config: { name: 'event approval', start: 'supervisor', enabled: true, stages: [stage] } }],
  roles: ['pr', 'dean'],
  roleLabels: { supervisor: 'Faculty Advisor', custom_gone: 'Review team (disabled)' },
  rolePermissions: { custom_gone: ['approve', 'comment'] },
  roleTypes: { custom_gone: ['event'] },
  actions: ['approve', 'reject', 'comment'],
  fields: { event: [{ id: 'title', label: 'Title', kind: 'text', maxLength: 140, required: true }] }
};
const board = {
  total: 1,
  page: 1,
  filters: { clubs: [], stages: [] },
  items: [
    {
      kind: 'content',
      id: '1',
      title: 'Club event',
      type: 'event',
      clubName: 'Club One',
      state: 'review',
      stage: 'Faculty Advisor',
      roles: ['custom_gone', 'custom_unnamed'],
      assignedEmails: [],
      updatedAt: '2035-01-01',
      resubmitted: false,
      revision: 1
    }
  ]
};

afterEach(closeAdmin);

test('the workflow editor shows a disabled role by name and lets the stage drop it', async () => {
  const { container, writes } = await openAdmin(
    'workflows',
    {
      '/api/admin/workflows': admin,
      'PUT /api/admin/workflows/event': body => ({ ...admin.definitions[0], version: 5, config: body.config })
    },
    <Stages />
  );
  const get = selector => container.querySelector(selector);
  expect(get('[data-reviewer-summary]').textContent).toBe('Review team (disabled), Public Relations');
  const box = get('input[name="roles"][value="custom_gone"]');
  expect(box.checked).toBe(true);
  expect(box.parentElement.textContent).toBe('Review team (disabled)');
  expect(get('[data-permission-role="custom_gone"] legend').textContent).toBe('Review team (disabled) can');
  expect(container.querySelectorAll('[data-permission-role="custom_gone"] input[type="checkbox"]')).toHaveLength(2);
  fireEvent.click(box);
  expect(get('[data-reviewer-summary]').textContent).toBe('Public Relations');
  expect(get('input[name="roles"][value="custom_gone"]')).toBeNull();
  expect(get('[data-permission-role="custom_gone"]')).toBeNull();
  await act(async () => {
    fireEvent.submit(get('form'));
  });
  await settle();
  expect(writes()[0].body.version).toBe(4);
  expect(writes()[0].body.config.stages[0].roles).toEqual(['pr']);
  expect(get('.ad-savebar')).toBeNull();
  expect(get('[data-reviewer-summary]').textContent).toBe('Public Relations');
});

test('the approval board names custom roles and never prints an internal role key', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => json({ ...board, roleLabels: { custom_gone: 'Review team (disabled)' } }))
  );
  const { container } = render(<Board context={{ modules: ['requests'], embedNotifications: false }} />);
  await act(async () => {});
  const note = container.querySelector('[data-workflow-results] .workflow-note');
  expect(note.textContent).toBe('Waiting for: Review team (disabled), Custom role');
  expect(container.textContent).not.toContain('custom_');
});

test('moving a stage keeps the hand-over in the shown order, and adding one leads to it', async () => {
  const second = { ...stage, id: 'dean', name: 'Dean', roles: ['dean'], permissions: { dean: ['approve'] }, resubmit: 'dean' };
  const two = {
    ...admin,
    definitions: [{ ...admin.definitions[0], config: { ...admin.definitions[0].config, stages: [{ ...stage, next: 'dean' }, second] } }]
  };
  const { container, writes } = await openAdmin(
    'workflows',
    { '/api/admin/workflows': two, 'PUT /api/admin/workflows/event': body => ({ type: 'event', version: 5, config: body.config }) },
    <Stages />
  );
  await act(async () => {
    fireEvent.click([...container.querySelectorAll('[data-stage="dean"] .ad-menu-list button')].find(button => text(button) === 'Move up'));
  });
  await act(async () => {
    fireEvent.click([...container.querySelectorAll('button')].find(button => text(button) === 'Add stage'));
  });
  await act(async () => {
    fireEvent.submit(container.querySelector('.ad-stages'));
  });
  const { start, stages } = writes()[0].body.config;
  expect([start, ...stages.map(item => item.next)]).toEqual(['dean', 'supervisor', stages[2].id, '']);
});

test('stuck requests come first, name what is missing and tell the sidebar', async () => {
  const heard = vi.fn();
  document.addEventListener('miu:blocked-inbox-loaded', heard);
  const item = {
    key: 'k',
    kind: 'content',
    id: '7',
    title: 'Club event',
    type: 'event',
    clubName: 'Club One',
    stage: 'Dean',
    blocked: { missingRoles: ['dean'], assignedEmails: ['gone@miuegypt.edu.eg'] }
  };
  const { host } = await openAdmin(
    'blocked-requests',
    {
      '/api/admin/workflows/blocked': { total: 1, keys: ['k'], items: [item] },
      '/api/workflow/requests': { ...board, items: [] },
      '/api/': { items: [], notifications: [], total: 0 }
    },
    <Requests />
  );
  document.removeEventListener('miu:blocked-inbox-loaded', heard);
  expect(text(host.querySelector('.ad-missing-note'))).toContain('gone@miuegypt.edu.eg');
  expect(host.querySelector('a[href="/admin/staff?email=new&role=dean"]')).not.toBeNull();
  expect(host.querySelector('a[href="/pages/workflow.html?kind=content&id=7"]')).not.toBeNull();
  expect(heard.mock.calls[0][0].detail).toMatchObject({ total: 1, keys: ['k'] });
});

test('moving, turning off or removing a stage leaves nothing the server refuses', () => {
  const make = (id, next, more = {}) => ({
    id,
    next,
    enabled: true,
    resubmit: id,
    editableFields: ['title'],
    escalationTargets: [],
    ...more
  });
  const [first, second, last] = tidyStages([
    make('a', 'b', { resubmit: 'gone', escalationTargets: ['b', 'c', 'gone'] }),
    make('b', 'c', { enabled: false }),
    make('c', '', { resubmit: 'b', escalationTargets: ['a'], reviewFields: ['date'] })
  ]);
  expect([first.resubmit, first.escalationTargets]).toEqual(['a', ['c']]);
  expect(second.resubmit).toBe('b');
  expect([last.resubmit, last.escalationTargets, last.editableFields]).toEqual(['c', [], []]);
});

test('a role added to a stage can review at once, and a stage that forwards by itself asks for no corrections', async () => {
  const two = {
    ...admin,
    actions: ['approve', 'reject', 'request_changes', 'comment'],
    definitions: [
      {
        ...admin.definitions[0],
        config: {
          ...admin.definitions[0].config,
          stages: [
            { ...stage, roles: ['pr'], next: 'dean', permissions: { pr: ['approve', 'request_changes'] } },
            { ...stage, id: 'dean', name: 'Dean', roles: ['pr'], resubmit: 'dean' }
          ]
        }
      }
    ]
  };
  const { container, writes } = await openAdmin(
    'workflows',
    { '/api/admin/workflows': two, 'PUT /api/admin/workflows/event': body => ({ ...two.definitions[0], version: 5, config: body.config }) },
    <Stages />
  );
  const box = selector => container.querySelector('[data-stage="supervisor"] ' + selector);
  fireEvent.click(box('input[name="roles"][value="dean"]'));
  fireEvent.click(box('input[name="automatic"]'));
  await act(async () => {
    fireEvent.submit(container.querySelector('form'));
  });
  await settle();
  const saved = writes()[0].body.config.stages[0];
  expect(saved.permissions.dean).toContain('approve');
  expect([saved.automatic, saved.editableFields, Object.values(saved.permissions).flat().includes('request_changes')]).toEqual([
    true,
    [],
    false
  ]);
});
