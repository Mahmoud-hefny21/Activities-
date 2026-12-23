// The database side of fix-club-data.cjs: a full backup, and the missing tables and columns.
// The SQL itself is sync-original-database.sql in this folder (one transaction: all of it or nothing).
const fs = require('node:fs');
const path = require('node:path');
const { request } = require('../database/runtime');

const upgrade = () => fs.readFileSync(path.join(__dirname, 'sync-original-database.sql'), 'utf8').replace(/\r\n/g, '\n');

// Reads only. What an older database still needs, with the same column list the upgrade checks at its end.
async function missingStructure() {
  const sql = upgrade(), list = sql.slice(sql.indexOf('  DECLARE @missing TABLE'), sql.indexOf('  IF EXISTS (SELECT 1 FROM @missing)'));
  const columns = (await request().batch(`SET NOCOUNT ON;\n${list}\nSELECT tableName, COUNT(*) AS total FROM @missing GROUP BY tableName ORDER BY tableName;`)).recordset;
  const missing = columns.map(row => `${row.tableName}: ${row.total} columns missing`);
  const one = async query => (await request().query(query)).recordset[0].total;
  if (!await one("SELECT COUNT(*) AS total FROM sys.check_constraints WHERE parent_object_id = OBJECT_ID(N'dbo.ContentRequest') AND is_disabled = 0 AND definition LIKE N'%''scheduled''%'")) missing.push('scheduled publishing is not allowed yet');
  if (await one("SELECT COUNT(*) AS total FROM sys.triggers WHERE name IN (N'TR_Club_PublicRevision', N'TR_Application_PublicRevision', N'TR_UniversityContent_PublicRevision', N'TR_StudentFeedback_PublicRevision') AND is_disabled = 0") < 4) missing.push('the live update triggers are not complete');
  if (!missing.length) {
    const waiting = await one("SELECT COUNT(*) AS total FROM dbo.AttendanceRecord WHERE approvalStatus = N'pending_dean'");
    if (waiting) missing.push(`${waiting} attendance records still wait for the Dean: they become approved, SSO is the last step now`);
  }
  return missing;
}

async function updateStructure() {
  const { recordsets } = await request().batch(upgrade());
  if (recordsets.at(-1)?.[0]?.syncResult !== 'OK') throw new Error('The database structure was not updated.');
}

// A full copy in SQL Server's own backup folder; CHECKSUM makes it fail on a damaged page. (RESTORE VERIFYONLY needs rights the site's user has not.)
// Azure SQL keeps its own copies and refuses this command.
async function fullBackup(database) {
  const { folder } = (await request().query("SELECT CAST(SERVERPROPERTY('InstanceDefaultBackupPath') AS NVARCHAR(400)) AS folder")).recordset[0];
  if (!folder) throw new Error('this server has no backup folder');
  const file = `${folder.replace(/[\\/]$/, '')}${folder.includes('/') ? '/' : '\\'}${database}-before-update-${new Date().toISOString().replace(/[:.]/g, '-')}.bak`;
  await request().input('database', database).input('file', file).query('BACKUP DATABASE @database TO DISK = @file WITH COPY_ONLY, CHECKSUM;');
  return file;
}

module.exports = { missingStructure, updateStructure, fullBackup };
