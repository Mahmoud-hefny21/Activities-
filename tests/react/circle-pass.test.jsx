import { afterEach, expect, test } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { StudentQr } from '../../client/components/attendance/reverse-attendance.jsx';
import { handleScan } from '../../client/components/attendance/scanner.jsx';

afterEach(cleanup);

const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

test('StudentQr displays the server-rendered circular pass image instead of a square QR', async () => {
  const event = { source: 'club', clubId: 1, eventIndex: 3, eventRequestId: 2, title: 'Workshop', date: '2099-01-01', time: '10:00', logoLabel: 'Utopia' };
  const now = Date.now();
  window.fetch = async url => {
    if (url.endsWith('/my-events')) return reply({ items: [event] });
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

  await act(async () => { render(<StudentQr />); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });

  const img = document.querySelector('[data-ra-qr] img.activities-circle-pass');
  expect(img).not.toBeNull();
  expect(img.getAttribute('src')).toBe('/api/reverse-attendance/club/1/3/qr/image?code=a1b2c3d4e5f6&eventRequestId=2');
  expect(document.querySelector('[data-ra-qr] canvas')).toBeNull();
});

test('StudentQr shows one part only: Check in, then Check out after check-in, then nothing after check-out', async () => {
  const event = { source: 'club', clubId: 1, eventIndex: 3, eventRequestId: 2, title: 'Workshop', date: '2099-01-01', time: '10:00', logoLabel: 'Utopia' };
  const pass = () => ({ available: true, qrImageUrl: '/x.png', serverNow: Date.now(), expiresAt: Date.now() + 15000, message: 'm' });
  let answer = pass();
  window.fetch = async url => reply(url.endsWith('/my-events') ? { items: [event] } : answer);
  const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });
  const refresh = async next => { answer = next; await act(async () => { document.querySelector('[data-ra-refresh]').click(); }); await settle(); };
  const labels = () => [...document.querySelectorAll('.ra-mode-switch')].map(node => node.textContent);
  const card = () => document.querySelector('.ra-student-pass-card').dataset.scanMode;

  await act(async () => { render(<StudentQr />); });
  await settle();
  expect([labels(), card()]).toEqual([['Check in'], 'in']);
  await refresh({ ...pass(), attended: true, attendedAt: '2099-01-01T08:00:00Z' });
  expect([labels(), card()]).toEqual([['Check out'], 'out']);
  expect(document.querySelector('.activities-circle-pass').alt).toMatch(/^Rotating check-out QR/);
  await refresh({ attended: true, checkedOutAt: '2099-01-01T09:00:00Z', serverNow: Date.now(), message: 'You checked out.' });
  expect([labels(), card()]).toEqual([[], undefined]);
  expect(document.querySelector('.activities-circle-pass')).toBeNull();
});

test('handleScan resolves circular codes via /api/qr/resolve-circle and passes the exact payload to the scan handler', async () => {
  const calls = [];
  window.fetch = async (url, options) => {
    calls.push([url, options]);
    return reply({ payload: 'ra1.original.payload.token' });
  };
  let received = null;
  await handleScan('a1b2c3d4e5f6', payload => { received = payload; });
  expect(calls.length).toBe(1);
  expect(calls[0][0]).toBe('/api/qr/resolve-circle');
  expect(JSON.parse(calls[0][1].body)).toEqual({ code: 'a1b2c3d4e5f6' });
  expect(received).toBe('ra1.original.payload.token');
});
