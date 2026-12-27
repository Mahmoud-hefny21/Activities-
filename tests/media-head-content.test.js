// A club's Head of Media manages the club's content like the president and vice president.
const test = require('node:test');
const { serverSource } = require('./helpers/server-source');
const assert = require('node:assert/strict');
const vm = require('node:vm');

const server = serverSource();
const rules = (() => {
  const start = server.indexOf('const isClubOwner = account =>');
  const end = server.indexOf('\n', server.indexOf('const canManageMembers = account =>'));
  const context = vm.createContext({
    headPermissions: require('../services/clubs/head-permissions'),
    ...require('../services/clubs/committee-match')
  });
  vm.runInContext(server.slice(start, end).replace(/^const /gm, 'var '), context);
  return context;
})();

test('the Head of Media of any club manages content; other heads do not', () => {
  for (const committee of ['Media', 'Media & Press', 'Marketing & Media', 'Content Creation & Media', 'media committee']) {
    assert.equal(rules.canManageClubContent({ role: 'head', committee }), true, committee);
  }
  for (const committee of ['IT', 'PR', 'Multimedia', 'HR', ''])
    assert.equal(rules.canManageClubContent({ role: 'head', committee }), false, committee);
  assert.equal(rules.canManageClubContent({ role: 'president' }), true);
  assert.equal(rules.canManageClubContent({ role: 'vice_president' }), true);
  assert.equal(rules.canManageClubContent({ role: 'pr', committee: 'Media' }), false);
});

test('content routes use the content-manager rule, and entry permits stay with the president and vice president', () => {
  const route = (method, path) => {
    const a = server.indexOf(`app.${method}('${path}'`);
    assert.ok(a >= 0, path);
    return server.slice(a, server.indexOf('\n});', a));
  };
  for (const type of ['event', 'feed', 'sponsor', 'booth', 'entry_permit']) {
    assert.equal(rules.canManageContentType({ role: 'vice_president' }, type), true, type);
    assert.equal(rules.canManageContentType({ role: 'head', committee: 'Media' }, type), type !== 'entry_permit', type);
    assert.equal(rules.canManageContentType({ role: 'head', committee: 'PR' }, type), false, type);
  }
  assert.match(route('post', '/api/club/content'), /canManageContentType\(req\.clubAccount, req\.body\.type\)/);
  assert.match(route('get', '/api/club/content'), /if \(!canManageClubContent\(req\.clubAccount\)\) \{\n\s+filter\.assignedHeadEmail/);
  for (const method of ['put', 'delete'])
    assert.match(route(method, '/api/club/content/:id'), /canManageContentType\(req\.clubAccount, record\.type\)/);
  assert.match(server, /canManageContent: canManageClubContent\(account\)/);
});
