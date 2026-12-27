const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const { syncPackages } = require('../scripts/sync-packages.cjs');

test('packages are installed only when package-lock.json changed, and a failed install is tried again', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'miu-packages-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'node_modules'));
  const lock = text => fs.writeFileSync(path.join(root, 'package-lock.json'), text);
  let installs = 0;
  const run = () =>
    syncPackages(root, () => {
      installs++;
    });
  lock('{\n"a":1\n}');
  run();
  run();
  assert.equal(installs, 1);
  lock('{\r\n"a":1\r\n}');
  run();
  assert.equal(installs, 1, 'other line endings are not a change');
  lock('{\n"a":2\n}');
  assert.throws(
    () =>
      syncPackages(root, () => {
        throw new Error('offline');
      }),
    /offline/
  );
  run();
  assert.equal(installs, 2);
});

test('npm start and npm run dev both check the packages first', () => {
  const { scripts } = require('../package.json');
  assert.match(scripts.prestart, /^node scripts\/sync-packages\.cjs/);
  assert.equal(scripts.predev, scripts.prestart);
});
