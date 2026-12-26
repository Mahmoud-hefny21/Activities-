const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { generate, output, copies } = require('../scripts/build-original-sync.cjs');

test('standalone upgrade matches the migration sources and preserves legacy ages', () => {
  const sql = fs.readFileSync(output, 'utf8').replace(/\r\n/g, '\n');
  assert.equal(sql, generate());
  for (const copy of copies()) assert.equal(fs.readFileSync(copy.to, 'utf8').replace(/\r\n/g, '\n'), copy.sql, `${copy.file}: run node scripts/build-original-sync.cjs`);
  assert.deepEqual([...sql.matchAll(/PRINT N'(\d+)-/g)].map(m => Number(m[1])),
    [2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29]);
  assert.match(sql, /IF NOT EXISTS \(SELECT 1 FROM \[dbo\]\.\[StudentEmailCode\]\) DROP TABLE \[dbo\]\.\[StudentEmailCode\];/); // only when empty
  assert.doesNotMatch(sql.replace('DROP TABLE IF EXISTS [dbo].[PasswordResetToken];', '').replace('DROP TABLE [dbo].[StudentEmailCode];', ''), /DROP (TABLE|COLUMN)|TRUNCATE TABLE|JSON_MODIFY|DELETE FROM (?!@checks)/i);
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

// 001-platform.sql is the whole structure of an empty database, so it changes with every new table, column or rule.
// An existing database gets the same change only from a numbered migration inside sync-original-database.sql.
test('a change to the database structure comes with the script that updates the original database', () => {
  const platform = fs.readFileSync(path.join(__dirname, '../database/migrations/001-platform.sql'), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(createHash('sha256').update(platform).digest('hex').slice(0, 16), '26f1e297e53b7921',
    'The structure changed. Add the next numbered file in database/migrations, list it in scripts/build-original-sync.cjs, run that script, then update this value.');
});
