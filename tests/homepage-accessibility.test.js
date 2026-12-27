'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { pageHtml } = require('./page-html');

const markup = pageHtml('/index.html');
const clubFilters = fs.readFileSync(require.resolve('../client/components/clubs/club-filters.jsx'), 'utf8');
const foundationCss = fs.readFileSync(require.resolve('../client/styles/foundation.css'), 'utf8');
const contentFormCss = fs.readFileSync(require.resolve('../public/assets/css/pages/content-form.css'), 'utf8');

test('club application fields have programmatically associated labels', () => {
  const fieldIds = [
    'applicationFirstName',
    'applicationLastName',
    'applicationUniversityId',
    'applicationMajor',
    'applicationEmail',
    'applicationPhone',
    'applicationCommitteeInput',
    'applicationSlot',
    'applicationMotivation',
    'applicationNotes'
  ];

  for (const id of fieldIds) {
    assert.match(markup, new RegExp(`<label\\s+for="${id}"`), `${id} label must reference its field`);
    assert.match(markup, new RegExp(`<\\w+[^>]*\\bid="${id}"`), `${id} field must exist`);
  }
  assert.doesNotMatch(markup, /\bname="age"/);
});

test('club category controls expose group name and selected state', () => {
  assert.match(markup, /id="categoryChips"[^>]*role="group"[^>]*aria-label="Filter clubs by category"/);
  assert.match(clubFilters, /const active = category === value;/);
  assert.match(clubFilters, /className=\{'category-chip'[^>]*aria-pressed=\{active\}/s);
});

test('interactive controls receive a visible keyboard focus ring in both themes', () => {
  assert.match(foundationCss, /:focus-visible\s*\{[^}]*outline:\s*3px solid var\(--border-focus\)/s);
  assert.match(foundationCss, /:root\[data-theme="dark"\]\s+:focus-visible\s*\{[^}]*outline-color:\s*#fbbf24/s);
});

test('unauthenticated content studios keep their hidden management forms hidden', () => {
  assert.match(contentFormCss, /\.content-layout\[hidden\]\s*\{\s*display:\s*none\s*!important\s*;/);
  // The studio pages are React (client/components/content/content-studio.jsx); tests/react/content-studio.test.jsx
  // checks a signed-out visitor gets the hidden layout.
  const studio = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '../client/components/content/content-studio.jsx'),
    'utf8'
  );
  assert.match(
    studio,
    /id="contentLayout" hidden=\{!session\.ready\}/,
    'the studio must hide content until a valid club session is confirmed'
  );
});
