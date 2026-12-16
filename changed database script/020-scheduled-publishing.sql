-- Scheduled publishing: a club can choose when approved content goes live.
-- Adds the nullable column ContentRequest.publishAt and the status 'scheduled' (approved, waiting for its time),
-- and UniversityContent.publishAt / publishedAt for MIU Events posts scheduled for later (hidden until then).
-- Apply BEFORE deploying the code that writes them. Additive and idempotent: existing rows keep publishAt = NULL
-- (publish on approval, as before) and no status changes. Safe to run twice.
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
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
