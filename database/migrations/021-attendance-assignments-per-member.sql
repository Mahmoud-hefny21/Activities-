-- Several members can take attendance at the same event: each collaborating club assigns its own people.
-- The old unique index allowed one assigned member per event. The new one allows each member once per event.
-- Idempotent. Only the index changes: no row is edited or deleted.
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
BEGIN TRANSACTION;
IF EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.AttendanceAssignment') AND name = N'IX_AttendanceAssignment_3_91565c')
  DROP INDEX [IX_AttendanceAssignment_3_91565c] ON [dbo].[AttendanceAssignment];
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.AttendanceAssignment') AND name = N'IX_AttendanceAssignment_3_3fd03c')
  CREATE UNIQUE NONCLUSTERED INDEX [IX_AttendanceAssignment_3_3fd03c] ON [dbo].[AttendanceAssignment] ([clubId] ASC, [itemType] ASC, [eventRequestId] ASC, [memberEmail] ASC);
COMMIT TRANSACTION;
