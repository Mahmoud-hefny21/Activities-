const test = require('node:test');
const assert = require('node:assert/strict');
const { sameCommittee } = require('../services/clubs/committee-match');

test('a committee head sees members whose committee is written another way', () => {
  assert.equal(sameCommittee('Innovation & Technology', 'IT'), true);
  assert.equal(sameCommittee('IT', 'Information Technology'), true);
  assert.equal(sameCommittee('IT Committee', 'it'), true);
  assert.equal(sameCommittee('Human Resources', 'HR'), true);
  assert.equal(sameCommittee('Media & Press', 'media & press'), true);
});

test('different committees stay apart', () => {
  assert.equal(sameCommittee('PR', 'HR'), false);
  assert.equal(sameCommittee('Media', 'Media & Press'), false);
  assert.equal(sameCommittee('Innovation & Technology', 'Operations'), false);
  assert.equal(sameCommittee('', 'IT'), false);
  assert.equal(sameCommittee('IT', ''), false);
});
