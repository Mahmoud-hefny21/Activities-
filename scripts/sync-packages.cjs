// Runs before `npm start` and `npm run dev`. After a `git pull` that changed package-lock.json it installs the
// packages, so another computer never runs new code on old packages. When nothing changed it only compares a hash.
const { createHash } = require('node:crypto');
const { execSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

function syncPackages(root, install = () => execSync('npm install --no-save --no-audit --no-fund', { cwd: root, stdio: 'inherit' })) {
  const stamp = path.join(root, 'node_modules', '.miu-lock-hash');
  // Without \r: the same file has other line endings on Windows and Linux.
  const hash = createHash('sha256')
    .update(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8').replace(/\r/g, ''))
    .digest('hex');
  if (fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8') === hash) return false;
  // --no-save keeps package-lock.json untouched, so the next `git pull` is not blocked by a local change.
  install();
  fs.writeFileSync(stamp, hash);
  return true;
}

if (require.main === module) {
  try {
    syncPackages(path.join(__dirname, '..'));
  } catch {
    // Offline, for example: the site can still start on the packages it has. The next start tries again.
    console.error('Packages could not be updated. Check the internet connection, then run: npm install');
  }
}
module.exports = { syncPackages };
