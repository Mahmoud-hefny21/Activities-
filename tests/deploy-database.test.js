const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { deploy } = require('../changed database script/deploy-database.cjs');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8').replace(/\r/g, '');

// A database that remembers the version it was updated to, like the real one does.
function database({ fails = '', owner = true } = {}) {
  const steps = []; let hash = null;
  const run = text => {
    const step = text.includes('BACKUP DATABASE') ? 'backup' : text.includes('sp_addextendedproperty') ? 'remember' : text.includes("AS [syncResult]") ? 'update' : '';
    if (step) steps.push(step);
    if (step && step === fails) throw new Error(step + ' failed');
    return step;
  };
  const pool = { request() {
    const values = {};
    return { input(name, value) { values[name] = value; return this; },
      async query(text) { if (run(text) === 'remember') hash = values.hash; return { recordset: text.includes('AS alterTables') ? [{ alterTables: owner ? 1 : 0 }] : text.includes('AS hash') && hash ? [{ hash }] : [{}] }; },
      async batch(text) { run(text); return { recordsets: [[{ databaseName: 'miu', syncResult: 'OK' }]] }; } };
  } };
  return { steps, connect: async () => pool, disconnect: async () => { steps.push('closed'); } };
}
const start = (db, fixed = true, more = {}) => deploy({ ...db, ...more, database: 'miu', log() {}, fix: () => { db.steps.push('fix'); return fixed; } });

test('a deployment backs up, updates the tables, then fixes the data; the next one only checks the data', async () => {
  const db = database();
  assert.equal(await start(db), 'updated');
  assert.deepEqual(db.steps, ['backup', 'update', 'remember', 'closed', 'fix']);
  db.steps.length = 0;
  assert.equal(await start(db), 'current');
  assert.deepEqual(db.steps, ['closed', 'fix']);
  assert.equal(await start(db, false), 'current'); // one club that cannot be fixed does not stop the deployment
});

test('without a backup nothing changes, and a failed update stops the deployment', async () => {
  const noBackup = database({ fails: 'backup' });
  await assert.rejects(start(noBackup), /backup failed/);
  assert.deepEqual(noBackup.steps, ['backup', 'closed']);
  const noUpdate = database({ fails: 'update' });
  await assert.rejects(start(noUpdate), /update failed/);
  assert.deepEqual(noUpdate.steps, ['backup', 'update', 'closed']);
});

test('a login that may not change tables goes on only when nothing is missing', async () => {
  const db = database({ owner: false });
  await assert.rejects(start(db, true, { missing: async () => ['AttendanceRecord: 2 columns missing'] }), /may not change tables.*AttendanceRecord: 2 columns/);
  assert.deepEqual(db.steps, ['closed']);
  assert.equal(await start(db, true, { missing: async () => ['scheduled publishing is not allowed yet'] }), 'pending');
  assert.deepEqual(db.steps, ['closed', 'closed', 'fix']);
});

test('a container updates an older database before it opens, and a restart does nothing', async () => {
  const db = database();
  assert.equal(await start(db, true, { starting: true }), 'updated');
  db.steps.length = 0;
  assert.equal(await start(db, true, { starting: true }), 'current');
  assert.deepEqual(db.steps, ['closed']);
  assert.match(read('Dockerfile'), /deploy-database\.cjs' --start; exec node server\.js/);
});

test('the pipeline updates the database before the new version starts, and the site never gets that login', () => {
  const pipeline = read('azure-pipelines.yml');
  const update = pipeline.indexOf('deploy-database.cjs'), apply = pipeline.indexOf("displayName: 'Apply settings and app'");
  assert.ok(update > 0 && update < apply);
  const site = pipeline.slice(pipeline.indexOf('$required = @('), pipeline.indexOf("displayName: 'Write app settings'"));
  assert.doesNotMatch(site, /OPERATIONS/);
  // The image must hold everything the step needs.
  const ignored = read('.dockerignore').split('\n');
  for (const folder of ['changed database script/', 'services/', 'database/', 'public/', 'models.js']) assert.ok(!ignored.includes(folder), folder);
  assert.doesNotMatch(read('changed database script/fix-club-data.cjs') + read('changed database script/deploy-database.cjs'), /require\('\.\.\/scripts\//);
});
