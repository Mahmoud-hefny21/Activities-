// Typing another role's page address never opens it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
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
    for (const page of ['/pages/event-form.html', '/pages/entry-permit-form.html', '/pages/post-event-reports.html', '/pages/event-reports.html', '/pages/report-downloads.html']) {
      assert.equal(canOpenPage(page, {}, as(role)), true, `${role} ${page}`);
    }
  }
  assert.equal(canOpenPage('/pages/event-form.html', {}, as('head', 'HR')), true, 'heads open their assigned drafts');
  assert.equal(canOpenPage('/pages/entry-permit-form.html', {}, as('head', 'Media')), false);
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
  const server = fs.readFileSync(require.resolve('../server'), 'utf8').replace(/\r\n/g, '\n');
  const guard = server.indexOf("const access = require('./services/staff/page-access');");
  assert.ok(guard > 0);
  assert.ok(guard < server.indexOf('app.use(servePages)') || server.indexOf('app.use(servePages)') < 0);
  assert.match(server.slice(guard, guard + 1400), /sendHttpErrorPage\(res, 403, 'Access denied'/);
});
