-- A staff role added in Admin gets its own chats, like the other offices (services/platform/chats.js): ChatMessage.office
-- accepts its key, which is longer. Widens one column and replaces its rule. No records are changed. Safe to run twice.
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
BEGIN TRANSACTION;
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_ChatMessage_Office' AND parent_object_id = OBJECT_ID(N'dbo.ChatMessage'))
BEGIN
  DECLARE @officeChecks NVARCHAR(MAX) = N'';
  SELECT @officeChecks = @officeChecks + N'ALTER TABLE [dbo].[ChatMessage] DROP CONSTRAINT ' + QUOTENAME([name]) + N';'
  FROM sys.check_constraints WHERE parent_object_id = OBJECT_ID(N'dbo.ChatMessage') AND CHARINDEX(N'[office]', [definition]) > 0;
  IF LEN(@officeChecks) > 0 EXEC sys.sp_executesql @officeChecks;
  DROP INDEX IF EXISTS [IX_ChatMessage_1_28dec9] ON [dbo].[ChatMessage];
  ALTER TABLE [dbo].[ChatMessage] ALTER COLUMN [office] NVARCHAR(40) COLLATE Latin1_General_100_BIN2 NOT NULL;
  CREATE NONCLUSTERED INDEX [IX_ChatMessage_1_28dec9] ON [dbo].[ChatMessage] ([office] ASC, [clubId] ASC, [email] ASC, [createdAt] ASC);
  ALTER TABLE [dbo].[ChatMessage] WITH CHECK ADD CONSTRAINT [CK_ChatMessage_Office]
    CHECK ([office] IN (N'admin', N'supervisor', N'pr', N'english', N'dean', N'sso', N'security', N'miu_events') OR ([office] LIKE N'custom[_]%' AND LEN([office]) BETWEEN 8 AND 37 AND [office] NOT LIKE N'%[^a-z_]%' COLLATE Latin1_General_100_BIN2));
END;
COMMIT TRANSACTION;
