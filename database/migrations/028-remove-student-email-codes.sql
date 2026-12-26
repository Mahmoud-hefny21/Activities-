-- Students sign in with Google only, so the site sends no email codes any more and nothing reads or writes this table.
-- It is removed only when it is empty: a table that still holds rows stays. Safe to run twice. Changes no other table.
SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF OBJECT_ID(N'dbo.StudentEmailCode', N'U') IS NOT NULL
  EXEC(N'IF NOT EXISTS (SELECT 1 FROM [dbo].[StudentEmailCode]) DROP TABLE [dbo].[StudentEmailCode]; ELSE PRINT N''StudentEmailCode still holds rows, so it was kept.'';');
COMMIT TRANSACTION;
