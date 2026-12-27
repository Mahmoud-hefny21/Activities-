import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Detail } from '../../client/components/staff/requests-board.jsx';
import * as eventForm from '../../client/views/pages/event-form.jsx';
import * as feedForm from '../../client/views/pages/feed-form.jsx';
import * as boothForm from '../../client/views/pages/booth-form.jsx';
import * as sponsorForm from '../../client/views/pages/sponsor-form.jsx';

beforeEach(() => {
  window.MiuUI = { plainWords: value => value, facultyAdvisorText: value => value };
  window.FeedMedia = { isVideo: () => false };
  vi.stubGlobal(
    'fetch',
    vi.fn(async url => ({
      ok: true,
      status: 200,
      json: async () =>
        String(url).includes('stories')
          ? { stories: [], shareable: [] }
          : String(url).includes('session')
            ? { authenticated: true, club: { name: 'Robotics', role: 'president' } }
            : []
    }))
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const request = blocked => ({
  title: 'Club event',
  clubName: 'Club One',
  status: 'review',
  type: 'event',
  fields: [],
  values: {},
  actions: [],
  collaborators: [],
  history: [],
  attachments: [],
  eligibleReviewers: [],
  canResubmit: false,
  workflow: {
    state: 'review',
    stageId: 'pr',
    revision: 1,
    definitionVersion: 1,
    revisionFields: [],
    history: [],
    blocked,
    definition: {
      stages: [
        { id: 'pr', name: 'PR', roles: ['pr'], enabled: true, permissions: {}, reviewFields: [], editableFields: [], escalationTargets: [] }
      ]
    }
  }
});

test.each([
  [{ reason: 'no_reviewers' }, 'No eligible reviewers are available.'],
  [{ reason: 'assigned', assignedEmails: ['a@miuegypt.edu.eg'] }, 'The assigned reviewers cannot complete this stage.'],
  [{ reason: 'other' }, 'Not enough eligible reviewers for this request.']
])('a request waiting for reviewers opens and says why (%o)', async (blocked, message) => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, status: 200, json: async () => request(blocked) }))
  );
  const { container } = render(<Detail kind="content" id="1" onReady={() => {}} onError={() => {}} />);
  await act(async () => {});
  expect(container.querySelector('.workflow-instruction').textContent).toContain(message);
});

test.each([
  ['event', eventForm],
  ['feed', feedForm],
  ['booth', boothForm],
  ['sponsor', sponsorForm]
])('every field of the %s form has a label', async (name, page) => {
  const { container } = render(<page.App />);
  await act(async () => {});
  const fields = [...container.querySelectorAll('input:not([type=hidden]), select, textarea')];
  expect(fields.length).toBeGreaterThan(3);
  expect(fields.filter(field => !field.labels.length && !field.getAttribute('aria-label')).map(field => field.id)).toEqual([]);
});
