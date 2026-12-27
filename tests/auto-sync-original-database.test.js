const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { installHook, removeHook, sync, hashOf, HOOK } = require('../changed database script/auto-sync-original-database.cjs');

function fakePool({
  stored = null,
  failBackup = false,
  failVerify = false,
  canVerify = 1,
  result = { databaseName: 'original', syncResult: 'OK' }
} = {}) {
  const calls = [];
  const pool = {
    calls,
    stored,
    request() {
      const inputs = {};
      return {
        input(name, value) {
          inputs[name] = value;
          return this;
        },
        async query(text) {
          if (text.includes('SELECT CONVERT')) return { recordset: pool.stored ? [{ hash: pool.stored }] : [] };
          if (text.includes('HAS_PERMS_BY_NAME')) return { recordset: [{ canVerify }] };
          if (text.startsWith('BACKUP')) {
            calls.push('backup');
            if (failBackup) throw new Error('disk full');
          } else if (text.startsWith('RESTORE VERIFYONLY')) {
            calls.push('verify');
            if (failVerify) throw new Error('damaged backup');
          } else {
            calls.push('record');
            pool.stored = inputs.hash;
          }
          return { recordset: [] };
        },
        async batch() {
          calls.push('script');
          return { recordsets: [[{ approved: 0 }], [result]] };
        }
      };
    }
  };
  return pool;
}
const options = { database: 'original', script: 'SELECT 1', apply: true, log() {} };

test('backs up, updates and records the version, then does nothing until the script changes', async () => {
  const pool = fakePool();
  assert.equal(await sync(pool, options), 'updated');
  assert.deepEqual(pool.calls, ['backup', 'verify', 'script', 'record']);
  assert.equal(pool.stored, hashOf('SELECT 1'));
  assert.equal(await sync(pool, options), 'current');
  assert.equal(pool.calls.length, 4);
  assert.equal(await sync(pool, { ...options, script: 'SELECT 2' }), 'updated');
});

test('a login that may not verify backups still updates, and says so', async () => {
  const pool = fakePool({ canVerify: 0 }),
    messages = [];
  assert.equal(await sync(pool, { ...options, log: message => messages.push(message) }), 'updated');
  assert.deepEqual(pool.calls, ['backup', 'script', 'record']);
  assert.match(messages[0], /cannot read it back/);
});

test('without --apply nothing is written', async () => {
  const pool = fakePool();
  assert.equal(await sync(pool, { ...options, apply: false }), 'pending');
  assert.deepEqual(pool.calls, []);
});

test('a failed or damaged backup stops the update before the script runs', async () => {
  for (const failure of [{ failBackup: true }, { failVerify: true }]) {
    const pool = fakePool(failure);
    await assert.rejects(sync(pool, options));
    assert.ok(!pool.calls.includes('script'));
    assert.equal(pool.stored, null);
  }
});

test('an update that does not report OK for this database is not recorded as applied', async () => {
  for (const result of [undefined, { databaseName: 'other', syncResult: 'OK' }]) {
    const pool = fakePool({ result: result || {} });
    await assert.rejects(sync(pool, options), /did not report OK/);
    assert.equal(pool.stored, null);
  }
});

test('the hook is installed once, never replaces another hook, and can be removed', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'miu-hook-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = installHook(dir);
  installHook(dir);
  assert.equal(fs.readFileSync(file, 'utf8'), HOOK);
  removeHook(dir);
  assert.ok(!fs.existsSync(file));
  fs.writeFileSync(file, '#!/bin/sh\necho mine\n');
  assert.throws(() => installHook(dir), /left alone/);
  removeHook(dir);
  assert.ok(fs.existsSync(file));
});

test('a real git pull runs the hook, from a folder with spaces', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'miu pull '));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const env = {
    ...process.env,
    GIT_AUTHOR_NAME: 't',
    GIT_AUTHOR_EMAIL: 't@example.com',
    GIT_COMMITTER_NAME: 't',
    GIT_COMMITTER_EMAIL: 't@example.com'
  };
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: 'pipe' });
  const source = path.join(dir, 'source'),
    original = path.join(dir, 'last version of app');
  fs.mkdirSync(path.join(source, 'changed database script'), { recursive: true });
  // Stands in for the runner: proves which command the hook starts, without a database.
  fs.writeFileSync(
    path.join(source, 'changed database script/auto-sync-original-database.cjs'),
    "require('fs').writeFileSync('ran.txt', process.argv.slice(2).join(' '))"
  );
  git(source, 'init', '-q');
  git(source, 'add', '.');
  git(source, 'commit', '-qm', 'one');
  git(dir, 'clone', '-q', source, original);
  installHook(path.join(original, '.git/hooks'));
  fs.writeFileSync(path.join(source, 'new.txt'), 'x');
  git(source, 'add', '.');
  git(source, 'commit', '-qm', 'two');
  git(original, 'pull', '-q');
  assert.equal(fs.readFileSync(path.join(original, 'ran.txt'), 'utf8'), '--apply');
});
