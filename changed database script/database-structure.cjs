// The database side of fix-club-data.cjs: the missing tables and columns.
// The SQL itself is sync-original-database.sql in this folder (one transaction: all of it or nothing).
const fs = require('node:fs');
const path = require('node:path');
const { request } = require('../database/runtime');

const upgrade = () => fs.readFileSync(path.join(__dirname, 'sync-original-database.sql'), 'utf8').replace(/\r\n/g, '\n');

// Reads only. What an older database still needs, with the same column list the upgrade checks at its end.
async function missingStructure() {
  const sql = upgrade(),
    list = sql.slice(sql.indexOf('  DECLARE @missing TABLE'), sql.indexOf('  IF EXISTS (SELECT 1 FROM @missing)'));
  const columns = (
    await request().batch(
      `SET NOCOUNT ON;\n${list}\nSELECT tableName, COUNT(*) AS total FROM @missing GROUP BY tableName ORDER BY tableName;`
    )
  ).recordset;
  const missing = columns.map(row => `${row.tableName}: ${row.total} columns missing`);
  const one = async query => (await request().query(query)).recordset[0].total;
  if (
    !(await one(
      "SELECT COUNT(*) AS total FROM sys.check_constraints WHERE parent_object_id = OBJECT_ID(N'dbo.ContentRequest') AND is_disabled = 0 AND definition LIKE N'%''scheduled''%'"
    ))
  )
    missing.push('scheduled publishing is not allowed yet');
  if (
    (await one(
      "SELECT COUNT(*) AS total FROM sys.triggers WHERE name IN (N'TR_Club_PublicRevision', N'TR_Application_PublicRevision', N'TR_UniversityContent_PublicRevision', N'TR_StudentFeedback_PublicRevision') AND is_disabled = 0"
    )) < 4
  )
    missing.push('the live update triggers are not complete');
  if (
    !(await one(
      "SELECT COUNT(*) AS total FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.AttendanceAssignment') AND name = N'IX_AttendanceAssignment_3_3fd03c'"
    ))
  )
    missing.push('only one member can be assigned to take attendance at an event');
  if (
    (await one(
      "SELECT COUNT(*) AS total FROM sys.triggers WHERE name IN (N'TR_Club_Members', N'TR_Application_Members', N'TR_StudentAccount_Members') AND is_disabled = 0"
    )) < 3
  )
    missing.push('the club members table does not follow the member lists');
  if (await one("SELECT COUNT(*) AS total FROM sys.tables WHERE object_id = OBJECT_ID(N'dbo.PasswordResetToken')"))
    missing.push('the table of the removed password reset is still there');
  if (
    (await one(
      "SELECT COUNT(*) AS total FROM sys.views WHERE schema_id = SCHEMA_ID(N'dbo') AND name IN (N'EventList', N'EventRequest', N'FeedRequest', N'SponsorRequest', N'BoothRequest', N'EntryPermitRequest', N'YearPlanRequest')"
    )) < 7
  )
    missing.push('the views that make events and requests easy to read');
  // Only an empty one is removed (028), so one with rows is not missing work.
  if (
    await one(
      "SELECT COUNT(*) AS total FROM sys.partitions WHERE object_id = OBJECT_ID(N'dbo.StudentEmailCode') AND index_id < 2 AND rows = 0"
    )
  )
    missing.push('the empty table of the old email codes is still there');
  if (
    !(await one(
      "SELECT COUNT(*) AS total FROM sys.check_constraints WHERE parent_object_id = OBJECT_ID(N'dbo.ChatMessage') AND name = N'CK_ChatMessage_Office'"
    ))
  )
    missing.push('a role added in Admin cannot have chats yet');
  return missing;
}

async function updateStructure() {
  const { recordsets } = await request().batch(upgrade());
  if (recordsets.at(-1)?.[0]?.syncResult !== 'OK') throw new Error('The database structure was not updated.');
}

module.exports = { missingStructure, updateStructure };
