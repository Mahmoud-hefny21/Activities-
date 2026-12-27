// Creates a least-privilege contained database user for the website on Azure SQL.
// Run with the admin login in AZURE_SQL_USER/PASSWORD. On success the admin
// login moves to AZURE_SQL_OPERATIONS_* and the app login becomes AZURE_SQL_USER.
// Never prints passwords.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const dotenv = require('dotenv');
const sql = require('mssql');
const root = path.resolve(__dirname, '..');
dotenv.config({ path: path.join(root, '.env'), quiet: true });
const { sqlConfig } = require('../database/config');
const { identifier } = require('../database/schema');
const { catalog } = require('../database/catalog');
const { privileges } = require('./sqlserver-restrict-runtime.cjs');

async function main() {
  if (!process.argv.includes('--apply')) throw new Error('Use --apply.');
  const env = { ...process.env, DATABASE_PROVIDER: 'azuresql' };
  const config = sqlConfig(env);
  const user = 'miu_app_' + crypto.randomBytes(4).toString('hex');
  const password = 'A1!' + crypto.randomBytes(30).toString('base64url');
  let operator,
    candidate,
    transaction,
    committed = false;
  try {
    operator = await new sql.ConnectionPool(config).connect();
    const before = await privileges(operator);
    if (!before.dbOwner && !before.controlsDatabase) {
      console.log(JSON.stringify({ ok: true, alreadyRestricted: true }));
      return;
    }
    transaction = new sql.Transaction(operator);
    await transaction.begin();
    await new sql.Request(transaction)
      .input('u', sql.NVarChar(128), user)
      .input('p', sql.NVarChar(200), password)
      .query("DECLARE @s NVARCHAR(MAX)=N'CREATE USER '+QUOTENAME(@u)+N' WITH PASSWORD='+QUOTENAME(@p,CHAR(39))+N';'; EXEC(@s);");
    await new sql.Request(transaction)
      .batch(`IF DATABASE_PRINCIPAL_ID(N'miu_runtime_v1') IS NULL CREATE ROLE [miu_runtime_v1] AUTHORIZATION [dbo];
ALTER ROLE [miu_runtime_v1] ADD MEMBER ${identifier(user)};
${catalog()
  .map(
    spec =>
      `GRANT ${spec.name === 'AuditLog' ? 'SELECT, INSERT' : 'SELECT, INSERT, UPDATE, DELETE'} ON OBJECT::${spec.table} TO [miu_runtime_v1];`
  )
  .join('\n')}
GRANT SELECT ON OBJECT::[dbo].[PlatformDatabaseState] TO [miu_runtime_v1];
GRANT SELECT ON OBJECT::[dbo].[PlatformPublicRevision] TO [miu_runtime_v1];
GRANT SELECT ON OBJECT::[dbo].[ClubMember] TO [miu_runtime_v1];`);
    await transaction.commit();
    committed = true;
    candidate = await new sql.ConnectionPool({ ...config, user, password }).connect();
    const after = await privileges(candidate);
    if (after.dbOwner || after.controlsDatabase) throw new Error('App user unexpectedly has administrative permissions.');
    const ready = await candidate.request().query('SELECT [validatedAt] FROM [dbo].[PlatformDatabaseState] WHERE [id]=1;');
    if (!ready.recordset[0]?.validatedAt) throw new Error('Database is not validated yet; run sql:validate first.');
    const audit = (
      await candidate
        .request()
        .query(
          "SELECT HAS_PERMS_BY_NAME('dbo.AuditLog','OBJECT','INSERT') a, HAS_PERMS_BY_NAME('dbo.AuditLog','OBJECT','UPDATE') u, HAS_PERMS_BY_NAME('dbo.AuditLog','OBJECT','DELETE') d, HAS_PERMS_BY_NAME(DB_NAME(),'DATABASE','CREATE TABLE') ddl;"
        )
    ).recordset[0];
    if (audit.a !== 1 || audit.u || audit.d || audit.ddl) throw new Error('Permissions were not restricted correctly.');
    await candidate.request().batch(
      catalog()
        .map(spec => `SELECT TOP (0) [_id] FROM ${spec.table};`)
        .join('\n')
    );
    const envPath = path.join(root, '.env');
    let text = fs.readFileSync(envPath, 'utf8');
    const set = (key, value) => {
      const line = key + '=' + JSON.stringify(value);
      const re = new RegExp('^' + key + '=.*$', 'm');
      text = re.test(text) ? text.replace(re, () => line) : text.trimEnd() + '\n' + line + '\n';
    };
    set('AZURE_SQL_OPERATIONS_USER', config.user);
    set('AZURE_SQL_OPERATIONS_PASSWORD', config.password);
    set('AZURE_SQL_USER', user);
    set('AZURE_SQL_PASSWORD', password);
    const temp = envPath + '.security.tmp';
    fs.writeFileSync(temp, text, { mode: 0o600 });
    fs.renameSync(temp, envPath);
    console.log(JSON.stringify({ ok: true, appUser: user, dbOwner: after.dbOwner, auditAppendOnly: true, noDdl: true }));
  } catch (error) {
    if (!committed && transaction) await transaction.rollback().catch(() => {});
    if (committed && operator) {
      await candidate?.close().catch(() => {});
      candidate = null;
      await operator
        .request()
        .batch(`IF USER_ID(N'${user}') IS NOT NULL DROP USER ${identifier(user)};`)
        .catch(() => {});
    }
    throw error;
  } finally {
    await candidate?.close();
    await operator?.close();
  }
}
main().catch(error => {
  console.error('Azure SQL runtime hardening failed:', error.message);
  process.exitCode = 1;
});
