import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import '../../public/assets/js/pages/admin-excel-import.js';
import '../../public/assets/js/pages/admin-member-import.js';
import { ClubImport, MemberImport, Redrawn } from '../../client/components/admin/admin-imports.jsx';
import { AdminShell } from '../../client/components/admin/admin-shell.jsx';
import { closeAdmin, openAdmin, settle, text } from './admin-page.jsx';

const LATEST = '/api/admin/clubs/import/undo/latest';
beforeEach(() => vi.stubGlobal('MiuUI', { escapeHtml: value => String(value ?? '').replace(/</g, '&lt;') }));
afterEach(closeAdmin);

it('draws the club import once and offers to undo the latest one after a question', async () => {
  const entry = { importId: 'i1', available: true, imported: 2, created: 1, updated: 1, source: { fileName: 'clubs.xlsx' } };
  const { host, writes, view } = await openAdmin(
    'excel-review',
    { [LATEST]: entry, 'POST /api/admin/clubs/import/undo': { message: 'The import was undone.' } },
    <ClubImport />
  );
  expect(host.querySelectorAll('#excelReviewFile')).toHaveLength(1);
  const undo = [...host.querySelectorAll('button')].find(button => text(button) === 'Undo latest import');
  window.miuConfirmAction.mockResolvedValueOnce(false);
  await act(async () => undo.click());
  await settle();
  expect(writes()).toHaveLength(0);
  await act(async () => undo.click());
  await settle();
  expect(window.miuConfirmAction.mock.calls.at(-1)[0]).toMatchObject({ title: 'Undo this import?', danger: true });
  expect(writes()[0].body).toEqual({ importId: 'i1' });
  expect(text(host.querySelector('#excelReviewStatus'))).toBe('The import was undone.');
  view.unmount();
  expect(host.childElementCount).toBe(0);
});

it('says when the latest import belongs to another server', async () => {
  const { host } = await openAdmin('excel-review', { [LATEST]: { available: false, unreadable: true } }, <ClubImport />);
  expect(text(host.querySelector('#excelReviewUndo'))).toContain('made on another server');
});

it('asks before new data replaces a chosen members file', async () => {
  const { host, container } = await openAdmin('member-import', { '/api/': {} }, <MemberImport />);
  Object.defineProperty(host.querySelector('#memberImportFile'), 'files', { value: [{ name: 'members.xlsx' }] });
  await act(async () => {
    render(<AdminShell tool="member-import" native={false} />, { container: container.querySelector('#adminShell') });
  });
  await act(async () => container.querySelector('#adminNavRefresh').click());
  await settle();
  expect(text(document.querySelector('.ad-confirm h2'))).toBe('Load the latest data?');
});

it('draws a shared tool again when its data changed', async () => {
  let drawn = 0;
  const Tool = () => {
    drawn += 1;
    return <p>{drawn}</p>;
  };
  await openAdmin('workflows', {}, <Redrawn Tool={Tool} />);
  const before = drawn;
  await act(async () => window.dispatchEvent(new Event('admin:embedded-reload')));
  expect(drawn).toBeGreaterThan(before);
});
