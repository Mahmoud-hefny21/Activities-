// The university's deployment runs this before it starts the new version (azure-pipelines.yml, "Update the database").
// The site's own login may not change tables, so this step gets the operations login (db_owner) as SQLSERVER_USER/PASSWORD.
// 1. Backup, then sync-original-database.sql in one transaction, only when that file changed since the last time.
//    An error here stops the deployment: the running site and the database stay as they were.
// 2. fix-club-data.cjs. A club that cannot be fixed is printed and does not stop the deployment.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { sync } = require('./auto-sync-original-database.cjs');

async function deploy({ connect, disconnect, database, fix, log = console.log }) {
  const script = fs.readFileSync(path.join(__dirname, 'sync-original-database.sql'), 'utf8').replace(/\r\n/g, '\n');
  const pool = await connect({ readiness: false }); // an older database is not ready for the site yet
  let result;
  try { result = await sync(pool, { database, script, apply: true, log }); } finally { await disconnect(); }
  if (!fix()) log('WARNING: some data could not be fixed. Read the lines above. The next deployment tries again.');
  return result;
}

async function main() {
  process.chdir(path.resolve(__dirname, '..'));
  const { loadEnvironment, provider, sqlConfig } = require('../database/config');
  loadEnvironment();
  if (provider() !== 'sqlserver') throw new Error('Only SQL Server is updated by the deployment. Update an Azure database by hand.');
  process.env.SQLSERVER_REQUEST_TIMEOUT_MS = '120000'; // the backup and the update take longer than a page
  await deploy({ ...require('../database/runtime'), database: sqlConfig().database,
    fix: () => spawnSync(process.execPath, [path.join(__dirname, 'fix-club-data.cjs'), '--auto'], { stdio: 'inherit' }).status === 0 });
}

module.exports = { deploy };
if (require.main === module) main().then(() => process.exit(0), error => {
  console.error('DATABASE NOT UPDATED:', [...(error.precedingErrors || []), error].map(item => item.message).join(' '));
  process.exit(1);
});
