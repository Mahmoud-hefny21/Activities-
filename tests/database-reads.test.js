const test = require('node:test');
const assert = require('node:assert/strict');
const { ask, oneRequest, Session } = require('../database/runtime');

test('the same question is asked once while its answer is on the way, and once in a GET request; a save makes it old', async () => {
  let asked = 0,
    release;
  const slow = () => {
      asked++;
      return new Promise(resolve => {
        release = resolve;
      });
    },
    quick = async () => ++asked;
  const both = [ask('who', slow), ask('who', slow)];
  assert.equal(asked, 1);
  release('Mona');
  assert.deepEqual(await Promise.all(both), ['Mona', 'Mona']);
  assert.equal(await ask('who', quick), 2, 'another request asks again: nothing is kept');
  await oneRequest(async () => {
    assert.equal(await ask('who', quick), 3);
    assert.equal(await ask('who', quick), 3);
    assert.equal(await ask('other', quick), 4);
    const session = new Session();
    session.transaction = { commit: async () => {} };
    await session.commitTransaction();
    assert.equal(await ask('who', quick), 5, 'after a save the answer is read again');
    const failing = async () => {
      throw new Error('down');
    };
    await assert.rejects(ask('fails', failing));
    assert.equal(await ask('fails', quick), 6, 'an error is never kept');
  });
});
