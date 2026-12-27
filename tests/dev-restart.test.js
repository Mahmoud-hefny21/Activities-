const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

test('npm run dev restarts the server when a file is edited, not when it is only read', async t => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'miu-dev-'));
  for (const folder of ['services', 'database', 'circle-code', 'build', 'client/lib', 'public/assets/js']) {
    fs.mkdirSync(path.join(project, folder), { recursive: true });
  }
  fs.copyFileSync(path.join(root, 'dev.js'), path.join(project, 'dev.js'));
  const loaded = path.join(project, 'services', 'loaded.js');
  fs.writeFileSync(loaded, 'module.exports = 1;');
  // The stand-in server leaves by itself, so a failed test leaves nothing running.
  fs.writeFileSync(
    path.join(project, 'server.js'),
    "console.log('START', require('./services/loaded.js'), process.pid); setTimeout(() => {}, 20000);"
  );

  const probe = net.createServer().listen(0);
  await new Promise(resolve => probe.once('listening', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));

  let output = '';
  const dev = spawn(process.execPath, ['dev.js'], {
    cwd: project,
    env: { ...process.env, PORT: String(port), NODE_PATH: path.join(root, 'node_modules') }
  });
  dev.stdout.on('data', data => {
    output += data;
  });
  dev.stderr.on('data', data => {
    output += data;
  });
  const starts = () => [...output.matchAll(/START (\d+) (\d+)/g)];
  const started = async count => {
    for (let i = 0; i < 100 && starts().length < count; i += 1) await wait(100);
    assert.equal(starts().length, count, output);
  };
  t.after(async () => {
    dev.kill();
    try {
      process.kill(Number(starts().at(-1)?.[2]));
    } catch {
      /* already stopped */
    }
    await wait(300);
    fs.rmSync(project, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  await started(1);
  await wait(500);
  // What reading a file does on Windows: a new access time, the same modified time.
  fs.utimesSync(loaded, new Date(), fs.statSync(loaded).mtime);
  await wait(1000);
  await started(1);

  fs.writeFileSync(loaded, 'module.exports = 2;');
  await started(2);
  assert.equal(starts()[1][1], '2');
});
