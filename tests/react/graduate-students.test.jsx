// Graduate Students on the PR, Dean and Admin dashboards (client/components/graduates).
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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
  { id: 'g1', name: 'Nour Hassan', email: 'nour@x.test', universityId: '2021/00001', major: 'Pharmacy', batch: '2021', graduatedAt: '2026-06-01T10:00:00Z', activities: 3, certificates: 1 },
  { id: 'g3', name: 'Adam Zaki', email: 'adam@x.test', universityId: '2021/00003', major: 'Pharmacy', batch: '2021', graduatedAt: '2026-06-01T10:00:00Z', activities: 0, certificates: 0 },
  { id: 'g4', name: 'Nour Samir', email: 'samir@x.test', universityId: '2020/00004', major: 'Pharmacy', batch: '2020', graduatedAt: '2026-06-01T10:00:00Z', activities: 0, certificates: 0 },
  { id: 'g2', name: 'Ali Omar', email: 'ali@x.test', universityId: '2020/00002', major: 'Dentistry', batch: '2020', graduatedAt: '2025-06-01T10:00:00Z', activities: 1, certificates: 0 }];
const majors = [{ name: 'Pharmacy', batches: ['2020', '2021', '2023'] }, { name: 'Engineering', batches: ['2024'] }];
const profile = { ...graduates[0], phone: '', graduatedBy: 'pr@x.test', roles: [{ clubId: 1, club: 'Robotics', role: 'Head', committee: 'PR' }], returns: ['Head · PR · Robotics', 'Member of Robotics · PR · Head'], complete: true,
  memberships: [{ club: 'Robotics', committee: 'PR', position: 'Head', from: null, to: '2026-06-01', current: false }, { club: 'Music', committee: '', position: 'Member', from: null, to: null, current: false }],
  events: [{ title: 'Open Day', club: 'Robotics', type: 'Event', date: '2026-03-01', role: 'Attendee', status: 'Approved', stayed: '2 h' }],
  certificates: [{ id: 'c1', studentName: 'Nour Hassan', activityCount: 2, issuedAt: '2026-06-02', issuedBy: 'dean@x.test' }] };
const template = { id: 't1', fileName: 'design.pdf', page: { width: 842, height: 595 }, fields: defaultFields({ width: 842, height: 595 }), active: false, createdAt: '2026-06-01' };
const answers = { '/api/graduates': { graduates, majors }, '/api/graduates/g1': profile, '/api/graduates/students': { majors: [{ name: 'Pharmacy', batches: [] }, { name: 'Dentistry', batches: [] }], students: [
    { email: 'new@x.test', name: 'Mona Adel', universityId: '2022/00009', major: 'Pharmacy', typedMajor: '', batch: '2022', clubs: ['Chess'], roles: ['President, Chess'], applications: ['Drama'] },
    { email: 'omar@x.test', name: 'Omar Aly', universityId: '2023/00010', major: 'Pharmacy', typedMajor: '', batch: '2023', clubs: [], roles: [], applications: [] },
    { email: 'lina@x.test', name: 'Lina Fady', universityId: '', major: 'Other or no major recorded', typedMajor: 'Architecture', batch: '', clubs: [], roles: [], applications: [] }] },
  'POST /api/graduates': { id: 'g1', name: 'Mona Adel' }, 'DELETE /api/graduates/g1': { name: 'Nour Hassan', notes: ['The attendance task for Open Day was given to someone else.'] }, 'POST /api/graduates/images': { fileId: 'a'.repeat(24), ratio: 0.5 }, 'POST /api/graduates/g1/certificates': { certificate: { id: 'c2' } }, '/api/graduates/templates': { templates: [template] }, 'PUT /api/graduates/templates/t1': { template } };
const more = [['hany@x.test', 'Hany Said'], ['sara@x.test', 'Sara Nabil'], ['tarek@x.test', 'Tarek Fouad']].map(([email, name]) => ({ email, name, universityId: '2022/00011', major: 'Pharmacy', typedMajor: '', batch: '2022', clubs: [], roles: [], applications: [] }));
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

