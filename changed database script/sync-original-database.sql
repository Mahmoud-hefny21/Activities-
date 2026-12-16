-- Sync your existing (original) MIU Activities database with branch `mahmoud`.
-- Run this one file, once, BEFORE deploying the new code. Safe to run again: a second run changes nothing.
-- It is 018 + 019 + 020 in order. It adds four columns, allows one new status and updates approval statuses; it deletes nothing.
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
GO

-- 018: AttendanceRecord.checkedOutAt (check-out time). Existing check-ins stay NULL (not checked out).
BEGIN TRANSACTION;
IF COL_LENGTH(N'dbo.AttendanceRecord', N'checkedOutAt') IS NULL
  ALTER TABLE dbo.AttendanceRecord ADD [checkedOutAt] DATETIME2(3) NULL;
COMMIT TRANSACTION;
GO

-- 019: attendance approval is PR -> SSO and SSO's approval is final. Lists still waiting for the Dean become approved.
BEGIN TRANSACTION;
UPDATE dbo.AttendanceRecord
SET [approvalStatus] = N'approved', [updatedAt] = SYSUTCDATETIME()
WHERE [approvalStatus] = N'pending_dean';
SELECT @@ROWCOUNT AS [attendanceRecordsApproved];
COMMIT TRANSACTION;
GO

-- 020: scheduled publishing. ContentRequest.publishAt (NULL = publish on approval) and the status 'scheduled';
-- UniversityContent.publishAt / publishedAt (MIU posts scheduled for later).
BEGIN TRANSACTION;
DECLARE @tableId INT = OBJECT_ID(N'dbo.ContentRequest');
IF @tableId IS NULL THROW 51000, 'ContentRequest table is missing.', 1;
IF COL_LENGTH(N'dbo.ContentRequest', N'publishAt') IS NULL
  ALTER TABLE [dbo].[ContentRequest] ADD [publishAt] DATETIME2(3) NULL;
IF COL_LENGTH(N'dbo.UniversityContent', N'publishAt') IS NULL
  ALTER TABLE [dbo].[UniversityContent] ADD [publishAt] DATETIME2(3) NULL;
IF COL_LENGTH(N'dbo.UniversityContent', N'publishedAt') IS NULL
  ALTER TABLE [dbo].[UniversityContent] ADD [publishedAt] DATETIME2(3) NULL;
DECLARE @checks TABLE (name SYSNAME);
INSERT INTO @checks
SELECT name FROM sys.check_constraints
WHERE parent_object_id = @tableId
  AND CHARINDEX(N'[status]', definition) > 0
  AND definition LIKE N'%''pending_english''%'
  AND definition LIKE N'%''published''%';
DECLARE @existing SYSNAME;
WHILE EXISTS (SELECT 1 FROM @checks)
BEGIN
  SELECT TOP (1) @existing = name FROM @checks;
  DECLARE @drop NVARCHAR(MAX) = N'ALTER TABLE [dbo].[ContentRequest] DROP CONSTRAINT ' + QUOTENAME(@existing);
  EXEC sys.sp_executesql @drop;
  DELETE FROM @checks WHERE name = @existing;
END;
ALTER TABLE [dbo].[ContentRequest] WITH CHECK ADD CONSTRAINT [CK_ContentRequest_Status]
  CHECK ([status] IS NULL OR [status] IN (N'draft', N'pending_supervisor', N'pending_pr', N'pending_english', N'pending_security', N'pending_dean', N'changes_requested', N'rejected', N'published', N'approved', N'scheduled', N'deleted'));
COMMIT TRANSACTION;
GO

-- Check: every line must say OK.
SELECT CASE WHEN COL_LENGTH(N'dbo.AttendanceRecord', N'checkedOutAt') IS NOT NULL THEN 'OK' ELSE 'MISSING' END AS [checkedOutAt column],
       CASE WHEN NOT EXISTS (SELECT 1 FROM dbo.AttendanceRecord WHERE [approvalStatus] = N'pending_dean') THEN 'OK' ELSE 'STILL PENDING' END AS [no lists waiting for Dean],
       CASE WHEN COL_LENGTH(N'dbo.ContentRequest', N'publishAt') IS NOT NULL AND COL_LENGTH(N'dbo.UniversityContent', N'publishAt') IS NOT NULL
         AND COL_LENGTH(N'dbo.UniversityContent', N'publishedAt') IS NOT NULL THEN 'OK' ELSE 'MISSING' END AS [publishAt columns],
       CASE WHEN EXISTS (SELECT 1 FROM sys.check_constraints WHERE parent_object_id = OBJECT_ID(N'dbo.ContentRequest') AND definition LIKE N'%''scheduled''%') THEN 'OK' ELSE 'MISSING' END AS [scheduled status];
GO
