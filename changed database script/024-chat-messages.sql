-- The conversations of the site: a student with the administrator, a club's leaders with their Faculty Advisor
-- or another office of the approval team, and the files sent in them (services/platform/chats.js).
-- Idempotent and additive: two new tables, no existing row changes.
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
BEGIN TRANSACTION;
IF OBJECT_ID(N'dbo.ChatFile', N'U') IS NULL
BEGIN
  CREATE TABLE [dbo].[ChatFile] (
    [data] NVARCHAR(MAX) COLLATE Latin1_General_100_BIN2 NOT NULL,
    [_id] CHAR(24) COLLATE Latin1_General_100_BIN2 NOT NULL,
    [createdAt] DATETIME2(3) NULL,
    [updatedAt] DATETIME2(3) NULL,
    [__v] FLOAT(53) NULL,
    [_payload] NVARCHAR(MAX) NOT NULL CHECK (ISJSON([_payload]) = 1),
    [_version] BIGINT NOT NULL DEFAULT 0,
    CONSTRAINT [PK_ChatFile] PRIMARY KEY ([_id]),
    CHECK ([_id] IS NULL OR (LEN([_id]) = 24 AND [_id] NOT LIKE '%[^0-9a-f]%'))
  );
END;
IF OBJECT_ID(N'dbo.ChatMessage', N'U') IS NULL
BEGIN
  CREATE TABLE [dbo].[ChatMessage] (
    [office] NVARCHAR(20) COLLATE Latin1_General_100_BIN2 NOT NULL,
    [clubId] BIGINT NULL,
    [email] NVARCHAR(254) COLLATE Latin1_General_100_BIN2 NOT NULL,
    [staff] NVARCHAR(254) COLLATE Latin1_General_100_BIN2 NULL,
    [from] NVARCHAR(10) COLLATE Latin1_General_100_BIN2 NOT NULL,
    [author] NVARCHAR(254) COLLATE Latin1_General_100_BIN2 NOT NULL,
    [text] NVARCHAR(1000) COLLATE Latin1_General_100_BIN2 NULL,
    [fileId] CHAR(24) COLLATE Latin1_General_100_BIN2 NULL,
    [fileName] NVARCHAR(160) COLLATE Latin1_General_100_BIN2 NULL,
    [fileType] NVARCHAR(120) COLLATE Latin1_General_100_BIN2 NULL,
    [fileSize] FLOAT(53) NULL,
    [key] NVARCHAR(340) COLLATE Latin1_General_100_BIN2 NOT NULL,
    [readAt] DATETIME2(3) NULL,
    [endedAt] DATETIME2(3) NULL,
    [personReaction] NVARCHAR(8) COLLATE Latin1_General_100_BIN2 NULL,
    [officeReaction] NVARCHAR(8) COLLATE Latin1_General_100_BIN2 NULL,
    [_id] CHAR(24) COLLATE Latin1_General_100_BIN2 NOT NULL,
    [createdAt] DATETIME2(3) NULL,
    [updatedAt] DATETIME2(3) NULL,
    [__v] FLOAT(53) NULL,
    [_payload] NVARCHAR(MAX) NOT NULL CHECK (ISJSON([_payload]) = 1),
    [_version] BIGINT NOT NULL DEFAULT 0,
    CONSTRAINT [PK_ChatMessage] PRIMARY KEY ([_id]),
    CHECK ([office] IS NULL OR [office] IN (N'admin', N'supervisor', N'pr', N'english', N'dean', N'sso', N'security', N'miu_events')),
    CHECK ([from] IS NULL OR [from] IN (N'person', N'office')),
    CHECK ([fileId] IS NULL OR (LEN([fileId]) = 24 AND [fileId] NOT LIKE '%[^0-9a-f]%')),
    CHECK ([_id] IS NULL OR (LEN([_id]) = 24 AND [_id] NOT LIKE '%[^0-9a-f]%'))
  );
  CREATE UNIQUE NONCLUSTERED INDEX [IX_ChatMessage_0_b781d5] ON [dbo].[ChatMessage] ([key] ASC);
  CREATE NONCLUSTERED INDEX [IX_ChatMessage_1_28dec9] ON [dbo].[ChatMessage] ([office] ASC, [clubId] ASC, [email] ASC, [createdAt] ASC);
  EXEC(N'ALTER TABLE [dbo].[ChatMessage] ADD CONSTRAINT [FK_ChatMessage_fileId] FOREIGN KEY ([fileId]) REFERENCES [dbo].[ChatFile] ([_id]);');
  EXEC(N'ALTER TABLE [dbo].[ChatMessage] ADD [_clubReference] BIGINT NULL;');
  EXEC(N'ALTER TABLE [dbo].[ChatMessage] ADD CONSTRAINT [CK_ChatMessage_clubReference] CHECK (([clubId] IS NULL AND [_clubReference] IS NULL) OR ([clubId] = 0 AND [_clubReference] IS NULL) OR ([clubId] <> 0 AND [_clubReference] = [clubId] AND [_clubReference] IS NOT NULL));');
  EXEC(N'ALTER TABLE [dbo].[ChatMessage] ADD CONSTRAINT [FK_ChatMessage_Club] FOREIGN KEY ([_clubReference]) REFERENCES [dbo].[Club] ([id]);');
END;
IF DATABASE_PRINCIPAL_ID(N'miu_runtime_v1') IS NOT NULL GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::[dbo].[ChatFile] TO [miu_runtime_v1];
IF DATABASE_PRINCIPAL_ID(N'miu_runtime_v1') IS NOT NULL GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::[dbo].[ChatMessage] TO [miu_runtime_v1];
COMMIT TRANSACTION;
