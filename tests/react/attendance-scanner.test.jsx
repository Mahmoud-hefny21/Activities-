// The scanner reads circular passes with the camera only: no image upload and no pasted codes.
import { afterEach, expect, test } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { Scanner } from '../../client/components/attendance/scanner.jsx';

afterEach(cleanup);

const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const event = { source: 'club', clubId: 1, eventIndex: 3, eventRequestId: 2, title: 'Workshop', date: '2099-01-01', time: '10:00', logoLabel: 'Utopia' };
const $ = selector => document.querySelector(selector);

async function page(fetcher) {
  window.fetch = fetcher;
  await act(async () => { render(<Scanner />); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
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

test('with no assigned event nothing is sent to the scan endpoint', async () => {
  const calls = [];
  await page(async url => { calls.push(url); return reply({ items: [] }); });
  expect(calls.some(url => url.includes('/scan'))).toBe(false);
});

test('after check-in closes, check-out stays open: the scanner switches to Check out and the camera stays available', async () => {
  const closesAt = Date.now() + 3600000;
  await page(async url => {
    if (url.endsWith('/managed-events')) return reply({ items: [event] });
    return reply({ state: 'closed', checkoutState: 'open', checkoutClosesAt: closesAt, serverNow: Date.now(), settings: {}, registrationCount: 3, attendanceCount: 2, checkedOutCount: 1, title: 'Workshop' });
  });
  const [checkIn, checkOut] = document.querySelectorAll('.ra-mode-switch button');
  expect(checkIn.textContent).toBe('Check in');
  expect(checkOut.getAttribute('aria-pressed')).toBe('true');
  expect($('[data-ra-camera]').disabled).toBe(false);
  expect([...document.querySelectorAll('.ra-event-numbers > div')].map(box => box.textContent)).toEqual(['Registered3', 'Attended2', 'Checked out1']);
  expect(document.body.textContent).toMatch(/Check-in is closed\. Check-out is open until/);
  await act(async () => { checkIn.click(); });
  expect(checkIn.getAttribute('aria-pressed')).toBe('true');
});
