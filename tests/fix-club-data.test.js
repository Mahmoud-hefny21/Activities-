const test = require('node:test');
const assert = require('node:assert/strict');
const { planSpellings } = require('../changed database script/fix-club-data.cjs');

test('the data script joins only two spellings of the same committee name, and asks about the rest', () => {
  const plan = (people, used = []) => { const { rename, ask } = planSpellings(new Map(Object.entries(people)), new Set(used)); return [Object.fromEntries(rename), ask]; };
  assert.deepEqual(plan({ AC: 32, 'A.C': 1, PR: 4, General: 3, general: 1, '': 2 }), [{ 'A.C': 'AC' }, []]);
  assert.deepEqual(plan({ 'H.R': 1, HR: 1 }), [{ 'H.R': 'HR' }, []]);
  // The name a head or the club's settings use wins, however few people have it; two used names are never joined.
  assert.deepEqual(plan({ 'Creative design': 9, 'Creative & Design': 1 }, ['Creative & Design']), [{ 'Creative design': 'Creative & Design' }, []]);
  assert.deepEqual(plan({ AC: 5, 'A.C': 1 }, ['AC', 'A.C'])[0], {});
  // Same initials is not the same name.
  assert.deepEqual(plan({ PR: 1, 'Psychology & Research': 1 }), [{}, [['PR', 'Psychology & Research']]]);
});
