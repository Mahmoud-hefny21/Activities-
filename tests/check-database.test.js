const test = require('node:test');
const assert = require('node:assert/strict');
const { check, CHECKS } = require('../changed database script/check-database.cjs');

const run = async answer => {
  const lines = [];
  return {
    problems: await check(
      async sql => ({ recordset: [{ n: answer(sql) }] }),
      line => lines.push(line)
    ),
    lines
  };
};

test('the database check only reads', () => {
  for (const [name, sql] of CHECKS) {
    assert.match(sql, /^SELECT /, name);
    assert.doesNotMatch(sql, /\b(INSERT|UPDATE|DELETE|DROP|ALTER|EXEC|MERGE|INTO)\b/i, name);
  }
});

test('a broken link is a problem, a difference is only shown, and a check that cannot run is never called right', async () => {
  assert.equal((await run(() => 0)).problems, 0);
  const wrong = await run(sql => (/AttendanceRecord/.test(sql) ? 2 : 0));
  assert.equal(wrong.problems, 1);
  assert.ok(wrong.lines.some(line => /^WRONG .*Check-ins.*: 2$/.test(line)));
  const look = await run(sql => (/differs IS NOT NULL/.test(sql) ? 5 : 0));
  assert.equal(look.problems, 0);
  assert.ok(look.lines.some(line => /^LOOK .*: 5$/.test(line)));
  const broken = await run(sql => {
    if (/ClubMemberSource EXCEPT/.test(sql)) throw new Error('Invalid object name');
    return 0;
  });
  assert.equal(broken.problems, 1);
  assert.match(broken.lines[0], /^NOT CHECKED/);
});
