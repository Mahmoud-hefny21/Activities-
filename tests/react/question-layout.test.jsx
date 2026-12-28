// The questions a club adds: which stand side by side and which take the whole line (client/lib/question-layout.js).
import { expect, test } from 'vitest';
import { wideQuestions } from '../../client/lib/question-layout.js';

const short = { type: 'select', label: 'Teamwork' },
  long = { type: 'textarea', label: 'Tell us more' };

test('short questions pair up, long ones take the line, and none stands beside an empty place', () => {
  expect(wideQuestions([short, short])).toEqual([false, false]);
  expect(wideQuestions([short, long, short, short])).toEqual([true, true, false, false]);
  expect(wideQuestions([short, short, short])).toEqual([false, false, true]);
  expect(wideQuestions([{ type: 'text', label: 'x'.repeat(61) }, short, short])).toEqual([true, false, false]);
  expect(wideQuestions([])).toEqual([]);
});
