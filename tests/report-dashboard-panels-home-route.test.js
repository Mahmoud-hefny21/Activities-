'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { connectReportDashboardPanels } = require('../client/lib/report-dashboard-panels.mjs');

test('public homepage exits before attaching dashboard panel observers or preloads', t => {
  t.mock.method(globalThis, 'fetch', () => {
    throw new Error('Dashboard datasets must not load on the public homepage.');
  });
  globalThis.location = { pathname: '/' };
  globalThis.document = new Proxy(
    {},
    {
      get() {
        throw new Error('Dashboard DOM must not be inspected on the public homepage.');
      }
    }
  );
  t.after(() => {
    delete globalThis.location;
    delete globalThis.document;
  });
  assert.doesNotThrow(connectReportDashboardPanels);
});
