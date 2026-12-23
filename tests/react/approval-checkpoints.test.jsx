import { act, cleanup, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import { holdCheckpointSpace, loadClubReviewNotifications } from '../../client/components/club-dashboard/approval-checkpoints.jsx';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); });

test('club workflow checkpoints preserve permit routes, attendance, history, notifications and sync errors', async () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  const get = id => container.querySelector('#' + id);
  const panel = get('approvalCheckpointPanel');
  const track = get('approvalCheckpointTrack');
  const history = get('approvalCheckpointMoreList');
  const notice = get('clubReviewNotifications');
  const historyDialog = get('approvalCheckpointMoreDialog');
  notice.showModal = () => { notice.open = true; };
  notice.close = () => { notice.open = false; };
  const permit = {
    id: 7, type: 'entry_permit', title: 'Club entry', status: 'pending_pr', updatedAt: '2035-07-15',
    workflowHistory: [{ role: 'security', action: 'approve', createdAt: '2035-07-14' },
      { id: 13, role: 'pr', action: 'comment', comment: 'Confirmed', createdAt: '2035-07-15' }]
  };
  const completed = { id: 8, type: 'event', title: 'Old event', status: 'published', date: '2020-01-01' };
  const records = [{ itemType: 'event', eventRequestId: 9, eventTitle: 'Workshop', eventDate: '2035-07-01', approvalStatus: 'pending_sso' }];
  const ok = response => ({ ok: true, json: async () => response });
  const fetch = vi.fn()
    .mockResolvedValueOnce(ok([permit, completed])).mockResolvedValueOnce(ok(records))
    .mockResolvedValueOnce(ok([])).mockResolvedValueOnce(ok([]))
    .mockResolvedValueOnce({ ok: false, json: async () => ({ message: 'Offline' }) }).mockResolvedValueOnce(ok([]));
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('state', { clubAccount: { id: 1, role: 'president' } });
  vi.stubGlobal('formatSiteTime', () => '9:00 AM');

  await act(() => loadClubReviewNotifications());
  expect(panel.classList.contains('hidden')).toBe(false);
  expect(track.querySelector('.approval-request-state').textContent).toBe('Waiting for PR final approval');
  expect(track.querySelector('.is-current [aria-label]').getAttribute('aria-label')).toBe('PR final approval');
  expect(history.querySelector('.is-attendance .approval-request-state').textContent).toContain('Waiting for SSO');
  expect([...history.querySelectorAll('h3')].map(node => node.textContent)).toEqual(['In progress \u00b7 2', 'History \u00b7 1']);
  expect(get('approvalCheckpointMoreBtn').textContent).toBe('All requests \u00b7 3');
  expect(notice.open).toBe(true);
  expect(get('clubReviewNotificationList').textContent).toBe('Club entry: PR left a comment. Comment: Confirmed');
  get('dismissNotificationBtn').click();
  expect(notice.open).toBe(false);
  expect(JSON.parse(localStorage.getItem('miu-club-notifications-seen:1')).keys).toEqual(['7:13']);

  await act(() => loadClubReviewNotifications(false));
  expect(panel.classList.contains('hidden')).toBe(true);
  expect(track.childElementCount).toBe(0);
  expect(history.textContent).toBe('No requests yet.');
  expect(get('approvalCheckpointMoreBtn').classList.contains('hidden')).toBe(true);
  historyDialog.open = true;
  await act(() => loadClubReviewNotifications(false));
  expect(track.childElementCount).toBe(0);
  expect(panel.classList.contains('hidden')).toBe(false);
  expect(history.textContent).toContain('Could not sync request history');
  expect(get('approvalCheckpointStatus').title).toBe('Offline');
  expect(fetch.mock.calls.map(([url]) => url)).toEqual(Array.from({ length: 3 }, () => ['/api/club/content', '/api/club/attendance-records']).flat());
});

test('an empty dashboard shows the panel again for attendance or request history, only for club owners', async () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  const panel = container.querySelector('#approvalCheckpointPanel');
  const account = { id: 2, role: 'vice_president' };
  const ok = data => ({ ok: true, json: async () => data });
  const fetch = vi.fn();
  vi.stubGlobal('state', { clubAccount: account });
  vi.stubGlobal('formatSiteTime', () => '4:25 AM');
  vi.stubGlobal('fetch', fetch);
  async function refresh(items, records) {
    fetch.mockResolvedValueOnce(ok(items)).mockResolvedValueOnce(ok(records));
    await act(() => loadClubReviewNotifications(false));
  }

  await refresh([], []);
  expect(panel.classList.contains('hidden')).toBe(true);
  await refresh([], [{ eventRequestId: 5, eventTitle: 'Workshop', approvalStatus: 'pending_pr' }]);
  expect(panel.classList.contains('hidden')).toBe(false);
  expect(panel.textContent).toContain('Workshop attendance');
  await refresh([], []);
  expect(panel.classList.contains('hidden')).toBe(true);
  const history = [{ id: 8, title: 'Past event', status: 'published', date: '2020-01-01', type: 'event' }];
  await refresh(history, []);
  expect(panel.classList.contains('hidden')).toBe(false);
  expect(panel.textContent).toContain('All requests');
  account.role = 'head';
  await refresh(history, []);
  expect(panel.classList.contains('hidden')).toBe(true);
});

test('a refresh holds the strip\'s last height until the requests arrive, and nothing for a club without requests', async () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  const panel = container.querySelector('#approvalCheckpointPanel');
  Object.defineProperty(panel, 'offsetHeight', { value: 204 });
  const ok = data => ({ ok: true, json: async () => data });
  const fetch = vi.fn();
  vi.stubGlobal('state', { clubAccount: { id: 31, role: 'president' } });
  vi.stubGlobal('formatSiteTime', () => '4:25 AM');
  vi.stubGlobal('fetch', fetch);
  const load = async items => {
    fetch.mockResolvedValueOnce(ok(items)).mockResolvedValueOnce(ok([]));
    await act(() => loadClubReviewNotifications(false));
  };

  holdCheckpointSpace();
  expect(panel.classList.contains('hidden')).toBe(true);
  await load([{ id: 8, title: 'Past event', status: 'published', date: '2020-01-01', type: 'event' }]);
  holdCheckpointSpace();
  expect(panel.classList.contains('hidden')).toBe(false);
  expect(panel.style.minHeight).toBe('204px');
  await load([]);
  expect(panel.style.minHeight).toBe('');
  holdCheckpointSpace();
  expect(panel.classList.contains('hidden')).toBe(true);
});
