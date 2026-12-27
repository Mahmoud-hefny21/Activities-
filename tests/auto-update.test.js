// Taking the branch updates the database: git runs the update after a pull, a merge with conflicts and a rebase.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { install, uninstall, HOOKS } = require('../changed database script/auto-update.cjs');

test('git runs the update after every way of taking the branch, and it can be turned off', t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'miu-update-')),
    theirs = path.join(home, 'github'),
    copy = path.join(home, 'copy');
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const env = {
    ...process.env,
    GIT_CONFIG_GLOBAL: path.join(home, 'none'),
    GIT_CONFIG_SYSTEM: path.join(home, 'none'),
    GIT_EDITOR: 'true'
  };
  const git = (cwd, ...args) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@x.test', ...args], { cwd, env, encoding: 'utf8', stdio: 'pipe' });
  const commit = (cwd, file, text) => {
    fs.writeFileSync(path.join(cwd, file), text);
    git(cwd, 'add', '.');
    git(cwd, 'commit', '-qm', text);
  };
  const log = path.join(home, 'log'),
    runs = () => {
      const lines = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').length : 0;
      fs.rmSync(log, { force: true });
      return lines;
    };
  fs.mkdirSync(path.join(theirs, 'changed database script'), { recursive: true });
  git(theirs, 'init', '-q', '-b', 'work');
  // Stands in for the real update, which needs a database; it fails, and that must not stop git.
  fs.writeFileSync(
    path.join(theirs, 'changed database script', 'auto-update.cjs'),
    `require('fs').appendFileSync(${JSON.stringify(log)}, 'x'); process.exit(1);`
  );
  commit(theirs, 'file', 'one');
  git(home, 'clone', '-q', theirs, copy);
  install(copy);
  install(copy);
  commit(theirs, 'file', 'two');
  git(copy, 'pull', '-q', '--ff-only');
  assert.equal(runs(), 1, 'pull');
  commit(copy, 'file', 'mine');
  runs();
  commit(theirs, 'file', 'three');
  assert.throws(() => git(copy, 'pull', '-q', '--no-rebase'));
  assert.equal(runs(), 0, 'not in the middle of a conflict');
  commit(copy, 'file', 'both');
  assert.ok(runs(), 'the end of a merge with conflicts');
  commit(copy, 'other', 'mine');
  runs();
  commit(theirs, 'third', 'four');
  git(copy, 'pull', '-q', '--no-rebase', '--no-edit');
  assert.ok(runs(), 'merge into their own version');
  git(copy, 'reset', '-q', '--hard', 'origin/work');
  commit(copy, 'other', 'mine');
  runs();
  commit(theirs, 'fourth', 'five');
  git(copy, 'pull', '-q', '--rebase');
  assert.ok(runs(), 'rebase');
  uninstall(copy);
  commit(theirs, 'file', 'six');
  git(copy, 'pull', '-q', '--no-rebase', '--no-edit');
  assert.equal(runs(), 0, 'off');
  const hook = path.join(copy, '.git', 'hooks', HOOKS[0]);
  fs.writeFileSync(hook, '#!/bin/sh\n');
  assert.throws(() => install(copy), /left alone/);
  assert.equal(fs.readFileSync(hook, 'utf8'), '#!/bin/sh\n');
});
