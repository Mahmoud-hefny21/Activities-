-- Everyone signs in with Google and only the administrator in .env has a password, so the site has no password reset any more.
-- The table held only links that expired after 20 minutes. Safe to run twice. Changes no other table.
SET XACT_ABORT ON;
BEGIN TRANSACTION;
DROP TABLE IF EXISTS [dbo].[PasswordResetToken];
COMMIT TRANSACTION;
