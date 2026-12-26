-- Chat lists: each side deletes a conversation from its own list, and the administrator marks the clubs' conversations as
-- read without touching the ticks of the office (services/platform/chats.js).
-- Idempotent and additive: four empty columns, no row changes.
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
BEGIN TRANSACTION;
IF COL_LENGTH(N'dbo.ChatMessage', N'personDeletedAt') IS NULL ALTER TABLE [dbo].[ChatMessage] ADD [personDeletedAt] DATETIME2(3) NULL;
IF COL_LENGTH(N'dbo.ChatMessage', N'officeDeletedAt') IS NULL ALTER TABLE [dbo].[ChatMessage] ADD [officeDeletedAt] DATETIME2(3) NULL;
IF COL_LENGTH(N'dbo.ChatMessage', N'adminDeletedAt') IS NULL ALTER TABLE [dbo].[ChatMessage] ADD [adminDeletedAt] DATETIME2(3) NULL;
IF COL_LENGTH(N'dbo.ChatMessage', N'adminReadAt') IS NULL ALTER TABLE [dbo].[ChatMessage] ADD [adminReadAt] DATETIME2(3) NULL;
COMMIT TRANSACTION;
