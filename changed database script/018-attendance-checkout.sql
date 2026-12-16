-- Attendance check-out: when each person left an event or booth, to know how long they stayed.
-- Apply BEFORE deploying the code that writes checkedOutAt: every attendance insert names this column.
-- Idempotent and additive: existing check-ins keep checkedOutAt = NULL (not checked out).
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
BEGIN TRANSACTION;
IF COL_LENGTH(N'dbo.AttendanceRecord', N'checkedOutAt') IS NULL
  ALTER TABLE dbo.AttendanceRecord ADD [checkedOutAt] DATETIME2(3) NULL;
COMMIT TRANSACTION;
