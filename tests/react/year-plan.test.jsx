// The club's year plan page (client/views/pages/year-plan.jsx) and the first dates of a report.
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App, Body } from '../../client/views/pages/year-plan.jsx';
import { semesterSoFar } from '../../client/lib/helpers.js';

const $ = selector => document.querySelector(selector);
const reply = (body, ok = true) => ({ ok, status: ok ? 200 : 400, json: async () => body });
let plan, sent, answer;
async function open() {
  render(<Body />);
  render(<App />);
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve));
  });
}
beforeEach(() => {
  sent = [];
  answer = reply({ request: { status: 'pending_supervisor', count: 2 }, skipped: [{ row: 4, reason: 'No date' }] });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, options = {}) => {
      if (!options.method) return plan;
      sent.push([options.method, url]);
      return answer;
    })
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('shows what is on the calendar and sends a new plan for approval', async () => {
  plan = reply({
    entries: [{ date: '2026-10-05', title: 'Robot day', description: 'Build a rover' }],
    updatedAt: '2026-09-01T10:00:00Z',
    request: { status: 'published', count: 1 }
  });
  await open();
  expect($('.year-plan-list li').textContent).toBe('5 Oct 2026Robot dayBuild a rover');
  expect($('.year-plan-review')).toBeNull();
  expect($('a[download]').getAttribute('href')).toBe('/api/club/year-plan/template');
  await act(async () => {
    fireEvent.change($('#yearPlanFile'), { target: { files: [new File(['x'], 'plan.xlsx')] } });
    await new Promise(resolve => setTimeout(resolve, 60));
  });
  expect(sent).toEqual([['PUT', '/api/club/year-plan']]);
  expect($('#yearPlanStatus').textContent).toBe('Plan sent for approval. 1 row skipped:');
  expect($('#yearPlanSkipped').textContent).toBe('Row 4: No date');
  expect($('.year-plan-review').textContent).toBe('Waiting for the Faculty Advisor2 activities');
  expect($('#yearPlanFile').disabled).toBe(true); // one plan at a time
});

test('a plan sent back says why and can be uploaded again', async () => {
  plan = reply({ entries: [], request: { status: 'changes_requested', notice: 'Add dates.', count: 1 } });
  await open();
  expect($('.year-plan-review').textContent).toBe('Changes requestedAdd dates. Fix the Excel sheet and upload it again.');
  expect($('#yearPlanFile').disabled).toBe(false);
  expect($('.year-plan-empty').textContent).toBe('No approved year plan yet.');
  expect($('#yearPlanClear')).toBeNull();
});

test('a plan that cannot be read shows the error', async () => {
  plan = reply({ message: 'Sign in again.' }, false);
  await open();
  expect($('#yearPlanStatus').textContent).toBe('Sign in again.');
  expect($('#yearPlanFile')).toBeNull();
});

test('a report starts at the beginning of the semester', () => {
  expect(semesterSoFar('2026-12-27')).toEqual({ start: '2026-09-01', end: '2026-12-27' });
  expect(semesterSoFar('2027-01-15').start).toBe('2026-09-01');
  expect(semesterSoFar('2026-05-02').start).toBe('2026-02-01');
});
