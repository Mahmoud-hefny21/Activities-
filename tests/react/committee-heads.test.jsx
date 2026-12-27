// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, test, vi } from 'vitest';
import { ClubCommittees, CommitteeHeads } from '../../client/components/club-dashboard/committee-heads.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root, host;
afterEach(() => {
  act(() => {
    root?.unmount();
  });
  host?.remove();
  root = host = null;
});

test('Permissions opens in a popup dialog, submits selected permissions, and closes on Cancel or ×', async () => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  const head = { committee: 'PR', title: 'Head', email: 'head.pr@miuegypt.edu.eg', permissions: ['events', 'media'] };
  const onSavePermissions = vi.fn(async () => '');
  act(() => {
    root.render(
      <CommitteeHeads heads={[head]} onSave={vi.fn()} onSavePermissions={onSavePermissions} onDelete={vi.fn()} onCancel={vi.fn()} />
    );
  });
  expect(host.querySelector('.committee-head-perms')?.textContent).toContain('Events');
  expect(host.querySelector('dialog.site-dialog')).toBeNull();

  const permBtn = [...host.querySelectorAll('button')].find(btn => btn.textContent === 'Permissions');
  act(() => {
    permBtn.click();
  });
  const dialog = host.querySelector('dialog.site-dialog');
  expect(dialog).not.toBeNull();
  expect(dialog.hasAttribute('open')).toBe(true);
  expect(dialog.querySelector('.modal-close-rail .site-dialog-close')).not.toBeNull();
  const checked = [...dialog.querySelectorAll('input[name="permissions"]:checked')].map(input => input.value);
  expect(checked).toEqual(['events', 'media']);

  await act(async () => {
    dialog.querySelector('input[value="sponsors"]').click();
  });
  await act(async () => {
    dialog.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  expect(onSavePermissions).toHaveBeenCalledTimes(1);
  expect(onSavePermissions).toHaveBeenCalledWith(head, ['events', 'media', 'sponsors']);

  act(() => {
    dialog.querySelector('.site-dialog-close').click();
  });
  expect(host.querySelector('dialog.site-dialog')).toBeNull();
});

test('ClubCommittees groups multiple leaders into a compact summary peek and keeps member count and actions', () => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  const committees = [
    {
      committee: 'Event Planning',
      status: 'open',
      members: 4,
      heads: [
        { email: 'salma@miuegypt.edu.eg', title: 'Head' },
        { email: 'logain@miuegypt.edu.eg', title: 'Co-Head' },
        { email: 'malak@miuegypt.edu.eg', title: 'Co-Head' }
      ]
    },
    { committee: 'Delegate', status: null, members: 23, heads: [] }
  ];
  act(() => {
    root.render(<ClubCommittees committees={committees} onOffer={vi.fn()} onRemove={vi.fn()} />);
  });
  expect(host.querySelector('.committee-leaders-peek > summary')?.textContent).toBe('1 Head · 2 Co-Heads');
  expect(host.querySelectorAll('.committee-leaders-peek > ul > li')).toHaveLength(3);
  expect(host.querySelector('.committee-no-head')?.textContent).toBe('No head yet');
  expect(host.querySelector('select[data-committee="Event Planning"]')?.value).toBe('open');
  expect(host.textContent).not.toContain('General');

  // Members outside every committee are counted too, in a card without buttons.
  act(() => {
    root.render(<ClubCommittees committees={committees} general={110} onOffer={vi.fn()} onRemove={vi.fn()} />);
  });
  const card = [...host.querySelectorAll('.committee-summary-row')].at(-1);
  expect(card.textContent).toBe('General110 members');
  expect(card.querySelector('button, select')).toBeNull();
  act(() => {
    root.render(<ClubCommittees committees={[]} general={1} onOffer={vi.fn()} onRemove={vi.fn()} />);
  });
  expect(host.textContent).toBe('General1 memberNo committees yet.');
});
