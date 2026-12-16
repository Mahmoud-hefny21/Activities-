-- Attendance approval is now PR -> SSO: SSO's approval is final and the Dean no longer approves attendance.
-- Lists that SSO already approved and that are waiting for the Dean become approved.
-- Safe to run twice: the second run finds nothing to change. Changes no other table.
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
BEGIN TRANSACTION;
UPDATE dbo.AttendanceRecord
SET [approvalStatus] = N'approved', [updatedAt] = SYSUTCDATETIME()
WHERE [approvalStatus] = N'pending_dean';
SELECT @@ROWCOUNT AS [attendanceRecordsApproved];
COMMIT TRANSACTION;
