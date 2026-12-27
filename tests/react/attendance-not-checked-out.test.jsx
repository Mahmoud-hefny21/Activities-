import { expect, test } from 'vitest';
import { stayText, checkoutLine } from '../../client/lib/checkout-label.js';

// Every attendance list (club records table, PR/SSO/Dean sheets, Faculty Advisor review) shows the same text.
test('attendance lists mark people who never checked out once check-out time is over', () => {
  expect(stayText({ checkoutStatus: 'not_checked_out' })).toBe('Not checked out');
  expect(checkoutLine({ checkoutStatus: 'not_checked_out' })).toBe('Not checked out');
  expect(stayText({ checkoutStatus: 'open' })).toBe('Check-out open');
  expect(stayText({ checkoutStatus: 'checked_out', timeStayed: '1 h 5 min' })).toBe('1 h 5 min');
  expect(checkoutLine({ checkoutStatus: 'checked_out', checkedOutAt: '2026-10-19T12:00:00Z', timeStayed: '1 h 5 min' })).toMatch(
    /^Checked out .+ · stayed 1 h 5 min$/
  );
  expect(stayText({})).toBe('');
});
