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

vi.mock('../../client/components/graduates/pdf-page.jsx', async original => {
  const { useEffect } = await import('react');
  return {
    ...(await original()),
    PdfPage: ({ url, onReady, children }) => {
      useEffect(() => {
        onReady?.();
      }, [url]);
      return <div data-pdf={url}>{children}</div>;
    }
  };
});

const graduates = [
  {
    id: 'g1',
    name: 'Nour Hassan',
    email: 'nour@x.test',
    universityId: '2021/00001',
    major: 'Pharmacy',
    batch: '2021',
    graduatedAt: '2026-06-01T10:00:00Z',
    activities: 3,
    certificates: 1
  },
  {
    id: 'g3',
    name: 'Adam Zaki',
    email: 'adam@x.test',
    universityId: '2021/00003',
    major: 'Pharmacy',
    batch: '2021',
    graduatedAt: '2026-06-01T10:00:00Z',
    activities: 0,
    certificates: 0
  },
  {
    id: 'g4',
    name: 'Nour Samir',
    email: 'samir@x.test',
    universityId: '2020/00004',
    major: 'Pharmacy',
    batch: '2020',
    graduatedAt: '2026-06-01T10:00:00Z',
    activities: 0,
    certificates: 0
  },
  {
    id: 'g2',
    name: 'Ali Omar',
    email: 'ali@x.test',
    universityId: '2020/00002',
    major: 'Dentistry',
    batch: '2020',
    graduatedAt: '2025-06-01T10:00:00Z',
    activities: 1,
    certificates: 0
  }
];
const majors = [
  { name: 'Pharmacy', batches: ['2020', '2021', '2023'] },
  { name: 'Engineering', batches: ['2024'] }
];
const profile = {
  ...graduates[0],
  phone: '',
  graduatedBy: 'pr@x.test',
  roles: [{ clubId: 1, club: 'Robotics', role: 'Head', committee: 'PR' }],
  returns: ['Head · PR · Robotics', 'Member of Robotics · PR · Head'],
  complete: true,
  memberships: [
    { club: 'Robotics', committee: 'PR', position: 'Head', from: null, to: '2026-06-01', current: false },
    { club: 'Music', committee: '', position: 'Member', from: null, to: null, current: false }
  ],
  events: [{ title: 'Open Day', club: 'Robotics', type: 'Event', date: '2026-03-01', role: 'Attendee', status: 'Approved', stayed: '2 h' }],
  certificates: [{ id: 'c1', studentName: 'Nour Hassan', activityCount: 2, issuedAt: '2026-06-02', issuedBy: 'dean@x.test' }]
};
const template = {
  id: 't1',
  fileName: 'design.pdf',
  page: { width: 842, height: 595 },
  fields: defaultFields({ width: 842, height: 595 }),
  original: defaultFields({ width: 842, height: 595 }),
  active: false,
  createdAt: '2026-06-01'
};
const answers = {
  '/api/graduates': { graduates, majors },
  '/api/graduates/g1': profile,
  '/api/graduates/students': {
    majors: [
      { name: 'Pharmacy', batches: [] },
      { name: 'Dentistry', batches: [] }
    ],
    students: [
      {
        email: 'new@x.test',
        name: 'Mona Adel',
        universityId: '2022/00009',
        major: 'Pharmacy',
        typedMajor: '',
        batch: '2022',
        clubs: ['Chess'],
        roles: ['President, Chess'],
        applications: ['Drama']
      },
      {
        email: 'omar@x.test',
        name: 'Omar Aly',
        universityId: '2023/00010',
        major: 'Pharmacy',
        typedMajor: '',
        batch: '2023',
        clubs: [],
        roles: [],
        applications: []
      },
      {
        email: 'lina@x.test',
        name: 'Lina Fady',
        universityId: '',
        major: 'Other or no major recorded',
        typedMajor: 'Architecture',
        batch: '',
        clubs: [],
        roles: [],
        applications: []
      }
    ]
  },
  'POST /api/graduates': { id: 'g1', name: 'Mona Adel' },
  'DELETE /api/graduates/g1': { name: 'Nour Hassan', notes: ['Their interview time in Chess was taken: they need to choose another one.'] },
  'POST /api/graduates/images': { fileId: 'a'.repeat(24), ratio: 0.5 },
  'POST /api/graduates/g1/certificates': { certificate: { id: 'c2' } },
  '/api/graduates/templates': { templates: [template] },
  'PUT /api/graduates/templates/t1': { template }
};
const more = [
  ['hany@x.test', 'Hany Said'],
  ['sara@x.test', 'Sara Nabil'],
  ['tarek@x.test', 'Tarek Fouad']
].map(([email, name]) => ({
  email,
  name,
  universityId: '2022/00011',
  major: 'Pharmacy',
  typedMajor: '',
  batch: '2022',
  clubs: [],
  roles: [],
  applications: []
}));
const press = async name => {
  await act(async () => fireEvent.click(screen.getByRole('button', { name })));
  await settle();
};
// A button in the list of designs, which is closed here: jsdom opens no popover.
const pressInList = async label => {
  await act(async () => fireEvent.click(screen.getByLabelText(label)));
  await settle();
};
beforeEach(() => {
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  vi.stubGlobal(
    'FontFace',
    class {
      load() {
        return Promise.reject(new Error('no font'));
      }
    }
  );
  HTMLCanvasElement.prototype.getContext = () => null;
});
afterEach(() => {
  closeAdmin();
  cleanup();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

async function openStaff(Body) {
  const { calls, writes } = await openAdmin('graduates', answers);
  cleanup();
  document.body.innerHTML = renderToStaticMarkup(<Body />);
  render(<StaffGraduates />);
  await settle();
  expect(
    calls.some(call => call.url.startsWith('/api/graduates')),
    'nothing loads before the page is opened'
  ).toBe(false);
  await act(async () => {
    document.getElementById('graduateStudentsPanel').hidden = false;
  });
  await settle();
  return { writes };
}

test('only the PR and Dean dashboards of the approval team have the page', () => {
  for (const [Body, shown] of [
    [PrBody, true],
    [DeanBody, true],
    [EnglishBody, false]
  ])
    expect(renderToStaticMarkup(<Body />).includes('graduateStudentsNav')).toBe(shown);
});

const cards = () => [...document.querySelectorAll('.graduate-choices button')].map(button => button.textContent);
const openBatch = async () => {
  await press(/^Pharmacy/);
  await press(/^2021/);
};

test.each([
  ['PR', PrBody],
  ['Dean', DeanBody]
])('%s: a major, its batch, then its graduates with search and order', async (_, Body) => {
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

test.each([
  ['PR', () => openStaff(PrBody)],
  ['Admin', () => openAdmin('graduates', answers, <Graduates />)]
])('%s: marking a student goes from major to batch to student, and the page behind stays as it was', async (_, open) => {
  await open();
  const before = cards();
  await press('Mark a student as graduated');
  const dialog = document.querySelector('dialog:is(.site-dialog, .ad-dialog)'),
    boxes = () => [...dialog.querySelectorAll('.graduate-choices button')].map(button => button.textContent);
  const choose = async name => {
    await act(async () => fireEvent.click(within(dialog).getByRole('button', { name })));
    await settle();
  };
  expect(dialog.querySelector('input'), 'no general search').toBeNull();
  expect(boxes()).toEqual(['DentistryNo students', 'Other or no major recorded1 student', 'Pharmacy2 students']);
  await choose(/^Pharmacy/);
  expect(boxes()).toEqual(['20231 student', '20221 student']);
  await choose(/^2022/);
  expect(
    within(dialog)
      .getAllByRole('button', { name: /^Mark .* as graduated$/ })
      .map(button => button.getAttribute('aria-label'))
  ).toEqual(['Mark Mona Adel as graduated']);
  await choose('Go back');
  expect(boxes(), 'one step: from the students to the batches').toEqual(['20231 student', '20221 student']);
  await choose('Go back');
  expect(boxes(), 'one step: from the batches to the majors').toHaveLength(3);
  expect(within(dialog).queryByRole('button', { name: 'Go back' }), 'nothing before the majors').toBeNull();
  await choose(/^Pharmacy/);
  await choose(/^2022/);
  await choose('Batches of Pharmacy');
  expect(boxes()).toHaveLength(2);
  await choose('All majors');
  await choose(/^Dentistry/);
  expect(dialog.textContent).toContain('No students to mark as graduated in this major.');
  await choose('All majors');
  await choose(/^Other/);
  await choose(/^No MIU ID/);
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

test.each([
  ['PR', () => openStaff(PrBody)],
  ['Admin', () => openAdmin('graduates', answers, <Graduates />)]
])('%s: a whole batch is selected at once, some are left out, and nothing is saved before the button', async (_, open) => {
  answers['/api/graduates/students'].students.push(...more);
  const reply = answers['POST /api/graduates'];
  answers['POST /api/graduates'] = ({ email }) => {
    if (email === 'hany@x.test') throw new Error('Already graduated.');
    return { id: 'g1', name: email };
  };
  try {
    const { writes } = await open();
    await press('Mark a student as graduated');
    const dialog = document.querySelector('dialog:is(.site-dialog, .ad-dialog)');
    const choose = async button => {
      await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: button })));
      await settle();
    };
    const all = () => within(dialog).getByRole('checkbox', { name: 'Select all (4)' }),
      one = who => within(dialog).getByRole('checkbox', { name: `Select ${who}` });
    const save = () => within(dialog).queryByRole('button', { name: /^Mark \d+ students? as graduated$/ });
    await choose(/^Pharmacy/);
    await choose(/^2022/);
    expect(save(), 'nobody is selected yet').toBeNull();
    fireEvent.click(all());
    expect(save().textContent).toBe('Mark 4 students as graduated');
    fireEvent.click(one('Sara Nabil'));
    expect([all().checked, all().indeterminate, save().textContent]).toEqual([false, true, 'Mark 3 students as graduated']);
    await choose('Batches of Pharmacy');
    await choose(/^2022/);
    expect(save(), 'another batch starts with nobody selected').toBeNull();
    fireEvent.click(all());
    fireEvent.click(one('Sara Nabil'));
    window.miuConfirmAction.mockResolvedValueOnce(false);
    await choose(/^Mark 3 students/);
    expect(window.miuConfirmAction.mock.calls[0][0]).toMatchObject({
      title: 'Mark 3 students as graduated?',
      list: ['Mona Adel: President, Chess']
    });
    expect(writes()).toEqual([]);
    await choose(/^Mark 3 students/);
    await settle();
    await settle();
    expect(writes().map(call => call.body.email)).toEqual(['new@x.test', 'hany@x.test', 'tarek@x.test']);
    expect(dialog.isConnected).toBe(false);
    expect(document.querySelector('.certificate-notice').textContent).toBe(
      '2 students marked as graduated. Hany Said was not marked: Already graduated.'
    );
  } finally {
    answers['/api/graduates/students'].students.splice(-more.length);
    answers['POST /api/graduates'] = reply;
  }
});

test('the profile shows the whole history, and a certificate is previewed before it is generated', async () => {
  const { writes } = await openStaff(DeanBody);
  await openBatch();
  await press('Open the profile of Nour Hassan');
  const dialog = document.querySelector('dialog.site-dialog');
  expect(dialog.closest('.committee-inline-panel'), 'inside a panel the close button is hidden').toBeNull();
  for (const words of [
    'Head · PR',
    'Robotics · Until',
    'Dates not recorded',
    'Open Day',
    'Time stayed: 2 h',
    '2 activities · Generated by dean@x.test'
  ])
    expect(dialog.textContent).toContain(words);
  expect(
    [...document.querySelectorAll('#graduateStudentsHost li')].map(row => [
      row.querySelector('strong').textContent,
      row.querySelector('.sa-status')?.textContent
    ])
  ).toEqual([
    ['Adam Zaki', 'No activities'],
    ['Nour Hassan', 'Certificate received']
  ]);
  expect(dialog.textContent).toContain('Alumni · Certificate received');
  expect(screen.queryByRole('button', { name: 'Generate certificate' }), 'not a second one by mistake').toBe(null);
  await press('Open certificate');
  expect(document.querySelector('[data-pdf]').dataset.pdf).toBe('/api/graduates/certificates/c1/file');
  await press('Student profile');
  window.miuConfirmAction.mockResolvedValueOnce(false);
  await press('Issue a new certificate');
  expect(document.querySelector('[data-pdf]')).toBe(null);
  await press('Issue a new certificate');
  expect(document.querySelector('[data-pdf]').dataset.pdf).toBe('/api/graduates/g1/certificate-preview');
  expect(writes()).toEqual([]);
  // layout.js sends every button that starts with "Back" to the previous page.
  expect(
    [...document.querySelectorAll('#graduateStudentsHost button, dialog button')].filter(button => /^Back/.test(button.textContent))
  ).toEqual([]);
  await press('Generate and download PDF');
  expect(writes()).toEqual([{ method: 'POST', url: '/api/graduates/g1/certificates', body: { again: true } }]);
  await press(/^Open the certificate of/);
  expect(document.querySelector('[data-pdf]').dataset.pdf).toBe('/api/graduates/certificates/c1/file');
});

test('an issued certificate is emailed only after a confirmation that names the address', async () => {
  answers['POST /api/graduates/certificates/c1/email'] = { email: 'nour@x.test' };
  const { writes } = await openStaff(DeanBody);
  await openBatch();
  await press('Open the profile of Nour Hassan');
  await press('Open certificate');
  window.miuConfirmAction.mockClear();
  window.miuConfirmAction.mockResolvedValueOnce(false);
  await press('Send by email');
  expect(JSON.stringify(window.miuConfirmAction.mock.calls[0])).toContain('nour@x.test');
  expect(writes(), 'cancelled: nothing is sent').toEqual([]);
  await press('Send by email');
  expect(writes()).toEqual([{ method: 'POST', url: '/api/graduates/certificates/c1/email', body: {} }]);
  expect(document.querySelector('dialog .certificate-notice').textContent, 'inside the popup').toBe('Certificate sent to nour@x.test');
});

test.each([
  ['PR', () => openStaff(PrBody)],
  ['Admin', () => openAdmin('graduates', answers, <Graduates />)]
])('%s: a graduate without activities is marked, and their certificate is given only after a question', async (_, open) => {
  const issued = { id: 'c3', studentName: 'Adam Zaki', activityCount: 0, issuedAt: '2026-06-02', issuedBy: 'dean@x.test' };
  answers['/api/graduates/g3'] = { ...profile, ...graduates[1], events: [], certificates: [] };
  answers['POST /api/graduates/g3/certificates'] = () => {
    answers['/api/graduates/g3'] = { ...answers['/api/graduates/g3'], certificates: [issued] };
    return { certificate: { id: 'c3' } };
  };
  answers['POST /api/graduates/certificates/c3/email'] = { email: 'adam@x.test' };
  const { writes } = await open();
  await openBatch();
  expect(document.body.textContent).toContain('No activities');
  await press(/Adam Zaki/);
  expect(document.querySelector('dialog .certificate-notice').textContent).toMatch(
    /^No activities\. The certificate is printed without events/
  );
  await press('Generate certificate');
  const asked = () => window.miuConfirmAction.mock.calls.at(-1)[0],
    saved = HTMLAnchorElement.prototype.click;
  const refuse = async button => {
    window.miuConfirmAction.mockResolvedValueOnce(false);
    await press(button);
    expect(asked().title).toBe('Adam Zaki has no activities');
  };
  await refuse('Generate and download PDF');
  expect(writes()).toEqual([]);
  await press('Generate and download PDF');
  expect(writes()).toHaveLength(1);
  await press('Open certificate');
  saved.mockClear();
  await refuse('Download PDF');
  expect(saved).not.toHaveBeenCalled();
  await press('Download PDF');
  expect(saved).toHaveBeenCalledTimes(1);
  await refuse('Send by email');
  expect(asked().message).toContain('adam@x.test');
  expect(writes(), 'cancelled: nothing is sent').toHaveLength(1);
  await press('Send by email');
  expect(writes()).toHaveLength(2);
});

const shownTexts = () => [...document.querySelectorAll('.certificate-line')].map(line => line.textContent);
const layerNames = () => [...document.querySelectorAll('.certificate-layers button span')].map(node => node.textContent);
const setting = (label, value) =>
  fireEvent.change(
    [...document.querySelectorAll('.certificate-side label')]
      .find(node => node.textContent.startsWith(label))
      .querySelector('input, select, textarea'),
    { target: { value } }
  );
const savedLayers = writes => writes().at(-1).body.fields.layers;

test('the template editor starts with the two automatic texts, and saves where they are placed', async () => {
  const { writes } = await openStaff(PrBody);
  await press('Manage certificate template');
  expect(layerNames(), 'the top layer first').toEqual(['Number of activities', 'Student full name']);
  await act(async () => screen.getByRole('button', { name: /^Student full name:/ }).focus());
  fireEvent.keyDown(screen.getByRole('button', { name: /^Student full name:/ }), { key: 'ArrowRight' });
  setting('Color', '#ff0000');
  expect(screen.getByRole('button', { name: 'Delete' }).disabled, 'the name is always printed').toBe(true);
  await press('Save and set as active');
  const [name, number] = template.fields.layers;
  expect(writes()).toEqual([
    {
      method: 'PUT',
      url: '/api/graduates/templates/t1',
      body: { fields: { layers: [{ ...name, x: name.x + 0.005, color: '#ff0000' }, number] } }
    }
  ]);
});

test('the MIU design is added with one button, and every part of it is a layer', async () => {
  const words = { x: 0.5, y: 0.5, size: 20, color: '#8e1b2c', align: 'center' };
  const layers = [
    { type: 'shape', kind: 'box', title: 'Background', x: 0.5, y: 0.5, width: 1, height: 1, color: '#fffdf9', thickness: 0, locked: true },
    { type: 'text', text: 'CERTIFICATE', ...words, weight: 'display' },
    { type: 'name', ...words, weight: 'display' },
    { type: 'highlights', ...words }
  ];
  const miu = { ...template, id: 't2', fileName: 'MIU certificate of appreciation', fields: { layers }, original: { layers } };
  Object.assign(answers, { 'POST /api/graduates/templates/miu': { template: miu }, 'PUT /api/graduates/templates/t2': { template: miu } });
  const { writes } = await openStaff(PrBody);
  await press('Manage certificate template');
  await press('Add the MIU design');
  expect(layerNames()).toEqual(['Events and rank', 'Student full name', 'CERTIFICATE', 'Background']);
  expect(shownTexts()).toEqual(['CERTIFICATE', 'Student Full Name', '25', 'Events Attended', '4', 'Events Organized', '1st', 'Rank']);
  await press('Events and rank');
  setting('Events Attended', 'Activities');
  expect(shownTexts()).toContain('Activities');
  await press('Hide Events and rank');
  expect(shownTexts()).not.toContain('Activities');
  await press('Show Events and rank');
  await press('CERTIFICATE');
  await press('Forward');
  await press('Delete');
  expect(layerNames()).not.toContain('CERTIFICATE');
  await press('Undo');
  expect(layerNames(), 'above the name, as before it was deleted').toEqual([
    'Events and rank',
    'CERTIFICATE',
    'Student full name',
    'Background'
  ]);
  await press('Redo');
  await press('Undo');
  await press('Reset');
  expect(layerNames(), 'as it was added').toEqual(['Events and rank', 'Student full name', 'CERTIFICATE', 'Background']);
  expect(shownTexts()).not.toContain('Activities');
  expect(screen.getByRole('button', { name: 'Reset' }).disabled).toBe(true);
  await press('Undo');
  await press(/^Background/);
  setting('Color', '#ffffff');
  await press('Issue date');
  await press('Save and set as active');
  expect(savedLayers(writes).map(layer => layer.type)).toEqual(['shape', 'name', 'text', 'highlights', 'date']);
  expect(savedLayers(writes)[0]).toEqual({ ...layers[0], color: '#ffffff' });
  expect(savedLayers(writes)[3].labels).toEqual({ attended: 'Activities' });
});

test('the template is downloaded to be signed, and the signed copy is uploaded for the same places', async () => {
  const { writes } = await openStaff(PrBody);
  answers['POST /api/graduates/templates?'] = { template: { ...template, id: 't3', fileName: 'signed.pdf' } };
  await press('Manage certificate template');
  let address;
  HTMLAnchorElement.prototype.click.mockImplementation(function () {
    address = this.getAttribute('href');
  });
  await press('Download to sign');
  expect(address).toBe('/api/graduates/templates/t1/blank');
  await press('Line');
  expect(screen.getByRole('button', { name: 'Download to sign' }).disabled, 'what is not saved would be missing').toBe(true);
  await press('Undo');
  await act(async () =>
    fireEvent.change(document.querySelector('input[aria-label="Upload signed copy"]'), {
      target: { files: [new File(['%PDF-'], 'signed.pdf', { type: 'application/pdf' })] }
    })
  );
  await settle();
  expect(writes().at(-1).url).toBe('/api/graduates/templates?name=signed.pdf&from=t1');
  expect(document.querySelector('.certificate-picker .miu-select-trigger').textContent).toContain('signed.pdf');
});

test('a design is renamed, is deleted after a question, and the one in use cannot be', async () => {
  const kept = { ...template, id: 't4', fileName: 'kept.pdf', active: true };
  answers['/api/graduates/templates'] = { templates: [template, kept] };
  answers['DELETE /api/graduates/templates/t1'] = { id: 't1' };
  const { writes } = await openStaff(PrBody);
  await press('Manage certificate template');
  expect(screen.getByLabelText(/^kept.pdf is in use/).disabled).toBe(true);
  const names = () =>
    [...document.querySelectorAll('.certificate-designs .miu-select-option')].map(
      option => option.querySelector('span').firstChild.textContent
    );
  answers['PATCH /api/graduates/templates/t1'] = { template: { ...template, fileName: 'Class of 2026' } };
  const nameBox = () => screen.queryByLabelText('Design name');
  await pressInList('Rename design.pdf');
  expect(nameBox().closest('.certificate-designs li'), 'in its own row, not in a popup').toBeTruthy();
  fireEvent.change(nameBox(), { target: { value: 'Something else' } });
  expect(fireEvent.keyDown(nameBox(), { key: 'Escape' }), 'the list stays open').toBe(false);
  expect([nameBox(), names()]).toEqual([null, ['design.pdf', 'kept.pdf']]);
  await pressInList('Rename design.pdf');
  fireEvent.change(nameBox(), { target: { value: 'Class of 2026' } });
  await pressInList('Save name');
  expect(nameBox()).toBe(null);
  expect(writes().splice(0)).toEqual([{ method: 'PATCH', url: '/api/graduates/templates/t1', body: { name: 'Class of 2026' } }]);
  expect(names()).toEqual(['Class of 2026', 'kept.pdf']);
  const before = writes().length;
  window.miuConfirmAction.mockResolvedValueOnce(false);
  await pressInList('Delete Class of 2026');
  expect(writes().length, 'nothing before the answer').toBe(before);
  await pressInList('Delete Class of 2026');
  expect([writes().at(-1).method, writes().at(-1).url]).toEqual(['DELETE', '/api/graduates/templates/t1']);
  expect(names()).toEqual(['kept.pdf']);
  answers['/api/graduates/templates'] = { templates: [template] };
});

test('texts, lines and pictures are added, edited, moved, copied, replaced and deleted, and saved with the template', async () => {
  vi.stubGlobal('createImageBitmap', async () => ({ width: 3200, height: 1600 }));
  HTMLCanvasElement.prototype.getContext = () => ({ drawImage() {}, measureText: text => ({ width: text.length * 50 }) });
  const sizes = [];
  HTMLCanvasElement.prototype.toBlob = function (done, type) {
    sizes.push([this.width, this.height, type]);
    done(new Blob(['x'], { type }));
  };
  const { writes } = await openStaff(PrBody);
  await press('Manage certificate template');
  await press('Text');
  setting('Text', '');
  expect(screen.getByRole('button', { name: 'Save and set as active' }).disabled).toBe(true);
  setting('Text', 'With thanks\nشهادة MIU');
  setting('Size', '30');
  setting('Alignment', 'left');
  expect(shownTexts().slice(-2)).toEqual(['With thanks', 'MIUشهادة ']);
  fireEvent.keyDown(document.querySelector('svg .is-chosen'), { key: 'ArrowDown' });
  await press('Duplicate');
  await press('Delete');
  await press('Line');
  setting('Width', '40');
  const pick = async label => {
    const input = document.querySelector(`.certificate-editor input[type="file"][aria-label="${label}"]`);
    await act(async () => fireEvent.change(input, { target: { files: [new File(['x'], 'sign.png', { type: 'image/png' })] } }));
    await settle();
  };
  await pick('Picture');
  expect(sizes).toEqual([[1600, 800, 'image/png']]);
  setting('Width', '40');
  await pick('Replace picture');
  await press('Save and set as active');
  expect(savedLayers(writes)).toEqual([
    ...template.fields.layers,
    { type: 'text', x: 0.5, y: 0.505, size: 30, color: '#1f2937', align: 'left', weight: 'regular', text: 'With thanks\nشهادة MIU' },
    { type: 'shape', kind: 'box', x: 0.5, y: 0.5, width: 0.4, height: 0.002, color: '#c8a04a', thickness: 0 },
    { type: 'image', fileId: 'a'.repeat(24), ratio: 0.5, x: 0.5, y: 0.5, width: 0.4 }
  ]);
});

test('Admin: the same page in the look of the Admin dashboard', async () => {
  const { host } = await openAdmin('graduates', answers, <Graduates />);
  await openBatch();
  expect([...host.querySelectorAll('tbody tr')].map(row => row.textContent)).toEqual([
    expect.stringContaining('Adam Zaki'),
    expect.stringContaining('Nour Hassan')
  ]);
  fireEvent.change(screen.getByLabelText('Sort by name'), { target: { value: '-name' } });
  expect(host.querySelector('tbody tr').textContent).toContain('Nour Hassan');
  expect(new URLSearchParams(location.search).get('sort')).toBe('-name');
  await press('Batches of Pharmacy');
  expect(location.search, 'another batch starts without the search and order').not.toContain('sort');
  await press(/^2021/);
  await press('Nour Hassan');
  expect(document.querySelector('dialog.ad-dialog').textContent).toContain('Issue a new certificate');
  expect([...host.querySelectorAll('tbody tr')].map(row => /Certificate received/.test(row.textContent))).toEqual([false, true]);
});

test('Admin: the page takes part in live updates, and its own saves carry no list of changes', async () => {
  let changed;
  const { calls, host } = await openAdmin('graduates', answers);
  window.adminDashboardData.watch = work => {
    changed = work;
    return () => {};
  };
  render(<Graduates />, { container: host });
  await settle();
  const loads = () => calls.filter(call => call.url === '/api/graduates').length,
    before = loads();
  expect(() => changed({ local: true })).not.toThrow();
  await act(async () => changed({ keys: ['graduates'] }));
  expect(loads()).toBe(before + 1);
});

test.each([
  ['PR', PrBody],
  ['Dean', DeanBody]
])('%s: undoes a graduation like the Admin', async (_, Body) => {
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
  expect(host.textContent).toContain(
    'Nour Hassan is an active student again. Their interview time in Chess was taken: they need to choose another one.'
  );
});

test.each([
  ['PR', () => openStaff(PrBody)],
  ['Admin', () => openAdmin('graduates', answers, <Graduates />)]
])('%s: downloads the events of the chosen days as one Excel file', async (_, open) => {
  await open();
  const reply = fetch.getMockImplementation(),
    before = cards(),
    asked = [];
  URL.createObjectURL = () => 'blob:x';
  URL.revokeObjectURL = () => {};
  fetch.mockImplementation(async (url, options) => {
    if (!url.startsWith('/api/report-downloads/')) return reply(url, options);
    asked.push(url);
    return {
      ok: asked.length > 1,
      headers: new Headers(),
      blob: async () => new Blob(['x']),
      json: async () => ({ message: 'There are no events in these days.' })
    };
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
