// A request can be deleted for good by the administrator and its approval team: from the list, from its own page and
// from the review cards. Its page shows the short facts first, then the long texts and pictures.
import { afterEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { Board, Detail } from '../../client/components/staff/requests-board.jsx';

const field = (id, label, kind = 'text') => ({ id, label, kind });
const stage = {
  id: 'pr',
  name: 'PR',
  roles: ['pr'],
  enabled: true,
  editableFields: [],
  escalationTargets: [],
  permissions: { pr: ['approve'] }
};
const detail = {
  kind: 'content',
  id: '7',
  title: 'Booth day',
  type: 'event',
  clubName: 'Club One',
  canDelete: true,
  actions: [],
  fields: [
    field('title', 'Title'),
    field('description', 'Description', 'textarea'),
    field('date', 'Date', 'date'),
    field('image', 'Image', 'image')
  ],
  values: { title: 'Booth day', description: 'Long text', date: '2030-10-05' },
  workflow: {
    state: 'review',
    stageId: 'pr',
    revision: 2,
    definitionVersion: 1,
    definition: { stages: [stage] },
    history: [],
    revisionFields: []
  }
};
const row = {
  kind: 'content',
  id: '7',
  title: 'Booth day',
  type: 'event',
  clubName: 'Club One',
  state: 'review',
  stage: 'PR',
  roles: ['pr'],
  assignedEmails: [],
  revision: 2,
  canDelete: true
};
let sent, items;
function open(element, confirmed = true) {
  sent = [];
  window.miuConfirmAction = vi.fn(async () => confirmed);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, options = {}) => {
      if (options.method === 'DELETE') {
        sent.push(url);
        items = [];
        return { ok: true, json: async () => ({ deleted: true }) };
      }
      return { ok: true, json: async () => structuredClone(url.includes('?') ? { total: items.length, items, filters: {} } : detail) };
    })
  );
  return render(element);
}
const settle = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve));
  });
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete window.miuConfirmAction;
});

test('a request page lists short facts before wide ones, and Delete removes it after one question', async () => {
  const { container } = open(<Detail kind="content" id="7" />);
  await settle();
  expect(
    [...container.querySelectorAll('.workflow-grid > label')].map(label => [
      label.firstChild.textContent,
      label.classList.contains('is-wide')
    ])
  ).toEqual([
    ['Date', false],
    ['Description', true]
  ]);
  expect(container.querySelector('h2').textContent).toBe('Booth day');
  expect(container.querySelector('.request-not-filled').textContent).toBe('Not filled in: Image');
  await act(async () => {
    fireEvent.click(container.querySelector('[data-workflow-delete]'));
  });
  await settle();
  expect(window.miuConfirmAction.mock.calls[0][0]).toMatchObject({ title: 'Delete “Booth day” for good?', danger: true });
  expect(sent).toEqual(['/api/workflow/requests/content/7?revision=2']);
  expect(container.textContent).toContain('“Booth day” was deleted.');
});

test('the list deletes a row only when allowed and only after the answer is yes', async () => {
  items = [row, { ...row, id: '8', title: 'Other club', canDelete: false }];
  const { container } = open(<Board context={{ embedNotifications: false }} />, false);
  await settle();
  const buttons = () => container.querySelectorAll('.workflow-delete');
  expect(buttons()).toHaveLength(1);
  await act(async () => {
    fireEvent.click(buttons()[0]);
  });
  expect(sent).toEqual([]);
  window.miuConfirmAction = async () => true;
  await act(async () => {
    fireEvent.click(buttons()[0]);
  });
  await settle();
  expect(sent).toEqual(['/api/workflow/requests/content/7?revision=2']);
  expect(container.textContent).toContain('No requests match these filters.');
});
