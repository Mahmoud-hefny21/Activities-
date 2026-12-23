// Graduate Students on the PR, Dean and Admin dashboards (client/components/graduates).
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { closeAdmin, openAdmin, settle } from './admin-page.jsx';
import { Graduates } from '../../client/components/admin/admin-graduates.jsx';
import { StaffGraduates } from '../../client/components/graduates/staff-ui.jsx';
import { Body as PrBody } from '../../client/views/dashboards/pr-dashboard.jsx';
import { Body as DeanBody } from '../../client/views/dashboards/dean-dashboard.jsx';
import { Body as EnglishBody } from '../../client/views/dashboards/english-dashboard.jsx';
import { defaultFields } from '../../client/lib/certificate-layout.mjs';

vi.mock('../../client/components/graduates/pdf-page.jsx', async () => {
  const { useEffect } = await import('react');
  return { PdfPage: ({ url, onReady, children }) => { useEffect(() => { onReady?.(); }, [url]); return <div data-pdf={url}>{children}</div>; } };
});

const graduates = [
  { id: 'g1', name: 'Nour Hassan', email: 'nour@x.test', universityId: '2021/00001', major: 'Pharmacy', graduatedAt: '2026-06-01T10:00:00Z', activities: 3, certificates: 1 },
  { id: 'g2', name: 'Ali Omar', email: 'ali@x.test', universityId: '2020/00002', major: 'Dentistry', graduatedAt: '2025-06-01T10:00:00Z', activities: 1, certificates: 0 }];
const profile = { ...graduates[0], phone: '', graduatedBy: 'pr@x.test', roles: [{ clubId: 1, club: 'Robotics', role: 'Head', committee: 'PR' }],
  memberships: [{ club: 'Robotics', committee: 'PR', position: 'Head', from: null, to: '2026-06-01', current: false }, { club: 'Music', committee: '', position: 'Member', from: null, to: null, current: false }],
  events: [{ title: 'Open Day', club: 'Robotics', type: 'Event', date: '2026-03-01', role: 'Attendee', status: 'Approved', stayed: '2 h' }],
  certificates: [{ id: 'c1', studentName: 'Nour Hassan', activityCount: 2, issuedAt: '2026-06-02', issuedBy: 'dean@x.test' }] };
const template = { id: 't1', fileName: 'design.pdf', page: { width: 842, height: 595 }, fields: defaultFields({ width: 842, height: 595 }), active: false, createdAt: '2026-06-01' };
const answers = { '/api/graduates': { graduates }, '/api/graduates/g1': profile, '/api/graduates/students?q=': { students: [{ email: 'new@x.test', name: 'Mona Adel', universityId: '', major: '', clubs: ['Chess'], roles: ['President, Chess'], applications: ['Drama'] }] },
  'POST /api/graduates': { id: 'g1', name: 'Mona Adel' }, 'DELETE /api/graduates/g1': { name: 'Nour Hassan' }, 'POST /api/graduates/g1/certificates': { certificate: { id: 'c2' } }, '/api/graduates/templates': { templates: [template] }, 'PUT /api/graduates/templates/t1': { template } };
const press = async name => { await act(async () => fireEvent.click(screen.getByRole('button', { name }))); await settle(); };
beforeEach(() => { vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {}); vi.stubGlobal('FontFace', class { load() { return Promise.reject(new Error('no font')); } }); HTMLCanvasElement.prototype.getContext = () => null; });
afterEach(() => { closeAdmin(); cleanup(); vi.restoreAllMocks(); document.body.replaceChildren(); });

async function openStaff(Body) {
  const { calls, writes } = await openAdmin('graduates', answers);
  cleanup();
  document.body.innerHTML = renderToStaticMarkup(<Body />);
  render(<StaffGraduates />);
  await settle();
  expect(calls.some(call => call.url.startsWith('/api/graduates')), 'nothing loads before the page is opened').toBe(false);
  await act(async () => { document.getElementById('graduateStudentsPanel').hidden = false; });
  await settle();
  return { writes };
}

test('only the PR and Dean dashboards of the approval team have the page', () => {
  for (const [Body, shown] of [[PrBody, true], [DeanBody, true], [EnglishBody, false]]) expect(renderToStaticMarkup(<Body />).includes('graduateStudentsNav')).toBe(shown);
});

test.each([['PR', PrBody], ['Dean', DeanBody]])('%s: list, search and filters', async (_, Body) => {
  await openStaff(Body);
  const names = () => [...document.querySelectorAll('#graduateStudentsHost li strong')].map(node => node.textContent);
  expect(names()).toEqual(['Nour Hassan', 'Ali Omar']);
  fireEvent.change(document.querySelector('[name="major"]'), { target: { value: 'Dentistry' } });
  expect(names()).toEqual(['Ali Omar']);
  fireEvent.change(document.querySelector('[name="major"]'), { target: { value: '' } });
  fireEvent.change(document.querySelector('[name="year"]'), { target: { value: '2026' } });
  expect(names()).toEqual(['Nour Hassan']);
  fireEvent.change(document.querySelector('[name="q"]'), { target: { value: 'nobody' } });
  expect(document.querySelector('#graduateStudentsHost').textContent).toContain('No graduates match these filters.');
});