const cards = () => [...document.querySelectorAll('.graduate-choices button')].map(button => button.textContent);
const openBatch = async () => { await press(/^Pharmacy/); await press(/^2021/); };

test.each([['PR', PrBody], ['Dean', DeanBody]])('%s: a major, its batch, then its graduates with search and order', async (_, Body) => {
  await openStaff(Body);
  expect(cards()).toEqual(['Dentistry1 graduate', 'EngineeringNo graduates yet', 'Pharmacy3 graduates']);
  expect(document.querySelector('[name="q"]'), 'no search across all majors').toBeNull();
  await press(/^Pharmacy/);
  expect(cards()).toEqual(['2023No graduates yet', '20212 graduates', '20201 graduate']);
  await press(/^2021/);
  const names = () => [...document.querySelectorAll('#graduateStudentsHost li strong')].map(node => node.textContent);
  expect(names()).toEqual(['Adam Zaki', 'Nour Hassan']);
  fireEvent.change(screen.getByLabelText('Sort by name'), { target: { value: '-name' } });
  expect(names()).toEqual(['Nour Hassan', 'Adam Zaki']);
  fireEvent.change(document.querySelector('[name="q"]'), { target: { value: 'nour' } });
  expect(names(), 'Nour Samir is in another batch').toEqual(['Nour Hassan']);
  fireEvent.change(document.querySelector('[name="q"]'), { target: { value: '2021/00003' } });
  expect(names()).toEqual(['Adam Zaki']);
  fireEvent.change(document.querySelector('[name="q"]'), { target: { value: 'nour@x.test' } });
  expect(document.querySelector('#graduateStudentsHost').textContent).toContain('No graduates match this search.');
  await press('Batches of Pharmacy');
  expect(cards()).toHaveLength(3);
  await press('All majors');
  expect(cards()[0]).toContain('Dentistry');
});

test.each([['PR', () => openStaff(PrBody)], ['Admin', () => openAdmin('graduates', answers, <Graduates />)]])('%s: marking a student goes from major to batch to student, and the page behind stays as it was', async (_, open) => {
  await open();
  const before = cards();
  await press('Mark a student as graduated');
  const dialog = document.querySelector('dialog:is(.site-dialog, .ad-dialog)'), boxes = () => [...dialog.querySelectorAll('.graduate-choices button')].map(button => button.textContent);
  const choose = async name => { await act(async () => fireEvent.click(within(dialog).getByRole('button', { name }))); await settle(); };
  expect(dialog.querySelector('input'), 'no general search').toBeNull();
  expect(boxes()).toEqual(['DentistryNo students', 'Other or no major recorded1 student', 'Pharmacy2 students']);
  await choose(/^Pharmacy/);
  expect(boxes()).toEqual(['20231 student', '20221 student']);
  await choose(/^2022/);
  expect(within(dialog).getAllByRole('button', { name: /^Mark .* as graduated$/ }).map(button => button.getAttribute('aria-label'))).toEqual(['Mark Mona Adel as graduated']);
  await choose('Go back');
  expect(boxes(), 'one step: from the students to the batches').toEqual(['20231 student', '20221 student']);
  await choose('Go back');
  expect(boxes(), 'one step: from the batches to the majors').toHaveLength(3);
  expect(within(dialog).queryByRole('button', { name: 'Go back' }), 'nothing before the majors').toBeNull();
  await choose(/^Pharmacy/); await choose(/^2022/); await choose('Batches of Pharmacy');
  expect(boxes()).toHaveLength(2);
  await choose('All majors'); await choose(/^Dentistry/);
  expect(dialog.textContent).toContain('No students to mark as graduated in this major.');
  await choose('All majors'); await choose(/^Other/); await choose(/^No MIU ID/);
  expect(dialog.textContent).toContain('Lina FadyArchitecture · No club');
  expect(cards().filter(card => !boxes().includes(card))).toEqual(before);
});

