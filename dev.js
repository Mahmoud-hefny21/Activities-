const { spawn } = require('child_process');
const fs = require('fs');
const net = require('net');
const path = require('path');
// Read the launcher's port without copying database settings into its process
// environment. Each server restart must load the latest .env itself.
const localEnv = {};
require('dotenv').config({ processEnv: localEnv });

const port = Number(process.env.PORT || localEnv.PORT || 1111);
const portProbe = net.createConnection({ port, host: 'localhost', autoSelectFamily: true });

portProbe.once('connect', () => {
  portProbe.destroy();
  console.log(`Site is already running at http://localhost:${port}/.`);
});

portProbe.once('error', (error) => {
  if (error.code === 'ECONNREFUSED') {
    startWatcher();
    return;
  }
  console.error(`Could not check port ${port}:`, error.code || error.name);
  process.exitCode = 1;
});

// Database settings the .env file defines are not passed down: a terminal opened earlier can still hold
// old values (editors copy .env into new terminals), and inherited values win over the file, so a
// changed database in .env was ignored. The server reads them from .env on every restart instead.
const serverEnv = { ...process.env };
for (const key of Object.keys(localEnv)) {
  if (/^(DATABASE_PROVIDER$|SQLSERVER_|AZURE_SQL_)/.test(key)) delete serverEnv[key];
}

// Folders with code the server loads. node --watch is not used: on Windows it also restarts the server when a
// loaded file is only read (the "last accessed" time changes), which happened on almost every action in the site.
const WATCHED = ['services', 'database', 'circle-code', 'build', 'client/lib', 'public/assets/js'];

function startWatcher() {
  let server;
  let startedAt;
  let timer;

  function startServer() {
    startedAt = Date.now();
    server = spawn(process.execPath, ['server.js'], {
      cwd: __dirname,
      env: serverEnv,
      windowsHide: true,
      stdio: 'inherit'
    });
    server.once('error', (error) => {
      console.error('Could not start the server:', error.name);
      process.exit(1);
    });
    server.once('exit', (code) => {
      if (code) console.error('The server stopped. It starts again when you save a file.');
    });
  }

  function restart(file) {
    if (server.killed && server.exitCode === null && server.signalCode === null) return; // already restarting
    console.log(`${file} was edited. Restarting the server.`);
    if (server.exitCode !== null || server.signalCode !== null) return startServer();
    server.once('exit', startServer);
    server.kill();
  }

  function watch(folder, recursive) {
    fs.watch(path.join(__dirname, folder), { recursive }, (event, name) => {
      if (!/\.(js|cjs|mjs|json)$/.test(name || '')) return;
      const file = path.join(folder, name);
      fs.stat(path.join(__dirname, file), (error, stats) => {
        if (error || stats.mtimeMs <= startedAt) return;
        // One save or build can write several times: restart once, after the last write.
        clearTimeout(timer);
        timer = setTimeout(restart, 200, file);
      });
    }).on('error', (error) => console.error(`Stopped watching ${folder || 'the project folder'}:`, error.code));
  }

  startServer();
  watch('', false);
  for (const folder of WATCHED) watch(folder, true);
}
