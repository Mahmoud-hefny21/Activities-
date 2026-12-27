// The scanner reads circular passes with the camera only: no image upload and no pasted codes.
import { afterEach, expect, test } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { countdown } from '../../client/components/attendance/student-qr.jsx';
import { Scanner } from '../../client/components/attendance/scanner.jsx';
import { attendancePage } from '../../client/lib/helpers.js';

afterEach(cleanup);

const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const event = {
  source: 'club',
  clubId: 1,
  eventIndex: 3,
  eventRequestId: 2,
  title: 'Workshop',
  date: '2099-01-01',
  time: '10:00',
  logoLabel: 'Utopia'
};
const $ = selector => document.querySelector(selector);

async function page(fetcher) {
  window.fetch = fetcher;
  await act(async () => {
    render(<Scanner />);
  });
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 20));
  });
}

test('the upload-image / paste-code fallback is gone; the camera scanner and ring remain', async () => {
  await page(async url => {
    if (url.endsWith('/managed-events')) return reply({ items: [event] });
    return reply({ state: 'open', serverNow: Date.now(), settings: {}, registrationCount: 1, attendanceCount: 0, title: 'Workshop' });
  });
  expect($('.ra-manual-fallback')).toBeNull();
  expect($('[data-ra-file]')).toBeNull();
  expect($('[data-ra-manual]')).toBeNull();
  expect(document.body.textContent).not.toMatch(/Upload QR image|Paste scanned code|Validate scanned code/);
  expect($('[data-ra-camera]')).not.toBeNull();
  expect($('.ra-circle-reticle')).not.toBeNull();
  expect($('.ra-scanner-idle').textContent).toMatch(/Fit the pass inside the ring/);
});

test('the scanner opens on the event its link names, a club’s or MIU’s, not on the first one', async () => {
  const first = { ...event, eventIndex: 0, eventRequestId: 1, title: 'First' };
  const otherClub = { ...event, clubId: 9, title: 'Other club' };
  history.replaceState(null, '', attendancePage('attendance-scanner', { clubId: '1', eventRequestId: '2' }));
  await page(async url =>
    reply(url.endsWith('/managed-events') ? { items: [first, otherClub, event] } : { state: 'open', serverNow: Date.now(), settings: {} })
  );
  expect(JSON.parse($('#scannerEvent').value)).toMatchObject({ clubId: 1, eventRequestId: 2 });
  cleanup();
  const university = { ...event, source: 'miu', clubId: 0, eventIndex: 7, eventRequestId: 7 };
  history.replaceState(null, '', attendancePage('attendance-scanner', { clubId: 0, eventRequestId: 7 }));
  await page(async url =>
    reply(url.endsWith('/managed-events') ? { items: [first, event, university] } : { state: 'open', serverNow: Date.now(), settings: {} })
  );
  expect(JSON.parse($('#scannerEvent').value)).toMatchObject({ source: 'miu', eventRequestId: 7 });
  history.replaceState(null, '', '/');
});

test('with no assigned event nothing is sent to the scan endpoint', async () => {
  const calls = [];
  await page(async url => {
    calls.push(url);
    return reply({ items: [] });
  });
  expect(calls.some(url => url.includes('/scan'))).toBe(false);
});

const ended = {
  state: 'closed',
  ended: { at: Date.now() - 25 * 60000, reviewed: false },
  checkoutState: 'open',
  checkoutClosesAt: Date.now() + 3600000,
  serverNow: Date.now(),
  settings: {},
  registrationCount: 3,
  attendanceCount: 2,
  checkedOutCount: 1,
  title: 'Workshop'
};
const button = name => [...document.querySelectorAll('button')].find(item => item.textContent === name);

test('after check-in ends the camera gives way to Add person, for the same event; Check out still scans', async () => {
  const sent = [];
  let answer = reply({ message: 'This student is not registered for the event.' }, 403);
  await page(async (url, options) => {
    if (url.endsWith('/managed-events')) return reply({ items: [event] });
    if (options?.method === 'POST') {
      sent.push([url, options.body]);
      return answer;
    }
    return reply(ended);
  });
  const form = $('[data-ra-late]');
  expect(form.textContent).toContain('25 min ago');
  expect($('.ra-scanner-viewport').hidden).toBe(true);
  expect($('[data-ra-camera]').hidden).toBe(true);
  expect(JSON.parse($('#scannerEvent').value).eventRequestId).toBe(2);
  const add = async () => {
    form.elements.email.value = 'a@miuegypt.edu.eg';
    await act(async () => {
      form.requestSubmit();
      await new Promise(resolve => setTimeout(resolve, 20));
    });
  };
  await add();
  expect($('.ra-late-feedback').textContent).toBe('This student is not registered for the event.');
  expect(form.elements.email.value).toBe('a@miuegypt.edu.eg');
  answer = reply(
    {
      result: 'added',
      color: 'green',
      savedToDatabase: true,
      name: 'Student A',
      note: 'No check-in. Added by President 25 min after the event ended.'
    },
    201
  );
  await add();
  expect(sent.at(-1)).toEqual(['/api/reverse-attendance/club/1/3/late?eventRequestId=2', '{"email":"a@miuegypt.edu.eg"}']);
  expect($('[data-ra-result]').textContent).toContain('ADDED');
  expect($('[data-ra-result]').textContent).toContain('Added by President 25 min after');
  await act(async () => {
    button('Add another person').click();
  });
  expect(form.hidden).toBe(false);
  expect(form.elements.email.value).toBe('');
  await act(async () => {
    button('Check out').click();
  });
  expect($('[data-ra-late]')).toBeNull();
  expect($('[data-ra-camera]').disabled).toBe(false);
  expect($('.ra-scanner-viewport').hidden).toBe(false);
});

test('once the Faculty Advisor reviewed the list nobody can be added', async () => {
  await page(async url =>
    reply(
      url.endsWith('/managed-events')
        ? { items: [event] }
        : { ...ended, checkoutState: 'closed', ended: { at: Date.now() - 74 * 3600000, reviewed: true } }
    )
  );
  expect($('[data-ra-late]').textContent).toContain('already reviewed');
  expect($('[data-ra-late] input')).toBeNull();
  expect($('.ra-mode-switch').hidden).toBe(true);
});

test('the time left is written in days, hours or minutes', () => {
  expect([281100, 18720, 90, 0].map(countdown)).toEqual(['3 d 6 h', '5 h 12 min', '1 min 30 s', '0 min 0 s']);
});

test('a whole MIU email asks for that student in the chosen event and shows who it is', async () => {
  const asked = [];
  await page(async url => {
    if (url.endsWith('/managed-events')) return reply({ items: [event] });
    if (url.includes('/late')) {
      asked.push(url);
      return reply({ name: 'Nour Tarek', universityId: '2024/00001', major: 'Business' });
    }
    return reply(ended);
  });
  await act(async () => {
    fireEvent.change($('[data-ra-late] input'), { target: { value: 'a@miuegypt.edu.eg' } });
    await new Promise(resolve => setTimeout(resolve, 400));
  });
  expect(asked).toEqual(['/api/reverse-attendance/club/1/3/late?eventRequestId=2&email=a%40miuegypt.edu.eg']);
  expect($('.ra-late-person').textContent).toContain('Nour Tarek');
});
