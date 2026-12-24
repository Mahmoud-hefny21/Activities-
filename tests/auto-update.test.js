// The original database follows the branch: only something new is applied, and a failure is tried again.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { update } = require('../changed database script/auto-update.cjs');

test('a push reaches the database once, and a failed update is tried again', t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'miu-update-')), theirs = path.join(home, 'github'), copy = path.join(home, 'copy');
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@x.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=', ...args], { cwd, encoding: 'utf8', stdio: 'pipe' });
  const push = text => { fs.writeFileSync(path.join(theirs, 'file'), text); git(theirs, 'add', '.'); git(theirs, 'commit', '-qm', text); };
  fs.mkdirSync(theirs); git(theirs, 'init', '-q', '-b', 'work'); push('one');
  git(home, 'clone', '-q', theirs, copy);
  const seen = []; let works = true;
  const look = () => update(copy, { log() {}, packages: () => seen.push('packages'), database: () => { seen.push(fs.readFileSync(path.join(copy, 'file'), 'utf8')); return works; } });
  assert.deepEqual([look(), look(), seen.splice(0)], ['updated', 'current', ['packages', 'one']], 'the first look updates, the second finds nothing');
  push('two'); works = false;
  assert.throws(look, /not updated/);
  works = true;
  assert.deepEqual([look(), look(), seen.splice(0)], ['updated', 'current', ['packages', 'two', 'packages', 'two']]);
  push('three'); fs.writeFileSync(path.join(copy, 'file'), 'edited here');
  assert.throws(look);
  assert.deepEqual([seen, fs.readFileSync(path.join(copy, 'file'), 'utf8')], [[], 'edited here'], 'an edited copy is left alone');
});