test('marking a student asks first, names what ends, then opens the profile', async () => {
  const { writes } = await openStaff(PrBody);
  await press('Mark a student as graduated');
  await act(async () => fireEvent.click(within(document.querySelector('dialog.site-dialog')).getByRole('button', { name: /^Pharmacy/ })));
  await press(/^2022/);
  window.miuConfirmAction.mockResolvedValueOnce(false);
  await press('Mark Mona Adel as graduated');
  expect(window.miuConfirmAction.mock.calls[0][0].list).toEqual(['President, Chess', 'Member of Chess', 'Application to Drama']);
  expect(writes()).toEqual([]);
  await press('Mark Mona Adel as graduated');
  expect(writes()).toEqual([{ method: 'POST', url: '/api/graduates', body: { email: 'new@x.test' } }]);
  expect(document.querySelector('dialog.site-dialog').textContent).toContain('Certificate history');
});

test.each([['PR', () => openStaff(PrBody)], ['Admin', () => openAdmin('graduates', answers, <Graduates />)]])('%s: a whole batch is selected at once, some are left out, and nothing is saved before the button', async (_, open) => {
  answers['/api/graduates/students'].students.push(...more);
  const reply = answers['POST /api/graduates'];
  answers['POST /api/graduates'] = ({ email }) => { if (email === 'hany@x.test') throw new Error('Already graduated.'); return { id: 'g1', name: email }; };
  try {
    const { writes } = await open();
    await press('Mark a student as graduated');
    const dialog = document.querySelector('dialog:is(.site-dialog, .ad-dialog)');
    const choose = async button => { await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: button }))); await settle(); };
    const all = () => within(dialog).getByRole('checkbox', { name: 'Select all (4)' }), one = who => within(dialog).getByRole('checkbox', { name: `Select ${who}` });
    const save = () => within(dialog).queryByRole('button', { name: /^Mark \d+ students? as graduated$/ });
    await choose(/^Pharmacy/); await choose(/^2022/);
    expect(save(), 'nobody is selected yet').toBeNull();
    fireEvent.click(all());
    expect(save().textContent).toBe('Mark 4 students as graduated');
    fireEvent.click(one('Sara Nabil'));
    expect([all().checked, all().indeterminate, save().textContent]).toEqual([false, true, 'Mark 3 students as graduated']);
    await choose('Batches of Pharmacy'); await choose(/^2022/);
    expect(save(), 'another batch starts with nobody selected').toBeNull();
    fireEvent.click(all()); fireEvent.click(one('Sara Nabil'));
    window.miuConfirmAction.mockResolvedValueOnce(false);
    await choose(/^Mark 3 students/);
    expect(window.miuConfirmAction.mock.calls[0][0]).toMatchObject({ title: 'Mark 3 students as graduated?', list: ['Mona Adel: President, Chess'] });
    expect(writes()).toEqual([]);
    await choose(/^Mark 3 students/); await settle(); await settle();
    expect(writes().map(call => call.body.email)).toEqual(['new@x.test', 'hany@x.test', 'tarek@x.test']);
    expect(dialog.isConnected).toBe(false);
    expect(document.querySelector('.certificate-notice').textContent).toBe('2 students marked as graduated. Hany Said was not marked: Already graduated.');
  } finally { answers['/api/graduates/students'].students.splice(-more.length); answers['POST /api/graduates'] = reply; }
});

