const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { syncDatabase } = require('../scripts/sync-database.cjs');

test('the first start after taking the branch fixes the database once, and tries again after a failure', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'miu-sync-')),
    folder = path.join(root, 'changed database script');
  try {
    fs.mkdirSync(folder);
    fs.mkdirSync(path.join(root, 'node_modules'));
    for (const file of ['fix-club-data.cjs', 'database-structure.cjs', 'sync-original-database.sql'])
      fs.writeFileSync(path.join(folder, file), 'one\n');
    let runs = 0;
    const start = (target, works = true) =>
      syncDatabase(root, target, () => {
        runs += 1;
        return works;
      });
    assert.equal(start('a', false), false); // not saved: not remembered
    assert.equal(start('a'), true);
    assert.equal(start('a'), false);
    assert.equal(runs, 2);
    assert.equal(start('b'), true); // another database in .env
    fs.writeFileSync(path.join(folder, 'fix-club-data.cjs'), 'one\r\n');
    assert.equal(start('b'), false); // only the line endings differ
    fs.writeFileSync(path.join(folder, 'fix-club-data.cjs'), 'two\n');
    assert.equal(start('b'), true); // a new version of the script
    assert.equal(runs, 4);
    fs.writeFileSync(path.join(folder, 'add-something.cjs'), 'new\n');
    assert.equal(start('b'), true); // any script in the folder counts
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('npm start and npm run dev update the database before the site opens', () => {
  const { scripts } = require('../package.json');
  for (const name of ['prestart', 'predev']) assert.match(scripts[name], /sync-packages\.cjs && node scripts\/sync-database\.cjs$/);
  assert.doesNotMatch(scripts['vercel-build'], /sync-database/);
});
