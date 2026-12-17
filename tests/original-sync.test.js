const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { generate, output } = require('../scripts/build-original-sync.cjs');

test('standalone upgrade matches the migration sources and preserves legacy ages', () => {
  const sql = fs.readFileSync(output, 'utf8').replace(/\r\n/g, '\n');
  assert.equal(sql, generate());
  assert.deepEqual([...sql.matchAll(/PRINT N'(\d+)-/g)].map(m => Number(m[1])),
    [2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 19, 20]);
  assert.doesNotMatch(sql, /DROP (TABLE|COLUMN)|TRUNCATE TABLE|JSON_MODIFY|DELETE FROM (?!@checks)/i);
  assert.match(sql, /WHERE \[approvalStatus\] = N''pending_dean''/);
  assert.match(sql, /custom\[_\]%/);
});

test('upgrade checks target and required schema inside a single guarded batch', () => {
  const sql = generate();
  assert.equal(sql.match(/BEGIN TRANSACTION;/g).length, 1);
  assert.equal(sql.match(/COMMIT TRANSACTION;/g).length, 1);
  assert.doesNotMatch(sql, /^GO\s*$/mi);
  assert.match(sql, /PlatformDatabaseState[\s\S]+BEGIN TRANSACTION;[\s\S]+@missing[\s\S]+COMMIT TRANSACTION;[\s\S]+ROLLBACK TRANSACTION;/);
  for (const [table, col] of [['Club', 'yearPlanUpdatedAt'], ['EventEvaluation', '_clubReference'],
    ['AttendanceRecord', 'checkedOutAt'], ['UniversityContent', 'publishedAt'], ['ContentRequest', 'publishAt']]) {
    assert.ok(sql.split('\n').some(line => line.includes("    (N'" + table + "', N'") && line.includes(col)), table);
  }
});
