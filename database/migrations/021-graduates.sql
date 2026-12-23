-- Graduate students and their certificates.
-- AttendanceRecord.studentAccountId ties every check-in to the student's permanent account, plus four new tables:
-- Graduate, CertificateFile, CertificateTemplate and GraduateCertificate.
-- Apply BEFORE deploying the code that writes them: every attendance insert names the new column.
-- Idempotent and additive: no existing row changes here. The link of earlier check-ins is filled in by
-- "changed database script/fix-club-data.cjs", because the site reads the record itself and not only the column.
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
BEGIN TRANSACTION;
IF COL_LENGTH(N'dbo.AttendanceRecord', N'studentAccountId') IS NULL
BEGIN
  ALTER TABLE [dbo].[AttendanceRecord] ADD [studentAccountId] CHAR(24) COLLATE Latin1_General_100_BIN2 NULL
    CONSTRAINT [CK_AttendanceRecord_StudentAccountId] CHECK ([studentAccountId] IS NULL OR (LEN([studentAccountId]) = 24 AND [studentAccountId] NOT LIKE '%[^0-9a-f]%'));
  EXEC(N'CREATE NONCLUSTERED INDEX [IX_AttendanceRecord_9_6984f0] ON [dbo].[AttendanceRecord] ([studentAccountId] ASC);');
END;
IF OBJECT_ID(N'dbo.Graduate', N'U') IS NULL
BEGIN
  CREATE TABLE [dbo].[Graduate] (
    [email] NVARCHAR(254) COLLATE Latin1_General_100_BIN2 NOT NULL,
    [studentAccountId] CHAR(24) COLLATE Latin1_General_100_BIN2 NULL,
    [name] NVARCHAR(160) COLLATE Latin1_General_100_BIN2 NOT NULL,
    [universityId] NVARCHAR(40) COLLATE Latin1_General_100_BIN2 NULL,
    [major] NVARCHAR(120) COLLATE Latin1_General_100_BIN2 NULL,
    [graduatedAt] DATETIME2(3) NOT NULL,
    [graduatedBy] NVARCHAR(254) COLLATE Latin1_General_100_BIN2 NULL,
    [_id] CHAR(24) COLLATE Latin1_General_100_BIN2 NOT NULL,
    [createdAt] DATETIME2(3) NULL,
    [updatedAt] DATETIME2(3) NULL,
    [__v] FLOAT(53) NULL,
    [_payload] NVARCHAR(MAX) NOT NULL CHECK (ISJSON([_payload]) = 1),
    [_version] BIGINT NOT NULL DEFAULT 0,
    CONSTRAINT [PK_Graduate] PRIMARY KEY ([_id]),
    CHECK ([studentAccountId] IS NULL OR (LEN([studentAccountId]) = 24 AND [studentAccountId] NOT LIKE '%[^0-9a-f]%')),
    CHECK ([_id] IS NULL OR (LEN([_id]) = 24 AND [_id] NOT LIKE '%[^0-9a-f]%'))
  );
  CREATE UNIQUE NONCLUSTERED INDEX [IX_Graduate_0_37e5e5] ON [dbo].[Graduate] ([email] ASC);
  CREATE NONCLUSTERED INDEX [IX_Graduate_1_6984f0] ON [dbo].[Graduate] ([studentAccountId] ASC);
END;
IF OBJECT_ID(N'dbo.CertificateFile', N'U') IS NULL
BEGIN
  CREATE TABLE [dbo].[CertificateFile] (
    [_id] CHAR(24) COLLATE Latin1_General_100_BIN2 NOT NULL,
    [createdAt] DATETIME2(3) NULL,
    [updatedAt] DATETIME2(3) NULL,
    [__v] FLOAT(53) NULL,
    [_payload] NVARCHAR(MAX) NOT NULL CHECK (ISJSON([_payload]) = 1),
    [_version] BIGINT NOT NULL DEFAULT 0,
    CONSTRAINT [PK_CertificateFile] PRIMARY KEY ([_id]),
    CHECK ([_id] IS NULL OR (LEN([_id]) = 24 AND [_id] NOT LIKE '%[^0-9a-f]%'))
  );
