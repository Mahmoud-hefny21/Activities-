import { expect, test } from 'vitest';
import { sortBadges } from '../../client/components/club-dashboard/member-roster.jsx';
import { toneFor } from '../../client/components/attendance/reverse-attendance.jsx';

test('each scan outcome gets its own colour: green saved, orange already in, red phone or account problem', () => {
  expect(toneFor({ result: 'recorded', color: 'green' })).toBe('green');
  expect(toneFor({ result: 'duplicate', color: 'red' })).toBe('orange');
  expect(toneFor({ result: 'device_used', color: 'red' })).toBe('red');
  expect(toneFor({ result: 'verification_required', color: 'yellow' })).toBe('red');
  expect(toneFor({ result: 'verification_required', color: 'yellow', newPhone: true })).toBe('red');
  expect(toneFor({ color: 'red', message: 'Expired' })).toBe('red');
});

test('badges list from the top of the club down, Member last', () => {
  expect(sortBadges(['Member', 'MUNDP Director', 'Assistant Secretary General for Academic Affairs', 'Head of PR', 'Director General',
    'Secretary General', 'Vice President', 'President', 'Writer', 'MUNDP Associate Director'])).toEqual([
    'President', 'Vice President', 'Secretary General', 'Assistant Secretary General for Academic Affairs', 'Director General',
    'MUNDP Director', 'MUNDP Associate Director', 'Head of PR', 'Writer', 'Member']);
});

test('search and committee chips can hide member cards: no layout rule shows a [hidden] card again', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync('public/assets/css/redesign.css', 'utf8');
  expect(css).toMatch(/#memberManagerDialog \.member-roster-card\[hidden\]\s*\{\s*display: none !important;/);
});
