// Keeps the original database up to date with the branch, without the pipeline and without anyone running anything.
// It runs on one computer that reaches the database, in its own copy of the project (README.md, "Without the pipeline").
//   node "changed database script/auto-update.cjs"            looks once
//   node "changed database script/auto-update.cjs" --watch    looks every five minutes (auto-update.cmd)
// When the branch has something new: takes it, installs new packages, then deploy-database.cjs of the new version does the
// backup, the tables and the data on the database in .env. A failed update is tried again the next time.
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const MINUTES = 5;

function update(root, { log = console.log, packages = () => require('../scripts/sync-packages.cjs').syncPackages(root),
  database = () => spawnSync(process.execPath, [path.join(root, 'changed database script', 'deploy-database.cjs')], { cwd: root, stdio: 'inherit' }).status === 0 } = {}) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
  if (branch === 'HEAD') throw new Error('this folder is on no branch. Run: git switch <branch>');
  git('fetch', '--quiet', 'origin', branch);
  // Only forward: a folder with its own commits or edits is left alone, with git's reason.
  if (git('rev-parse', 'HEAD') !== git('rev-parse', 'FETCH_HEAD')) git('merge', '--ff-only', '--quiet', 'FETCH_HEAD');
  const now = git('rev-parse', 'HEAD'), stamp = path.resolve(root, git('rev-parse', '--git-path', 'miu-database-commit'));
  if (fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8') === now) return 'current';
  log(`${new Date().toLocaleString('en-GB')}: updating the database to ${now.slice(0, 7)}, ${git('log', '-1', '--format=%s')}`);
  packages();
  if (!database()) throw new Error('the database was not updated. The reason is above');
  fs.writeFileSync(stamp, now);
  return 'updated';
}

module.exports = { update };
if (require.main === module) {
  if (process.argv.includes('--watch')) {
    console.log(`Looking for updates every ${MINUTES} minutes. Keep this window open.`);
    // Each look is a new process, so it always runs the newest version of this file. One ends before the next starts.
    const look = () => { spawnSync(process.execPath, [__filename], { stdio: 'inherit' }); setTimeout(look, MINUTES * 60000); };
    look();
  } else {
    try { update(path.resolve(__dirname, '..')); }
    catch (error) { console.error(`${new Date().toLocaleString('en-GB')}: NOT UPDATED, the next look tries again:`, String(error.stderr || '').trim() || error.message); process.exitCode = 1; }
  }
}
