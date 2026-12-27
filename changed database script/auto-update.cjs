// Updates the database in .env by itself at the moment the branch is taken: git runs this after every pull or merge.
//   node "changed database script/auto-update.cjs" --install      once in the folder of the project (or double-click auto-update.cmd)
//   node "changed database script/auto-update.cjs"                what git runs: does nothing when no database script changed
//   node "changed database script/auto-update.cjs" --uninstall    turns it off
// It installs new packages, then deploy-database.cjs does the backup, the tables and the data. `npm start` does not repeat it.
// A failure never stops the merge; the next pull, or the next `npm start`, tries again.
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const MARKER = '# miu-database-update',
  OLD_MARKER = '# miu-original-database-sync'; // auto-sync-original-database.cjs, which did the tables only
// A pull or merge; the commit that ends a merge with conflicts; `git pull --rebase`.
const HOOKS = ['post-merge', 'post-commit', 'post-rewrite'];
const HOOK = `#!/bin/sh
${MARKER}
cd "$(git rev-parse --show-toplevel)" || exit 0
[ -f "changed database script/auto-update.cjs" ] && node "changed database script/auto-update.cjs"
exit 0
`;

const hooksOf = folder =>
  path.resolve(
    folder,
    execFileSync('git', ['rev-parse', '--git-path', 'hooks'], { cwd: folder, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  );
const mine = file => {
  const text = fs.readFileSync(file, 'utf8');
  return text.includes(MARKER) || text.includes(OLD_MARKER);
};

function install(folder) {
  const files = HOOKS.map(name => path.join(hooksOf(folder), name)),
    other = files.find(file => fs.existsSync(file) && !mine(file));
  if (other) throw new Error(`Another git hook already exists and was left alone: ${other}`);
  fs.mkdirSync(path.dirname(files[0]), { recursive: true });
  for (const file of files) fs.writeFileSync(file, HOOK, { mode: 0o755 });
}
function uninstall(folder) {
  for (const name of HOOKS) {
    const file = path.join(hooksOf(folder), name);
    if (fs.existsSync(file) && mine(file)) fs.unlinkSync(file);
  }
}

function update() {
  require('../scripts/sync-packages.cjs').syncPackages(root);
  const { syncDatabase, target } = require('../scripts/sync-database.cjs');
  let failed = false;
  const updated = syncDatabase(
    root,
    target(),
    () =>
      !(failed = spawnSync(process.execPath, [path.join(__dirname, 'deploy-database.cjs')], { cwd: root, stdio: 'inherit' }).status !== 0)
  );
  if (failed) throw new Error('the reason is above');
  return updated;
}

module.exports = { install, uninstall, HOOKS };
if (require.main === module) {
  try {
    if (process.argv.includes('--uninstall')) {
      uninstall(root);
      console.log('The database is no longer updated by itself after a pull.');
    } else {
      const first = process.argv.includes('--install');
      if (first) {
        try {
          install(root);
          console.log('On: every pull or merge in this folder now updates the database in .env.');
        } catch (error) {
          console.error(
            'Not turned on for the next pulls:',
            /git/.test(error.message) && !error.status ? error.message : 'this folder was not taken with git.'
          );
        }
      }
      if (update()) console.log('Database updated. Restart the site.');
      else if (first) console.log('The database is up to date.');
    }
  } catch (error) {
    console.error(`DATABASE NOT UPDATED: ${error.message}. Fix it, then double-click auto-update.cmd or start the site with npm start.`);
    process.exitCode = 1;
  }
}
