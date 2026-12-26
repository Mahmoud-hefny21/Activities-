const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pageHtml } = require('./page-html');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const loginPage = read('client/views/pages/applicant-login.jsx');
const { studentReturnTarget, googleReturnTarget } = require('../client/lib/return-target.mjs');
const origin = 'https://miu-activities.vercel.app';
const layoutScript = read('public/assets/js/layout.js');

// The sign-in page's real return rule (client/lib/return-target.mjs) for a given ?redirect= value.
const returnTargetFor = search => studentReturnTarget(search, origin);

test('after sign-in the default destination is the home page, not the profile', () => {
  assert.equal(returnTargetFor(''), '/');
});

test('a same-site redirect is kept', () => {
  assert.equal(returnTargetFor('?redirect=' + encodeURIComponent('/pages/events.html?id=4#top')), '/pages/events.html?id=4#top');
});

test('security: redirect never leaves the site (open redirect)', () => {
  for (const evil of [
    'https://evil.example/steal',
    '//evil.example/steal',
    '/\\evil.example',
    '/.//evil.example/steal',
    '/x/..//evil.example',
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    ' https://evil.example',
  ]) {
    const target = returnTargetFor('?redirect=' + encodeURIComponent(evil));
    assert.ok(target.startsWith('/') && !target.startsWith('//') && !target.startsWith('/\\'), `${evil} -> ${target}`);
    assert.doesNotMatch(target, /evil\.example|javascript:|data:/i, `${evil} -> ${target}`);
  }
});

test('Google routes verified staff to their dashboard and students to their safe return target', () => {
  const search = '?redirect=' + encodeURIComponent('/?apply=14');
  const target = result => googleReturnTarget(result, search, origin);
  assert.equal(target({ authenticated: true, role: 'vice_president', redirect: '/club-dashboard' }), '/club-dashboard');
  assert.equal(target({ authenticated: true, role: 'student', redirect: '/club-dashboard' }), '/?apply=14');
  assert.equal(target({ authenticated: true, role: 'vice_president', redirect: '//evil.example' }), '/?apply=14');
  assert.equal(target({ authenticated: true, role: 'vice_president', redirect: '/.//evil.example' }), '/?apply=14');
  assert.equal(target({ authenticated: false, role: 'vice_president', redirect: '/club-dashboard' }), '/?apply=14');
  // Multi-role staff get no redirect from the server, so they stay on the page they signed in from.
  assert.equal(target({ authenticated: true, role: 'vice_president', redirect: null }), '/?apply=14');
  assert.equal(googleReturnTarget({ authenticated: true, role: 'vice_president', redirect: null }, '', origin), '/');
  assert.match(read('server.js'), /redirect: multiRole \? null : staff\.redirect/);
  assert.match(loginPage, /window\.location\.replace\(linkExistingAccount \? returnTarget\(\) : googleReturnTarget\(result, /);
});

test('header says Sign in the first time and Log in after a previous sign-in', () => {
  assert.match(layoutScript, /let label = 'Sign in';/);
  assert.match(layoutScript, /getItem\('miu:signed-in-before'\) === '1'\) label = 'Log in'/);
  assert.match(layoutScript, /setItem\('miu:signed-in-before', '1'\)/);
  assert.match(pageHtml('/components/site-header.html'), /<span>Sign in<\/span>/);
});

test('login page uses the same Sign in / Log in wording', () => {
  assert.match(loginPage, /getItem\('miu:signed-in-before'\) === '1'/);
  assert.match(loginPage, /signedInBefore\(\) \? 'Log in' : 'Sign in'/);
  assert.match(loginPage, /<h1 id="loginTitle">\{wording\}<\/h1>/);
  assert.match(loginPage, /id="loginSubmitBtn">\{wording\}<\/button>/);
});

test('security: labels are set as plain text, never as HTML', () => {
  assert.doesNotMatch(loginPage, /dangerouslySetInnerHTML|innerHTML/);
  assert.doesNotMatch(layoutScript, /span\.innerHTML = label/);
});

test('security: the remembered flag holds no personal data', () => {
  const writes = layoutScript.match(/setItem\('miu:signed-in-before', [^)]*\)/g) || [];
  assert.deepEqual(writes, ["setItem('miu:signed-in-before', '1')"]);
});

test('the header button label is tall enough that letters like "g" are not cut off', () => {
  assert.match(read('public/assets/css/responsive.css'), /\.nav-right \.nav-signin-btn span \{[^}]*line-height: 1\.35/);
});
