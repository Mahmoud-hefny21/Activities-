const test = require('node:test');
const { serverSource, serverPart } = require('./helpers/server-source');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path').posix;
const source = serverSource();
const fragment = serverPart(
  'const dataDirectory =',
  'const clubsFile =',
  'const homepageFile =',
  'const adminCredentialsFile =',
  'const clubAccountsFile =',
  'const picsDirectory =',
  'fs.mkdirSync(dataDirectory, { recursive: true });'
);
function initialize(env) {
  const created = [];
  vm.runInNewContext(fragment, {
    process: { env },
    path,
    root: '/var/task',
    require: name => {
      assert.equal(name, 'node:os');
      return { tmpdir: () => '/tmp' };
    },
    fs: {
      mkdirSync(directory) {
        if (env.VERCEL && !directory.startsWith('/tmp/')) throw new Error('Read-only deployment filesystem');
        created.push(directory);
      }
    }
  });
  return created;
}
test('Vercel initializes local caches only in writable temporary storage and never creates public asset directories', () => {
  assert.deepEqual(initialize({ VERCEL: '1' }), ['/tmp/miu-clubs-data']);
});
test('local development keeps its data directory (images live on Cloudinary) and supports an explicit cache path', () => {
  assert.deepEqual(initialize({}), ['/var/task/data']);
  assert.equal(initialize({ LOCAL_DATA_DIRECTORY: '/tmp/custom-cache' })[0], '/tmp/custom-cache');
});
