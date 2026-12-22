import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import tools from '../../client/lib/admin-dashboard-tools.mjs';
import { AdminShell } from '../../client/components/admin-shell.jsx';
import { closeAdmin, openAdmin, settle, text } from './admin-page.jsx';

afterEach(closeAdmin);
const answers = {
  '/api/clubs': [{ id: 3, name: 'Chess Club', category: 'Mind sports', image: '' }],
  '/api/admin/staff-accounts': { accounts: [{ email: 'mona@miuegypt.edu.eg', role: 'president', clubId: 3, assignments: [{ role: 'president', clubId: 3 }] }] },
  '/api/admin/club-members': [{ id: 3, name: 'Chess Club', members: [{ name: 'Mona Adel', email: 'mona@miuegypt.edu.eg' }, { name: 'Omar Sami', email: 'omar@miuegypt.edu.eg' }] }],
  '/api/admin/applications': [{ id: 'a', status: 'pending' }, { id: 'b', status: 'accepted' }],
  '/api/admin/workflows/blocked': { total: 2, keys: ['x', 'y'] },
  '/api/site/account-session': { role: 'admin', name: 'Sara', email: 'sara@miuegypt.edu.eg', dashboards: [{ role: 'admin' }, { role: 'dean', clubId: 0 }, { role: 'president', clubId: 3, clubName: 'Chess Club' }, { role: 'head', clubId: 3, clubName: 'Chess Club', committee: 'Media' }] },
  '/api/site/account-photo': {}
};
async function shell(tool, native = true, more = {}) {
  const page = await openAdmin(tool, { ...answers, ...more });
  await act(async () => { render(<AdminShell tool={tool} native={native} />, { container: page.container.querySelector('#adminShell') }); });
  await settle();
  return page;
}
const choices = () => [...document.querySelectorAll('[role="option"]')].map(text);
const typed = value => fireEvent.change(document.querySelector('[role="combobox"]'), { target: { value } });

test('Ctrl K finds tools, clubs and people in one box, and the arrow keys move through them', async () => {
  await shell('clubs');
  fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
  await settle();
  expect(choices().some(item => item.startsWith('Add a club'))).toBe(true);
  typed('chess'); expect(choices()).toEqual(['CChess ClubMind sports']);
  typed('mona'); expect(choices()).toEqual(['MMona Adelmona@miuegypt.edu.eg, President, Chess Club']);
  typed('password');
  expect(text(document.querySelector('[aria-selected="true"]'))).toContain('Account passwords');
  fireEvent.keyDown(document.querySelector('[role="combobox"]'), { key: 'ArrowDown' });
  expect(text(document.querySelector('[aria-selected="true"]'))).not.toContain('Account passwords');
  typed('zzzz'); expect(text(document.querySelector('.ad-choices'))).toContain('Nothing matches');
  fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
  expect(document.querySelector('.ad-palette')).toBeNull();
});

test('"Open as" lists university roles and club Presidents, and finds a committee head by name', async () => {
  const { container } = await shell('');
  fireEvent.click(container.querySelector('#adminOpenAs'));
  expect(choices()).toEqual(['Dean', 'Chess Club, President']);
  typed('chess media'); expect(choices()).toEqual(['Chess Club, Media head']);
});

test('the sidebar shows the waiting counts, keeps closed groups and pins the open tool', async () => {
  const { container } = await shell('reports');
  const count = tool => container.querySelector(`[data-nav-count="${tool}"]`);
  expect([count('applications').textContent, count('blocked-requests').textContent]).toEqual(['1', '2']);
  expect(count('blocked-requests').classList.contains('is-new')).toBe(true);
  expect(container.querySelector('#accountName').textContent).toBe('Sara');
  const group = container.querySelector('[data-nav-group="club-setup"]');
  fireEvent.click(group.querySelector('h3 button'));
  expect(group.classList.contains('is-closed')).toBe(true);
  expect(group.querySelector('h3 button').getAttribute('aria-expanded')).toBe('false');
  expect(JSON.parse(localStorage.getItem('miu:admin-closed-groups'))).toEqual(['club-setup']);
  fireEvent.click(container.querySelector('#toolPin'));
  expect(text(container.querySelector('#adminPinned'))).toBe('Pinned' + tools.find(tool => tool.id === 'reports').title);
  expect(container.querySelector('#toolPin').getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(container.querySelector('#toolPin'));
  expect(container.querySelector('#adminPinned a')).toBeNull();
});

test('loading the latest data keeps a moved tool on screen and tells it to read again', async () => {
  const { container } = await shell('clubs');
  const reload = vi.fn(); window.addEventListener('admin:reload', reload);
  fireEvent.click(container.querySelector('#adminNavRefresh'));
  await settle();
  window.removeEventListener('admin:reload', reload);
  expect(reload).toHaveBeenCalledOnce();
  expect(window.adminDashboardData.invalidate).toHaveBeenCalledOnce();
});

test('a chosen workbook, a running import and an edited form are never dropped without asking', async () => {
  const { container } = await shell('excel-review', false);
  const host = container.querySelector('#toolContent');
  const asks = async () => {
    fireEvent.click(container.querySelector('#adminNavRefresh')); await settle();
    const question = text(document.querySelector('.ad-confirm h2'));
    if (question) fireEvent.click([...document.querySelectorAll('.ad-confirm button')].find(button => text(button) === 'Keep editing'));
    await settle();
    return question;
  };
  host.innerHTML = '<input id="excelReviewFile" type="file"><button id="excelImportConfirm">Import</button>';
  Object.defineProperty(host.querySelector('input'), 'files', { value: [{ name: 'clubs.xlsx' }], configurable: true });
  expect(await asks()).toBe('Load the latest data?');
  Object.defineProperty(host.querySelector('input'), 'files', { value: [], configurable: true });
  host.querySelector('button').disabled = true;
  expect(await asks()).toBe('Load the latest data?');
  host.innerHTML = '<form data-miu-dirty="true"></form>';
  expect(await asks()).toBe('Load the latest data?');
  expect(window.adminDashboardData.invalidate).not.toHaveBeenCalled();
});
