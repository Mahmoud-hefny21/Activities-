const { spawn } = require('child_process');
const net = require('net');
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

function startWatcher() {
  const watcher = spawn(process.execPath, [
    '--watch',
    '--watch-preserve-output',
    'server.js'
  ], {
    cwd: __dirname,
    env: serverEnv,
    windowsHide: true,
    stdio: 'inherit'
  });

  watcher.once('error', (error) => {
    console.error('Could not start development watcher:', error.name);
    process.exit(1);
  });

  watcher.once('exit', (code) => {
    process.exitCode = code ?? 1;
  });
}
