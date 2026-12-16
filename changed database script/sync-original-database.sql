-- Sync your existing (original) MIU Activities database with branch `mahmoud`.
-- Run this one file, once, BEFORE deploying the new code. Safe to run again: a second run changes nothing.
-- It is 018 + 019 in order. It adds one column and updates approval statuses; it deletes nothing.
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

-- Check: both lines must say OK.
SELECT CASE WHEN COL_LENGTH(N'dbo.AttendanceRecord', N'checkedOutAt') IS NOT NULL THEN 'OK' ELSE 'MISSING' END AS [checkedOutAt column],
       CASE WHEN NOT EXISTS (SELECT 1 FROM dbo.AttendanceRecord WHERE [approvalStatus] = N'pending_dean') THEN 'OK' ELSE 'STILL PENDING' END AS [no lists waiting for Dean];
GO
