// Keeps the ORIGINAL database up to date with sync-original-database.sql after every "git pull".
// Run from the project folder on the original PC:
//   node "changed database script/auto-sync-original-database.cjs" --install --database <name>   (once: turns it on for this PC)
//   node "changed database script/auto-sync-original-database.cjs"                               (status only, changes nothing)
//   node "changed database script/auto-sync-original-database.cjs" --apply                       (sync now)
//   node "changed database script/auto-sync-original-database.cjs" --uninstall                   (turns it off)
// It only writes to the local SQL Server database named at install, and never to Azure.
// Every update is preceded by a checked backup. Nothing runs when the script has not changed.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const sqlFile = path.join(__dirname, 'sync-original-database.sql');
const SETTING = 'miu.syncdatabase';
const PROPERTY = 'miu-original-sync';
const MARKER = '# miu-original-database-sync';
const HOOK = `#!/bin/sh
${MARKER}
cd "$(git rev-parse --show-toplevel)" || exit 0
node "changed database script/auto-sync-original-database.cjs" --apply || echo "DATABASE NOT UPDATED. Read the message above, fix it, then run the same command with --apply."
exit 0
`;

const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
// Git may check the file out with CRLF, which must not look like a change.
const readScript = () => fs.readFileSync(sqlFile, 'utf8').replace(/\r\n/g, '\n');
const hashOf = text => crypto.createHash('sha256').update(text).digest('hex');

function installHook(hooksDirectory) {
  const file = path.join(hooksDirectory, 'post-merge');
  if (fs.existsSync(file) && !fs.readFileSync(file, 'utf8').includes(MARKER)) {
    throw new Error(`Another post-merge hook already exists and was left alone: ${file}`);
  }
  fs.mkdirSync(hooksDirectory, { recursive: true });
  fs.writeFileSync(file, HOOK, { mode: 0o755 });
  return file;
}

function removeHook(hooksDirectory) {
  const file = path.join(hooksDirectory, 'post-merge');
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8').includes(MARKER)) fs.unlinkSync(file);
}

async function appliedHash(pool) {
  const { recordset } = await pool
    .request()
    .input('name', PROPERTY)
    .query('SELECT CONVERT(NVARCHAR(64), value) AS hash FROM sys.extended_properties WHERE class = 0 AND name = @name;');
  return recordset[0]?.hash || null;
}

async function sync(pool, { database, script, apply, now = new Date(), log = console.log }) {
  const hash = hashOf(script);
  if ((await appliedHash(pool)) === hash) {
    log(`${database}: already up to date.`);
    return 'current';
  }
  if (!apply) {
    log(`${database}: an update is waiting. Run again with --apply.`);
    return 'pending';
  }

  // A bare file name goes to SQL Server's own backup folder, which its service can always write to.
  const file = `${database}_before_sync_${now.toISOString().replace(/[:.]/g, '-')}.bak`;
  await pool
    .request()
    .input('database', database)
    .input('file', file)
    .query('BACKUP DATABASE @database TO DISK = @file WITH COPY_ONLY, CHECKSUM;');
  // Reading a backup back needs a server permission that an ordinary database owner does not have.
  const {
    recordset: [permission]
  } = await pool.request().query("SELECT HAS_PERMS_BY_NAME(NULL, NULL, 'CREATE ANY DATABASE') AS canVerify;");
  if (permission?.canVerify === 1) await pool.request().input('file', file).query('RESTORE VERIFYONLY FROM DISK = @file WITH CHECKSUM;');
  log(
    `${database}: backup ${file} saved in SQL Server's backup folder (${permission?.canVerify === 1 ? 'verified' : 'checksums checked while writing; this login cannot read it back to verify'}).`
  );

  // The script is one transaction: on any error the database stays as it was.
  const { recordsets } = await pool.request().batch(script);
  const result = recordsets.at(-1)?.[0];
  if (result?.syncResult !== 'OK' || result.databaseName !== database) throw new Error('The sync script did not report OK.');
  await pool.request().input('name', PROPERTY).input('hash', hash).query(`
    IF EXISTS (SELECT 1 FROM sys.extended_properties WHERE class = 0 AND name = @name)
      EXEC sys.sp_updateextendedproperty @name = @name, @value = @hash;
    ELSE EXEC sys.sp_addextendedproperty @name = @name, @value = @hash;`);
  log(`${database}: updated. syncResult = OK`);
  return 'updated';
}

function setting() {
  try {
    return git('config', '--local', '--get', SETTING);
  } catch {
    return '';
  }
}

async function main(args = process.argv.slice(2)) {
  const hooks = () => path.resolve(root, git('rev-parse', '--git-path', 'hooks'));
  if (args.includes('--uninstall')) {
    removeHook(hooks());
    if (setting()) git('config', '--local', '--unset', SETTING);
    console.log('Automatic database sync is off on this PC.');
    return;
  }
  // Loaded here so that --uninstall works even without node_modules or .env.
  const { localProfile } = require('../scripts/sqlserver-operations.cjs');
  const install = args.includes('--install');
  const database = install ? args[args.indexOf('--database') + 1] : setting();
  if (install && (!args.includes('--database') || !database)) throw new Error('With --install, give --database <name>.');
  if (!database) throw new Error('Not turned on for this PC. Run once with --install --database <name>.');
  // Refuses Azure, a remote server, or a name different from the one in .env.
  const config = localProfile(database);
  const pool = await new (require('mssql').ConnectionPool)(config).connect();
  try {
    if (install) {
      const file = installHook(hooks());
      git('config', '--local', SETTING, database);
      console.log(`Automatic database sync is on for ${database} (${file}).`);
    }
    await sync(pool, { database, script: readScript(), apply: args.includes('--apply') });
  } finally {
    await pool.close();
  }
}

module.exports = { installHook, removeHook, sync, hashOf, HOOK };
if (require.main === module)
  main().catch(error => {
    // SQL Server reports the real cause first and a generic "terminating abnormally" last.
    console.error('Database sync stopped:', [...(error.precedingErrors || []), error].map(item => item.message).join(' '));
    process.exitCode = 1;
  });
