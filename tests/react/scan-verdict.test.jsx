import { expect, test } from 'vitest';
import { sortBadges } from '../../client/components/club-dashboard/member-roster.jsx';
import { passNote } from '../../client/components/attendance/student-qr.jsx';
import { stayLines, toneFor } from '../../client/components/attendance/scanner.jsx';

test('each scan outcome gets its own colour: green saved, orange already in, red phone or account problem', () => {
  expect(toneFor({ result: 'recorded', color: 'green' })).toBe('green');
  expect(toneFor({ result: 'duplicate', color: 'red' })).toBe('orange');
  expect(toneFor({ result: 'device_used', color: 'red' })).toBe('red');
  expect(toneFor({ result: 'verification_required', color: 'yellow' })).toBe('red');
  expect(toneFor({ color: 'red', message: 'Expired' })).toBe('red');
});

test('time at the event in plain words: left early or full attendance', () => {
  expect(stayLines('30 min of 2 h (left early)')).toEqual(['Left before the event ended', 'Stayed 30 min of 2 h']);
  expect(stayLines('2 h 5 min (full attendance)')).toEqual(['Stayed 2 h 5 min \u00b7 full attendance']);
  expect(stayLines('45 min')).toEqual(['Stayed 45 min']);
  expect(stayLines(undefined)).toEqual([]);
});

test('badges list from the top of the club down, Member last', () => {
  expect(
    sortBadges([
      'Member',
      'MUNDP Director',
      'Assistant Secretary General for Academic Affairs',
      'Head of PR',
      'Director General',
      'Secretary General',
      'Vice President',
      'President',
      'Writer',
      'MUNDP Associate Director'
    ])
  ).toEqual([
    'President',
    'Vice President',
    'Secretary General',
    'Assistant Secretary General for Academic Affairs',
    'Director General',
    'MUNDP Director',
    'MUNDP Associate Director',
    'Head of PR',
    'Writer',
    'Member'
  ]);
});

test('search and committee chips can hide member cards: no layout rule shows a [hidden] card again', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync('public/assets/css/site-theme.css', 'utf8');
  expect(css).toMatch(/#memberManagerDialog, \.club-members-panel\) \.member-roster-card\[hidden\]\s*\{\s*display: none !important;/);
});

test('the student reads whether the pass was scanned: waiting, saved, or refused with the reason', () => {
  const at = Date.parse('2026-10-19T12:00:00Z'),
    saved = new Date(at).toISOString();
  expect(passNote({})).toBeNull(); // the QR is not open yet
  expect(passNote({ showing: true })[2]).toBe('Not scanned yet');
  expect(passNote({ showing: true, lastScan: { result: 'device_used', at } }).slice(0, 3)).toEqual(['red', '\u2715', 'Not saved']);
  expect(passNote({ showing: true, lastScan: { result: 'rejected', message: 'You are not registered.', at } })[3]).toBe(
    'You are not registered.'
  );
  expect(passNote({ showing: true, attendedAt: saved, lastScan: { result: 'recorded', at } })[2]).toBe('Check-in saved');
  expect(passNote({ showing: true, attendedAt: saved, lastScan: { result: 'device_used', at: at - 1000 } })[2]).toBe('Check-in saved');
  expect(passNote({ showing: true, attendedAt: saved, lastScan: { result: 'checkout_qr', at: at + 1000 } })[2]).toBe(
    'You are already checked in'
  );
  expect(passNote({ attendedAt: saved, checkedOutAt: saved })[2]).toBe('Check-out saved');
});
