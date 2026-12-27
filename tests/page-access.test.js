// Typing another role's page address never opens it.
const test = require('node:test');
const { serverSource } = require('./helpers/server-source');
const assert = require('node:assert/strict');
const { canOpenPage, heldRoles, pageRule } = require('../services/staff/page-access');

const as = (role, committee = '', assignments = []) => heldRoles({ role, committee }, assignments);

test('each role dashboard opens only for its own role', () => {
  for (const role of ['dean', 'pr', 'sso', 'security', 'english', 'supervisor']) {
    const page = `/dashboards/${role}-dashboard.html`;
    assert.equal(canOpenPage(page, {}, as(role)), true, role);
    for (const other of ['president', 'vice_president', 'head', 'dean', 'pr', 'supervisor'].filter(item => item !== role)) {
      assert.equal(canOpenPage(page, {}, as(other)), false, `${other} on ${page}`);
    }
    assert.equal(canOpenPage(page, {}, []), false, `student on ${page}`);
  }
});

test('club pages follow the club roles; the Head of Media writes post-event reports', () => {
  for (const role of ['president', 'vice_president']) {
    for (const page of [
      '/pages/event-form.html',
      '/pages/entry-permit-form.html',
      '/pages/post-event-reports.html',
      '/pages/event-reports.html',
      '/pages/report-downloads.html'
    ]) {
      assert.equal(canOpenPage(page, {}, as(role)), true, `${role} ${page}`);
    }
  }
  assert.equal(canOpenPage('/pages/event-form.html', {}, as('head', 'HR')), true, 'heads open their assigned drafts');
  assert.equal(canOpenPage('/pages/entry-permit-form.html', {}, as('head', 'Media')), false);
  assert.equal(canOpenPage('/pages/year-plan.html', {}, as('president')), true);
  for (const roles of [as('head', 'HR'), as('dean'), []])
    assert.equal(canOpenPage('/pages/year-plan.html', {}, roles), false, 'the year plan is for whoever manages the events');
  assert.equal(canOpenPage('/pages/post-event-reports.html', {}, as('head', 'Media & Press')), true);
  assert.equal(canOpenPage('/pages/post-event-reports.html', {}, as('head', 'HR')), false);
  assert.equal(canOpenPage('/pages/event-form.html', {}, []), false, 'a student');
});

test('a person with several roles opens each of their own dashboards; custom dashboards need that role', () => {
  const roles = as('president', '', [{ role: 'president' }, { role: 'dean' }]);
  assert.equal(canOpenPage('/dashboards/dean-dashboard.html', {}, roles), true);
  assert.equal(canOpenPage('/dashboards/pr-dashboard.html', {}, roles), false);
  assert.equal(canOpenPage('/dashboards/custom-role.html', { role: 'custom_media' }, as('custom_media')), true);
  assert.equal(canOpenPage('/dashboards/custom-role.html', { role: 'custom_media' }, as('custom_other')), false);
  assert.equal(canOpenPage('/dashboards/custom-role.html', {}, as('custom_media')), false);
  assert.equal(pageRule('/pages/feed.html', {}), null, 'public pages are not checked');
});

test('the server checks every staff page before serving it', () => {
  const server = serverSource();
  const guard = server.indexOf('if (!pageAccess.pageRule(');
  assert.ok(guard > 0);
  assert.ok(guard < server.indexOf('app.use(servePages)') || server.indexOf('app.use(servePages)') < 0);
  assert.match(server.slice(guard, guard + 1400), /sendHttpErrorPage\(res, 403, 'Access denied'/);
});

test('the scanner opens for the roles that take attendance, and for nobody else by role', () => {
  const page = '/pages/attendance-scanner.html';
  for (const role of ['president', 'vice_president', 'supervisor', 'pr', 'sso', 'dean', 'miu_events', 'software_development'])
    assert.equal(canOpenPage(page, {}, as(role)), true, role);
  for (const role of ['english', 'security', 'custom_media']) assert.equal(canOpenPage(page, {}, as(role)), false, role);
  assert.equal(canOpenPage(page, {}, as('head', 'IT')), true);
  assert.equal(canOpenPage(page, {}, as('head', 'HR')), false);
  assert.equal(
    canOpenPage(
      page,
      {},
      heldRoles({
        role: 'head',
        clubId: 1,
        committee: 'HR',
        permissions: ['attendance'],
        roleAssignments: [{ role: 'head', clubId: 1, committee: 'HR', permissions: ['attendance'] }]
      })
    ),
    true,
    'a head given Attendance'
  );
  assert.equal(canOpenPage(page, {}, []), false, 'a student without a task');
});
