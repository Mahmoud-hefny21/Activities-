const test = require('node:test');
const assert = require('node:assert/strict');
const { isItCommittee, sameCommittee } = require('../services/clubs/committee-match');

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

test('every club names its IT committee differently; teaching and other committees are not it', () => {
  for (const name of [
    'IT',
    'it committee',
    'Innovation & Technology',
    'Information Technology',
    'Technical',
    'Technical Committee',
    'Tech',
    'Software Development',
    'Head of IT'
  ])
    assert.equal(isItCommittee(name), true, name);
  for (const name of [
    '',
    undefined,
    'Technical Training',
    'Technical Coaches',
    'Business development',
    'Media',
    'R&D',
    'Recruitment',
    'Organizer & Ushering',
    'Cyber Security'
  ])
    assert.equal(isItCommittee(name), false, String(name));
});
