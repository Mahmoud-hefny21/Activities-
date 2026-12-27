// One Back, the phone's own or the site's, undoes one step inside a page (client/scripts/layout/01-back-and-session.js).
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const source = readFileSync('public/assets/js/layout.js', 'utf8').replaceAll('\r', '');
const start = source.indexOf('const stepBack = () => {');
const connect = new Function(source.slice(start, source.indexOf('// True only when Back leads to', start)));
let sections;
const settled = () => new Promise(resolve => setTimeout(resolve, 60));

beforeEach(() => {
  history.replaceState(null, '', '/dashboard');
  sections = [];
  window.miuDashboardGoBack = () => Boolean(sections.pop());
});
afterEach(() => {
  delete window.miuDashboardGoBack;
  delete window.miuInnerView;
});

test('each step has its own entry: Back undoes one, Forward none, and an entry left over is passed', async () => {
  connect();
  const open = name => {
    sections.push(name);
    window.miuAddStep();
  };
  open('overview');
  open('requests');
  expect(history.state.miuStep).toBe(2);

  const report = { back: vi.fn(() => (window.miuInnerView = null)) };
  window.miuInnerView = report;
  window.miuAddStep();
  history.back();
  await settled();
  expect(report.back).toHaveBeenCalledOnce();
  expect(sections).toEqual(['overview', 'requests']);

  history.back();
  await settled();
  expect(sections).toEqual(['overview']);

  history.forward();
  await settled();
  expect(sections).toEqual(['overview']);
  expect(history.state.miuStep).toBe(1);

  sections = [];
  const back = vi.spyOn(history, 'back');
  history.go(-1);
  await settled();
  expect(back).toHaveBeenCalledOnce();
  back.mockRestore();
});
