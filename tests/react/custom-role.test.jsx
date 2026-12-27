import { act, render } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { App, Body } from '../../client/views/dashboards/custom-role.jsx';

afterEach(() => {
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

async function open(role) {
  history.replaceState(null, '', '/dashboards/custom-role.html?role=custom_media');
  const items = [
    {
      kind: 'content',
      id: '1',
      title: 'Fair',
      type: 'event',
      clubName: 'Alpha',
      state: 'review',
      stage: 'Media check',
      roles: ['custom_media'],
      assignedEmails: []
    },
    {
      kind: 'content',
      id: '2',
      title: 'Talk',
      type: 'event',
      clubName: 'Alpha',
      state: 'review',
      stage: 'Dean',
      roles: ['dean'],
      assignedEmails: []
    }
  ];
  vi.stubGlobal(
    'fetch',
    vi.fn(async url => ({
      ok: true,
      status: 200,
      json: async () =>
        String(url).includes('custom-dashboard')
          ? {
              key: 'custom_media',
              name: 'Media Team',
              description: 'Checks photos',
              modules: ['requests', 'notifications'],
              permissions: ['approve', 'view_all'],
              types: ['event'],
              scope: 'global',
              stages: [],
              ...role
            }
          : String(url).includes('notifications')
            ? []
            : { total: 2, items, filters: { clubs: [], stages: [] } }
    }))
  );
  window.dashboardUnread = { update: vi.fn() };
  const page = render(<Body />);
  render(<App />);
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 20));
  });
  return page.container;
}

test('a role made by the administrator shows its name, its tools and its requests', async () => {
  const page = await open({ stages: [{ type: 'event', stage: 'Media check' }] });
  expect(page.querySelector('#committeeTitle').textContent).toBe('Media Team');
  expect([...page.querySelectorAll('.committee-sidebar-link:not([hidden])')].map(link => link.firstChild.textContent.trim())).toEqual([
    'Overview',
    'Approval requests',
    'Notifications',
    'Club messages'
  ]);
  expect(window.dashboardUnread.update).toHaveBeenCalledWith('requests', ['content1']);
  expect(page.querySelector('#customRequestsTotal').textContent).toBe('2');
  expect(page.querySelector('#customRequestsPanel').textContent).toContain('Fair');
});

test('a role in no approval stage says why there are no requests, and a tool it lacks stays hidden', async () => {
  const page = await open({ modules: ['requests'] });
  expect(page.querySelector('#sessionMessage').textContent).toContain('No approval stage uses this role yet');
  expect(page.querySelector('#customNotificationsLink').hidden).toBe(true);
});
