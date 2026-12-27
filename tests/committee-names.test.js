const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeCommittees, committeeKey } = require('../services/clubs/committee-names');
const { findClub, isSummaryRow } = require('../public/assets/js/club-names');

const run = rows => {
  const copy = rows.map((row, index) => ({ rowNumber: index + 2, clubName: 'Club A', ...row }));
  normalizeCommittees(copy);
  return copy;
};

test('spellings of one committee become one name in the club', () => {
  const rows = run([
    { committee: 'Pr' },
    { committee: 'PR member' },
    { committee: 'Member of PR Committee' },
    { committee: 'Public Relations' },
    { committee: 'pr' }
  ]);
  assert.deepEqual([...new Set(rows.map(row => row.committee))], ['PR']);
  assert.equal(committeeKey('C and D'), committeeKey('CnD'));
  assert.equal(committeeKey('Coordination and Decoration'), 'c&d');
  assert.equal(committeeKey('Research and development'), 'r&d');
  assert.equal(committeeKey('Marketing & Media'), committeeKey('Media and Marketing'));
});

test('board members: officers on the Board, heads in the committee their position names', () => {
  const rows = run([
    { committee: 'Vocalist', boardPosition: 'President' },
    { committee: '', boardPosition: 'Head of PR' },
    { committee: 'Board', boardPosition: 'Head of Operations' },
    { committee: 'Operations' },
    { committee: 'PR' }
  ]);
  assert.deepEqual(
    rows.map(row => row.committee),
    ['Board', 'PR', 'Operations', 'Operations', 'PR']
  );
});

test('positions get one Co-Head spelling and capital committee short names', () => {
  const rows = run([
    { committee: 'HR', boardPosition: 'hr co head' },
    { committee: 'PR', boardPosition: 'Pr head' }
  ]);
  assert.deepEqual(
    rows.map(row => row.boardPosition),
    ['HR Co-Head', 'PR head']
  );
});

test('cells that name no committee become General; real names are kept', () => {
  const rows = run([{ committee: 'Committee' }, { committee: 'Undeclared, attending as guest' }, { committee: 'Technical Coaches' }]);
  assert.deepEqual(
    rows.map(row => row.committee),
    ['General', 'General', 'Technical Coaches']
  );
});

test('club spelling variants match the existing club; unrelated or short names do not', () => {
  const clubs = ['Elwarshä', 'The Jewellery makers', 'Rawi', 'ASCC', 'MSP'].map(name => ({ name }));
  assert.equal(findClub(clubs, 'El Warsha')?.name, 'Elwarshä');
  assert.equal(findClub(clubs, 'The Jewelry maker')?.name, 'The Jewellery makers');
  assert.equal(findClub(clubs, 'RAWI_راوي')?.name, 'Rawi');
  assert.equal(findClub(clubs, 'Ask for help ( ASCC)')?.name, 'ASCC');
  assert.equal(findClub(clubs, 'MSA'), null);
  assert.equal(findClub(clubs, 'Kinetic Ground'), null);
  assert.ok(isSummaryRow('TOTAL'));
});
