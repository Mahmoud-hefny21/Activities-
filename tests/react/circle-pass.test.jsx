import { afterEach, expect, test } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { StudentQr } from '../../client/components/attendance/student-qr.jsx';
import { holdPass, resolvePass, watchPass } from '../../client/components/attendance/scanner.jsx';

afterEach(cleanup);

const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

test('StudentQr displays the server-rendered circular pass image instead of a square QR', async () => {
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
  const now = Date.now();
  window.fetch = async url => {
    if (url.endsWith('/my-events')) return reply({ items: [event, { ...event, eventIndex: 4, eventRequestId: 5, title: 'Second workshop' }] });
    if (url.includes('/qr')) {
      return reply({
        available: true,
        token: 'ra1.abc.def.ghi',
        circleCode: 'a1b2c3d4e5f6',
        qrImageUrl: '/api/reverse-attendance/club/1/3/qr/image?code=a1b2c3d4e5f6&eventRequestId=2',
        serverNow: now,
        expiresAt: now + 15000,
        message: 'Show this QR to the attendance Faculty Advisor.'
      });
    }
    return reply({});
  };
  // On a small phone the page scrolls to the pass, once, and only when its picture is there to scroll to.
  const scrolledTo = [];
  Element.prototype.scrollIntoView = function () {
    scrolledTo.push(this.querySelectorAll('img').length);
  };

  await act(async () => {
    render(<StudentQr />);
  });
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 30));
  });

  const img = document.querySelector('[data-ra-qr] img.activities-circle-pass');
  expect(img).not.toBeNull();
  expect(img.getAttribute('src')).toBe('/api/reverse-attendance/club/1/3/qr/image?code=a1b2c3d4e5f6&eventRequestId=2');
  expect(document.querySelector('[data-ra-qr] canvas')).toBeNull();
  expect(scrolledTo).toEqual([1]);
  const select = document.querySelector('select');
  await act(async () => {
    fireEvent.change(select, { target: { value: select.querySelectorAll('option')[1].value } });
    await new Promise(resolve => setTimeout(resolve, 30));
  });
  expect(scrolledTo).toEqual([1, 1]);
  delete Element.prototype.scrollIntoView;
});

test('StudentQr shows one part only: Check in, then Check out after check-in, then nothing after check-out', async () => {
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
  const pass = () => ({ available: true, qrImageUrl: '/x.png', serverNow: Date.now(), expiresAt: Date.now() + 15000, message: 'm' });
  let answer = pass();
  window.fetch = async url => reply(url.endsWith('/my-events') ? { items: [event] } : answer);
  const settle = () =>
    act(async () => {
      await new Promise(resolve => setTimeout(resolve, 30));
    });
  const refresh = async next => {
    answer = next;
    await act(async () => {
      window.dispatchEvent(new Event('dashboard:refresh'));
    });
    await settle();
  };
  const labels = () => [...document.querySelectorAll('.ra-mode-switch')].map(node => node.textContent);
  const card = () => document.querySelector('.ra-student-pass-card').dataset.scanMode;

  await act(async () => {
    render(<StudentQr />);
  });
  await settle();
  expect([labels(), card()]).toEqual([['Check in'], 'in']);
  await refresh({ ...pass(), attended: true, attendedAt: '2099-01-01T08:00:00Z' });
  expect([labels(), card()]).toEqual([['Check out'], 'out']);
  expect(document.querySelector('.activities-circle-pass').alt).toMatch(/^Rotating check-out QR/);
  await refresh({ attended: true, checkedOutAt: '2099-01-01T09:00:00Z', serverNow: Date.now(), message: 'You checked out.' });
  expect([labels(), card()]).toEqual([[], undefined]);
  expect(document.querySelector('.activities-circle-pass')).toBeNull();
});

test('resolvePass asks /api/qr/resolve-circle for the code and returns its exact payload', async () => {
  const calls = [];
  window.fetch = async (url, options) => {
    calls.push([url, options]);
    return reply({ payload: 'ra1.original.payload.token' });
  };
  const received = await resolvePass('a1b2c3d4e5f6');
  expect(calls.length).toBe(1);
  expect(calls[0][0]).toBe('/api/qr/resolve-circle');
  expect(JSON.parse(calls[0][1].body)).toEqual({ code: 'a1b2c3d4e5f6' });
  expect(received).toBe('ra1.original.payload.token');
});

test('a pass counts only after the same reading three times over half a second', () => {
  const read = (...list) => list.reduce((held, [code, time]) => holdPass(held, code, time), null).sure;
  expect(read(['a', 0])).toBe(false);
  expect(read(['a', 0], ['a', 100], ['a', 300])).toBe(false); // too short
  expect(read(['a', 0], ['a', 600])).toBe(false); // too few
  expect(read(['a', 0], ['a', 250], ['b', 500], ['a', 750])).toBe(false); // another reading in between starts again
  expect(read(['a', 0], ['a', 250], ['a', 500])).toBe(true);
});

test('while a pass is not confirmed the scanner says what to change', () => {
  const at = (x, size = 0.8) => ({ x, y: 0.5, size });
  const play = (count, passAt, watch = {}, start = 0) => {
    for (let i = 0; i < count; i++) watch = watchPass(watch, { code: '', pass: passAt(i), time: start + i * 100 });
    return watch;
  };
  expect(watchPass({}, { code: 'a', pass: null, time: 0 }).tip).toBe('hold'); // being read
  expect(play(20, () => null).tip).toBeUndefined(); // no pass
  expect(play(5, i => at(i / 10)).tip).toBeUndefined(); // the phone is only being brought in front
  expect(play(9, i => at(i % 2 ? 0.4 : 0.6)).tip).toBe('shake');
  expect(play(9, i => (i % 2 ? null : at(i % 4 ? 0.2 : 0.8))).tip).toBe('shake'); // out of the picture in between
  expect(play(9, () => at(0.5, 0.2)).tip).toBe('closer');
  expect(play(9, () => at(0.5)).tip).toBe('hold');
  expect(watchPass({}, { code: 'a', pass: at(0.5, 0.2), time: 0 }).tip).toBe('closer'); // far, though it can be read
  const passedBy = play(3, i => at(i / 5));
  expect(watchPass(passedBy, { code: '', pass: null, time: 400 }).tip).toBe('hold'); // gone before it was read
  expect(watchPass(passedBy, { code: '', pass: null, time: 2000 }).tip).toBeUndefined();
});
