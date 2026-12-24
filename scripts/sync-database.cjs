// Runs before `npm start` and `npm run dev`, after sync-packages.cjs. The first start after taking a branch with new
// data scripts updates the database in .env and fixes its data ("changed database script/fix-club-data.cjs"), so
// nobody has to run anything by hand. It deletes nothing but what the owner named: test events and leftovers, and the notifications from before 2026-12-21. The next starts only compare a hash.
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const FOLDER = 'changed database script', FILES = ['fix-club-data.cjs', 'database-structure.cjs', 'sync-original-database.sql'];

function syncDatabase(root, target, fix = () => spawnSync(process.execPath, [path.join(root, FOLDER, FILES[0]), '--auto'], { cwd: root, stdio: 'inherit' }).status === 0) {
  const stamp = path.join(root, 'node_modules', '.miu-database-hash'), hash = createHash('sha256').update(target);
  // Without \r: the same file has other line endings on Windows and Linux.
  for (const file of FILES) hash.update(fs.readFileSync(path.join(root, FOLDER, file), 'utf8').replace(/\r/g, ''));
  const now = hash.digest('hex');
  if (fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8') === now) return false;
  if (!fix()) return false; // not remembered, so the next start tries again
  fs.writeFileSync(stamp, now);
  return true;
}

if (require.main === module) {
  // The site starts in any case, and says itself when the database cannot be reached.
  try {
    const { loadEnvironment, sqlConfig } = require('../database/config');
    loadEnvironment();
    const { server, port, database } = sqlConfig();
    syncDatabase(path.join(__dirname, '..'), `${server}|${port || ''}|${database}`);
  } catch (error) { console.error(`The database was not updated: ${error.message}`); }
}
module.exports = { syncDatabase };