test('the profile shows the whole history, and a certificate is previewed before it is generated', async () => {
  const { writes } = await openStaff(DeanBody);
  await openBatch();
  await press('Open the profile of Nour Hassan');
  const dialog = document.querySelector('dialog.site-dialog');
  expect(dialog.closest('.committee-inline-panel'), 'inside a panel the close button is hidden').toBeNull();
  for (const words of ['Head · PR', 'Robotics · Until', 'Dates not recorded', 'Open Day', 'Time stayed: 2 h', '2 activities · Generated by dean@x.test']) expect(dialog.textContent).toContain(words);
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

test('the template editor starts with the two automatic texts, and saves where they are placed', async () => {
  const { writes } = await openStaff(PrBody);
  await press('Manage Certificate Template');
  expect([...document.querySelectorAll('.certificate-field legend')].map(node => node.textContent)).toEqual(['Student full name', 'Number of activities']);
  const [name] = document.querySelectorAll('.certificate-editor svg g');
  fireEvent.keyDown(name, { key: 'ArrowRight' });
  fireEvent.change(document.querySelector('.certificate-field input[type="color"]'), { target: { value: '#ff0000' } });
  await press('Save and set as active');
  expect(writes()).toEqual([{ method: 'PUT', url: '/api/graduates/templates/t1', body: { fields: { ...template.fields, texts: [], images: [], name: { ...template.fields.name, x: template.fields.name.x + 0.005, color: '#ff0000' } } } }]);
});

test('custom texts and pictures are added, edited, moved, replaced and deleted, and saved with the template', async () => {
  vi.stubGlobal('createImageBitmap', async () => ({ width: 3200, height: 1600 }));
  HTMLCanvasElement.prototype.getContext = () => ({ drawImage() {}, measureText: text => ({ width: text.length * 50 }) });
  const sizes = [];
  HTMLCanvasElement.prototype.toBlob = function (done, type) { sizes.push([this.width, this.height, type]); done(new Blob(['x'], { type })); };
  const { writes } = await openStaff(PrBody);
  await press('Manage Certificate Template');
  await press('Add a text'); await press('Add a text');
  const box = name => [...document.querySelectorAll('.certificate-field')].find(node => node.querySelector('legend').textContent === name);
  const set = (name, label, value) => fireEvent.change([...box(name).querySelectorAll('label')].find(node => node.textContent.startsWith(label)).querySelector('input, select, textarea'), { target: { value } });
  set('Text 1', 'Text', ''); expect(screen.getByRole('button', { name: 'Save and set as active' }).disabled).toBe(true);
  set('Text 1', 'Text', 'With thanks\nشهادة MIU'); set('Text 1', 'Font weight', 'bold'); set('Text 1', 'Font style', 'italic'); set('Text 1', 'Font size', '30'); set('Text 1', 'Alignment', 'left');
  expect([...document.querySelectorAll('.certificate-line')].slice(0, 2).map(line => line.textContent)).toEqual(['With thanks', 'MIUشهادة ']);
  await press('Delete text 2');
  const pick = async input => { await act(async () => fireEvent.change(input, { target: { files: [new File(['x'], 'sign.png', { type: 'image/png' })] } })); await settle(); };
  await pick([...document.querySelectorAll('.certificate-setup input[type="file"]')].at(-1));
  expect(sizes).toEqual([[1600, 800, 'image/png']]);
  set('Picture 1', 'Width', '40');
  fireEvent.keyDown(screen.getByRole('button', { name: /^Picture 1:/ }), { key: 'ArrowUp' });
  fireEvent.keyDown(screen.getByRole('button', { name: /^Text 1:/ }), { key: 'ArrowDown' });
  await pick(box('Picture 1').querySelector('input[type="file"]'));
  await press('Save and set as active');
  const { fields } = writes().at(-1).body;
  expect(fields.texts).toEqual([{ x: 0.5, y: 0.305, size: 30, color: '#1f2937', align: 'left', text: 'With thanks\nشهادة MIU', weight: 'bold', italic: true }]);
  expect(fields.images).toEqual([{ fileId: 'a'.repeat(24), ratio: 0.5, x: 0.5, y: 0.745, width: 0.4 }]);
  expect([fields.name, fields.count]).toEqual([template.fields.name, template.fields.count]);
  await press('Delete picture 1');
  expect(document.querySelectorAll('.certificate-page image')).toHaveLength(0);
});

test('Admin: the same page in the look of the Admin dashboard', async () => {
  const { host } = await openAdmin('graduates', answers, <Graduates />);
  await openBatch();
  expect([...host.querySelectorAll('tbody tr')].map(row => row.textContent)).toEqual([expect.stringContaining('Adam Zaki'), expect.stringContaining('Nour Hassan')]);
  fireEvent.change(screen.getByLabelText('Sort by name'), { target: { value: '-name' } });
  expect(host.querySelector('tbody tr').textContent).toContain('Nour Hassan');
  expect(new URLSearchParams(location.search).get('sort')).toBe('-name');
  await press('Batches of Pharmacy');
  expect(location.search, 'another batch starts without the search and order').not.toContain('sort');
  await press(/^2021/);
  await press('Nour Hassan');
  expect(document.querySelector('dialog.ad-dialog').textContent).toContain('Generate Certificate');
});

test('Admin: the page takes part in live updates, and its own saves carry no list of changes', async () => {
  let changed;
  const { calls, host } = await openAdmin('graduates', answers);
  window.adminDashboardData.watch = work => { changed = work; return () => {}; };
  render(<Graduates />, { container: host });
  await settle();
  const loads = () => calls.filter(call => call.url === '/api/graduates').length, before = loads();
  expect(() => changed({ local: true })).not.toThrow();
  await act(async () => changed({ keys: ['graduates'] }));
  expect(loads()).toBe(before + 1);
});

test.each([['PR', PrBody], ['Dean', DeanBody]])('%s: undoes a graduation like the Admin', async (_, Body) => {
  const { writes } = await openStaff(Body);
  await openBatch();
  await press('Open the profile of Nour Hassan');
  await press('Undo graduation');
  expect(window.miuConfirmAction.mock.calls[0][0].list).toEqual(profile.returns);
  expect(writes().map(call => [call.method, call.url])).toEqual([['DELETE', '/api/graduates/g1']]);
  expect(document.querySelector('dialog.site-dialog')).toBeNull();
  expect(document.querySelector('#graduateStudentsHost').textContent).toContain('is an active student again');
});

test('Admin: undoing a graduation asks first, names what comes back, and tells what could not', async () => {
  const { host, writes } = await openAdmin('graduates', answers, <Graduates />);
  await openBatch();
  await press('Nour Hassan');
  window.miuConfirmAction.mockResolvedValueOnce(false);
  await press('Undo graduation');
  expect(window.miuConfirmAction.mock.calls[0][0].list).toEqual(profile.returns);
  expect(window.miuConfirmAction.mock.calls[0][0].message).toContain('1 certificate stays saved');
  expect(writes()).toEqual([]);
  await press('Undo graduation');
  expect(writes().map(call => [call.method, call.url])).toEqual([['DELETE', '/api/graduates/g1']]);
  expect(document.querySelector('dialog.ad-dialog')).toBeNull();
  expect(host.textContent).toContain('Nour Hassan is an active student again. The attendance task for Open Day was given to someone else.');
});

test.each([['PR', () => openStaff(PrBody)], ['Admin', () => openAdmin('graduates', answers, <Graduates />)]])('%s: downloads the events of the chosen days as one Excel file', async (_, open) => {
  await open();
  const reply = fetch.getMockImplementation(), before = cards(), asked = [];
  URL.createObjectURL = () => 'blob:x'; URL.revokeObjectURL = () => {};
  fetch.mockImplementation(async (url, options) => {
    if (!url.startsWith('/api/report-downloads/')) return reply(url, options);
    asked.push(url);
    return { ok: asked.length > 1, headers: new Headers(), blob: async () => new Blob(['x']), json: async () => ({ message: 'There are no events in these days.' }) };
  });
  await press('Download events (Excel)');
  expect(screen.queryByLabelText('From'), 'all events need no days').toBeNull();
  await press('Download Excel');
  expect(screen.getByRole('alert').textContent).toBe('There are no events in these days.');
  fireEvent.change(screen.getByLabelText('Events'), { target: { value: 'days' } });
  fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-02-01' } });
  await press('Download Excel');
  expect(screen.getByRole('alert').textContent).toBe('Choose the first and the last day.');
  fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-02-28' } });
  await press('Download Excel');
  expect(asked).toEqual(['/api/report-downloads/all-events.xlsx', '/api/report-downloads/all-events.xlsx?start=2026-02-01&end=2026-02-28']);
  expect(document.querySelector('.certificate-notice').textContent).toBe('The Excel file was downloaded.');
  expect(screen.queryByLabelText('From'), 'the popup closes').toBeNull();
  expect(cards(), 'the boxes stay as they were').toEqual(before);
});