END;
IF OBJECT_ID(N'dbo.CertificateTemplate', N'U') IS NULL
BEGIN
  CREATE TABLE [dbo].[CertificateTemplate] (
    [fileName] NVARCHAR(200) COLLATE Latin1_General_100_BIN2 NOT NULL,
    [fileId] CHAR(24) COLLATE Latin1_General_100_BIN2 NOT NULL,
    [active] BIT NULL,
    [uploadedBy] NVARCHAR(254) COLLATE Latin1_General_100_BIN2 NULL,
    [_id] CHAR(24) COLLATE Latin1_General_100_BIN2 NOT NULL,
    [createdAt] DATETIME2(3) NULL,
    [updatedAt] DATETIME2(3) NULL,
    [__v] FLOAT(53) NULL,
    [_payload] NVARCHAR(MAX) NOT NULL CHECK (ISJSON([_payload]) = 1),
    [_version] BIGINT NOT NULL DEFAULT 0,
    CONSTRAINT [PK_CertificateTemplate] PRIMARY KEY ([_id]),
    CHECK ([fileId] IS NULL OR (LEN([fileId]) = 24 AND [fileId] NOT LIKE '%[^0-9a-f]%')),
    CHECK ([_id] IS NULL OR (LEN([_id]) = 24 AND [_id] NOT LIKE '%[^0-9a-f]%'))
  );
END;
IF OBJECT_ID(N'dbo.GraduateCertificate', N'U') IS NULL
BEGIN
  CREATE TABLE [dbo].[GraduateCertificate] (
    [graduateId] CHAR(24) COLLATE Latin1_General_100_BIN2 NOT NULL,
    [fileId] CHAR(24) COLLATE Latin1_General_100_BIN2 NOT NULL,
    [templateName] NVARCHAR(200) COLLATE Latin1_General_100_BIN2 NULL,
    [studentName] NVARCHAR(160) COLLATE Latin1_General_100_BIN2 NOT NULL,
    [activityCount] FLOAT(53) NOT NULL,
    [issuedAt] DATETIME2(3) NOT NULL,
    [issuedBy] NVARCHAR(254) COLLATE Latin1_General_100_BIN2 NULL,
    [_id] CHAR(24) COLLATE Latin1_General_100_BIN2 NOT NULL,
    [createdAt] DATETIME2(3) NULL,
    [updatedAt] DATETIME2(3) NULL,
    [__v] FLOAT(53) NULL,
    [_payload] NVARCHAR(MAX) NOT NULL CHECK (ISJSON([_payload]) = 1),
    [_version] BIGINT NOT NULL DEFAULT 0,
    CONSTRAINT [PK_GraduateCertificate] PRIMARY KEY ([_id]),
    CHECK ([graduateId] IS NULL OR (LEN([graduateId]) = 24 AND [graduateId] NOT LIKE '%[^0-9a-f]%')),
    CHECK ([fileId] IS NULL OR (LEN([fileId]) = 24 AND [fileId] NOT LIKE '%[^0-9a-f]%')),
    CHECK ([_id] IS NULL OR (LEN([_id]) = 24 AND [_id] NOT LIKE '%[^0-9a-f]%'))
  );
  CREATE NONCLUSTERED INDEX [IX_GraduateCertificate_0_33fb77] ON [dbo].[GraduateCertificate] ([graduateId] ASC);
END;
IF DATABASE_PRINCIPAL_ID(N'miu_runtime_v1') IS NOT NULL
BEGIN
  EXEC(N'GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::dbo.Graduate TO [miu_runtime_v1]');
  EXEC(N'GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::dbo.CertificateFile TO [miu_runtime_v1]');
  EXEC(N'GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::dbo.CertificateTemplate TO [miu_runtime_v1]');
  EXEC(N'GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::dbo.GraduateCertificate TO [miu_runtime_v1]');
END;
COMMIT TRANSACTION;