test('marking a student asks first, names what ends, then opens the profile', async () => {
  const { writes } = await openStaff(PrBody);
  await press('Mark a student as graduated');
  fireEvent.change(screen.getByPlaceholderText('Name, MIU ID or email'), { target: { value: 'mona' } });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 350)); });
  window.miuConfirmAction.mockResolvedValueOnce(false);
  await press('Mark Mona Adel as graduated');
  expect(window.miuConfirmAction.mock.calls[0][0].list).toEqual(['President, Chess', 'Member of Chess', 'Application to Drama']);
  expect(writes()).toEqual([]);
  await press('Mark Mona Adel as graduated');
  expect(writes()).toEqual([{ method: 'POST', url: '/api/graduates', body: { email: 'new@x.test' } }]);
  expect(document.querySelector('dialog.site-dialog').textContent).toContain('Certificate history');
});

test('the profile shows the whole history, and a certificate is previewed before it is generated', async () => {
  const { writes } = await openStaff(DeanBody);
  await press('Open the profile of Nour Hassan');
  const dialog = document.querySelector('dialog.site-dialog');
  expect(dialog.closest('.committee-inline-panel'), 'inside a panel the close button is hidden').toBeNull();
  for (const words of ['Head · PR', 'Robotics · Until', 'Dates not recorded', 'Open Day', 'Time stayed: 2 h', '2 activities · Generated by dean@x.test']) expect(dialog.textContent).toContain(words);
  expect(screen.queryByRole('button', { name: 'Undo graduation' }), 'only the Admin has it').toBeNull();
  await press('Generate Certificate');
  expect(document.querySelector('[data-pdf]').dataset.pdf).toBe('/api/graduates/g1/certificate-preview');
  expect(writes()).toEqual([]);
  // layout.js sends every button that starts with "Back" to the previous page.
  expect([...document.querySelectorAll('#graduateStudentsHost button, dialog button')].filter(button => /^Back/.test(button.textContent))).toEqual([]);
  await press('Generate and download PDF');
  expect(writes().map(call => call.url)).toEqual(['/api/graduates/g1/certificates']);
  await press(/^Open the certificate of/);
  expect(document.querySelector('[data-pdf]').dataset.pdf).toBe('/api/graduates/certificates/c1/file');
});

test('the template editor has exactly the two texts, and saves where they are placed', async () => {
  const { writes } = await openStaff(PrBody);
  await press('Manage Certificate Template');
  expect([...document.querySelectorAll('.certificate-field legend')].map(node => node.textContent)).toEqual(['Student full name', 'Number of activities']);
  const [name] = document.querySelectorAll('.certificate-editor svg g');
  fireEvent.keyDown(name, { key: 'ArrowRight' });
  fireEvent.change(document.querySelector('.certificate-field input[type="color"]'), { target: { value: '#ff0000' } });
  await press('Save and set as active');
  expect(writes()).toEqual([{ method: 'PUT', url: '/api/graduates/templates/t1', body: { fields: { ...template.fields, name: { ...template.fields.name, x: template.fields.name.x + 0.005, color: '#ff0000' } } } }]);
});

test('Admin: the same page in the look of the Admin dashboard', async () => {
  const { host } = await openAdmin('graduates', answers, <Graduates />);
  expect([...host.querySelectorAll('tbody tr')].map(row => row.textContent)).toEqual([expect.stringContaining('Nour Hassan'), expect.stringContaining('Ali Omar')]);
  await press('Nour Hassan');
  expect(document.querySelector('dialog.ad-dialog').textContent).toContain('Generate Certificate');
});

test('Admin: undoing a graduation asks first and names the club roles that stay ended', async () => {
  const { writes } = await openAdmin('graduates', answers, <Graduates />);
  await press('Nour Hassan');
  window.miuConfirmAction.mockResolvedValueOnce(false);
  await press('Undo graduation');
  expect(window.miuConfirmAction.mock.calls[0][0].list).toEqual(['Head · PR · Robotics']);
  expect(window.miuConfirmAction.mock.calls[0][0].message).toContain('1 certificate will no longer be listed.');
  expect(writes()).toEqual([]);
  await press('Undo graduation');
  expect(writes().map(call => [call.method, call.url])).toEqual([['DELETE', '/api/graduates/g1']]);
  expect(document.querySelector('dialog.ad-dialog')).toBeNull();
});
