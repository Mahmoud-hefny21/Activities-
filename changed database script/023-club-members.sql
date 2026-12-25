-- One table that ties every club member to their student account, club, committee and position, and application.
-- The database keeps it right by itself: whatever writes a club's member list or accepts an application (the site, an
-- import, a script, an older version of the site during a deployment), the triggers below update ClubMember in the same
-- transaction. The member list inside Club stays as it is, so going back to the older version loses nothing.
-- The view ClubMemberSource also shows, live, a name, ID, major or phone the club wrote differently from the student account.
-- It also adds the missing foreign keys of the graduates and of attendance. One that existing rows break is printed and skipped.
-- Idempotent and additive. Apply BEFORE or AFTER deploying the code: the site uses the table once it is there.
-- How to undo it: "changed database script/README.md".
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
BEGIN TRANSACTION;
IF OBJECT_ID(N'dbo.ClubMember', N'U') IS NULL
BEGIN
  CREATE TABLE [dbo].[ClubMember] (
    [clubId] BIGINT NOT NULL,
    [email] NVARCHAR(254) COLLATE Latin1_General_100_BIN2 NOT NULL,
    [studentAccountId] CHAR(24) COLLATE Latin1_General_100_BIN2 NULL,
    [applicationId] CHAR(24) COLLATE Latin1_General_100_BIN2 NULL,
    [memberId] NVARCHAR(100) COLLATE Latin1_General_100_BIN2 NULL,
    [committee] NVARCHAR(100) COLLATE Latin1_General_100_BIN2 NULL,
    [position] NVARCHAR(100) COLLATE Latin1_General_100_BIN2 NULL,
    [memberType] NVARCHAR(20) COLLATE Latin1_General_100_BIN2 NULL,
    [addedAt] DATETIME2(3) NULL,
    CONSTRAINT [PK_ClubMember] PRIMARY KEY ([clubId], [email]),
    CONSTRAINT [FK_ClubMember_Club] FOREIGN KEY ([clubId]) REFERENCES [dbo].[Club] ([id]) ON DELETE CASCADE,
    CONSTRAINT [FK_ClubMember_StudentAccount] FOREIGN KEY ([studentAccountId]) REFERENCES [dbo].[StudentAccount] ([_id]) ON DELETE SET NULL,
    CONSTRAINT [FK_ClubMember_Application] FOREIGN KEY ([applicationId]) REFERENCES [dbo].[Application] ([_id]) ON DELETE SET NULL
  );
  CREATE NONCLUSTERED INDEX [IX_ClubMember_email] ON [dbo].[ClubMember] ([email]) INCLUDE ([memberId]);
  CREATE NONCLUSTERED INDEX [IX_ClubMember_studentAccountId] ON [dbo].[ClubMember] ([studentAccountId]);
  CREATE NONCLUSTERED INDEX [IX_ClubMember_applicationId] ON [dbo].[ClubMember] ([applicationId]);
END;

-- Who should be in the table: the club's member list ([memberId] is set) and accepted applications, one row per person and club.
IF OBJECT_ID(N'dbo.ClubMemberSource', N'V') IS NULL
  EXEC(N'CREATE VIEW [dbo].[ClubMemberSource] AS
WITH roster AS (
  SELECT c.[id] AS clubId, e.email, LEFT(JSON_VALUE(j.[value], ''$.id'') COLLATE Latin1_General_100_BIN2, 100) AS memberId,
    NULLIF(LEFT(JSON_VALUE(j.[value], ''$.committee'') COLLATE Latin1_General_100_BIN2, 100), N'''') AS committee, NULLIF(LEFT(JSON_VALUE(j.[value], ''$.position'') COLLATE Latin1_General_100_BIN2, 100), N'''') AS position,
    NULLIF(LEFT(JSON_VALUE(j.[value], ''$.memberType'') COLLATE Latin1_General_100_BIN2, 20), N'''') AS memberType,
    TRY_CONVERT(DATETIME2(3), COALESCE(JSON_VALUE(j.[value], ''$.createdAt."$date"''), JSON_VALUE(j.[value], ''$.createdAt'')), 127) AS addedAt,
    NULLIF(JSON_VALUE(j.[value], ''$.name'') COLLATE Latin1_General_100_BIN2, N'''') AS name, NULLIF(JSON_VALUE(j.[value], ''$.universityId'') COLLATE Latin1_General_100_BIN2, N'''') AS universityId,
    NULLIF(JSON_VALUE(j.[value], ''$.major'') COLLATE Latin1_General_100_BIN2, N'''') AS major, NULLIF(JSON_VALUE(j.[value], ''$.phone'') COLLATE Latin1_General_100_BIN2, N'''') AS phone,
    ROW_NUMBER() OVER (PARTITION BY c.[id], e.email ORDER BY CONVERT(INT, j.[key])) AS n
  FROM [dbo].[Club] c CROSS APPLY OPENJSON(c.[_payload], ''$.memberRoster'') j
  CROSS APPLY (SELECT LEFT(LOWER(LTRIM(RTRIM(JSON_VALUE(j.[value], ''$.email'')))), 254) COLLATE Latin1_General_100_BIN2 AS email) e
  WHERE e.email <> N''''
), accepted AS (
  SELECT a.[clubId], LOWER(a.[email]) COLLATE Latin1_General_100_BIN2 AS email, a.[_id], LEFT(a.[committee], 100) AS committee, LEFT(a.[memberPosition], 100) AS position,
    LEFT(a.[memberType], 20) AS memberType, a.[createdAt], ROW_NUMBER() OVER (PARTITION BY a.[clubId], LOWER(a.[email]) COLLATE Latin1_General_100_BIN2 ORDER BY a.[id] DESC) AS n
  FROM [dbo].[Application] a JOIN [dbo].[Club] c ON c.[id] = a.[clubId]
  WHERE a.[status] = N''accepted'' AND a.[email] <> N''''
), person AS (
  SELECT COALESCE(r.clubId, a.clubId) AS clubId, COALESCE(r.email, a.email) AS email, a.[_id] AS applicationId, COALESCE(r.memberId, CASE WHEN r.email IS NOT NULL THEN r.email END) AS memberId,
    COALESCE(r.committee, a.committee) AS committee, COALESCE(r.position, a.position) AS position, COALESCE(r.memberType, a.memberType) AS memberType,
    COALESCE(r.addedAt, a.createdAt) AS addedAt, r.name, r.universityId, r.major, r.phone
  FROM (SELECT * FROM roster WHERE n = 1) r FULL JOIN (SELECT * FROM accepted WHERE n = 1) a ON a.clubId = r.clubId AND a.email = r.email
)
SELECT p.clubId, p.email, s.[_id] AS studentAccountId, p.applicationId, p.memberId, p.committee, p.position, p.memberType, p.addedAt, NULLIF((
    SELECT CASE WHEN s.[name] <> p.name THEN p.name END AS name, CASE WHEN s.[universityId] <> p.universityId AND s.[universityId] <> N'''' THEN p.universityId END AS universityId,
      CASE WHEN s.[major] <> p.major AND s.[major] <> N'''' THEN p.major END AS major, CASE WHEN s.[phone] <> p.phone AND s.[phone] <> N'''' THEN p.phone END AS phone
    FOR JSON PATH, WITHOUT_ARRAY_WRAPPER), N''{}'') AS differs
FROM person p LEFT JOIN [dbo].[StudentAccount] s ON s.[email] = p.email;');

-- Makes the table equal to the view for the named clubs ([{"id":1}]), or for all.
IF OBJECT_ID(N'dbo.SyncClubMembers', N'P') IS NULL
  EXEC(N'CREATE PROCEDURE [dbo].[SyncClubMembers] @clubs NVARCHAR(MAX) = NULL AS
BEGIN
  SET NOCOUNT ON;
  DECLARE @ids TABLE ([id] BIGINT NOT NULL PRIMARY KEY);
  IF @clubs IS NULL INSERT INTO @ids SELECT [id] FROM [dbo].[Club];
  ELSE INSERT INTO @ids SELECT DISTINCT [id] FROM OPENJSON(@clubs) WITH ([id] BIGINT ''$.id'') WHERE [id] IS NOT NULL;
  SELECT w.clubId, w.email, w.studentAccountId, w.applicationId, w.memberId, w.committee, w.position, w.memberType, w.addedAt INTO #want FROM [dbo].[ClubMemberSource] w WHERE w.clubId IN (SELECT [id] FROM @ids) OPTION (RECOMPILE);
  DELETE m FROM [dbo].[ClubMember] m JOIN @ids i ON i.[id] = m.[clubId]
    WHERE NOT EXISTS (SELECT 1 FROM #want w WHERE w.clubId = m.[clubId] AND w.email = m.[email]);
  UPDATE m SET [studentAccountId] = w.studentAccountId, [applicationId] = w.applicationId, [memberId] = w.memberId, [committee] = w.committee,
      [position] = w.position, [memberType] = w.memberType, [addedAt] = w.addedAt
    FROM [dbo].[ClubMember] m JOIN #want w ON w.clubId = m.[clubId] AND w.email = m.[email]
    WHERE EXISTS (SELECT m.[studentAccountId], m.[applicationId], m.[memberId], m.[committee], m.[position], m.[memberType], m.[addedAt]
      EXCEPT SELECT w.studentAccountId, w.applicationId, w.memberId, w.committee, w.position, w.memberType, w.addedAt);
  INSERT INTO [dbo].[ClubMember] ([clubId], [email], [studentAccountId], [applicationId], [memberId], [committee], [position], [memberType], [addedAt])
    SELECT w.clubId, w.email, w.studentAccountId, w.applicationId, w.memberId, w.committee, w.position, w.memberType, w.addedAt
    FROM #want w WHERE NOT EXISTS (SELECT 1 FROM [dbo].[ClubMember] m WHERE m.[clubId] = w.clubId AND m.[email] = w.email);
END;');

IF OBJECT_ID(N'dbo.TR_Club_Members', N'TR') IS NULL
  EXEC(N'CREATE TRIGGER [dbo].[TR_Club_Members] ON [dbo].[Club] AFTER INSERT, UPDATE AS
BEGIN
  SET NOCOUNT ON;
  DECLARE @clubs NVARCHAR(MAX) = (SELECT i.[id] FROM inserted i LEFT JOIN deleted d ON d.[_id] = i.[_id]
    WHERE ISNULL(JSON_QUERY(i.[_payload], ''$.memberRoster''), N''[]'') COLLATE Latin1_General_100_BIN2 <> ISNULL(JSON_QUERY(d.[_payload], ''$.memberRoster''), N''[]'') COLLATE Latin1_General_100_BIN2 FOR JSON PATH);
  IF @clubs IS NOT NULL EXEC [dbo].[SyncClubMembers] @clubs;
END;');

IF OBJECT_ID(N'dbo.TR_Application_Members', N'TR') IS NULL
  EXEC(N'CREATE TRIGGER [dbo].[TR_Application_Members] ON [dbo].[Application] AFTER INSERT, UPDATE, DELETE AS
BEGIN
  SET NOCOUNT ON;
  DECLARE @clubs NVARCHAR(MAX) = (SELECT DISTINCT x.[clubId] AS [id] FROM (SELECT [clubId], [status] FROM inserted UNION ALL SELECT [clubId], [status] FROM deleted) x
    WHERE x.[status] = N''accepted'' FOR JSON PATH);
  IF @clubs IS NOT NULL EXEC [dbo].[SyncClubMembers] @clubs;
END;');

-- A member who gets an account later, or whose account changes its email.
IF OBJECT_ID(N'dbo.TR_StudentAccount_Members', N'TR') IS NULL
  EXEC(N'CREATE TRIGGER [dbo].[TR_StudentAccount_Members] ON [dbo].[StudentAccount] AFTER INSERT, UPDATE AS
BEGIN
  SET NOCOUNT ON;
  IF NOT UPDATE([email]) RETURN;
  UPDATE m SET [studentAccountId] = NULL FROM [dbo].[ClubMember] m JOIN inserted i ON i.[_id] = m.[studentAccountId] WHERE m.[email] <> i.[email];
  UPDATE m SET [studentAccountId] = i.[_id] FROM [dbo].[ClubMember] m JOIN inserted i ON i.[email] = m.[email] WHERE m.[studentAccountId] IS NULL;
END;');

EXEC [dbo].[SyncClubMembers];
IF DATABASE_PRINCIPAL_ID(N'miu_runtime_v1') IS NOT NULL GRANT SELECT ON OBJECT::[dbo].[ClubMember] TO [miu_runtime_v1];

DECLARE @links TABLE ([name] SYSNAME, [child] SYSNAME, [col] SYSNAME, [parent] SYSNAME);
INSERT INTO @links VALUES (N'FK_AttendanceRecord_studentAccountId', N'AttendanceRecord', N'studentAccountId', N'StudentAccount'),
  (N'FK_Graduate_studentAccountId', N'Graduate', N'studentAccountId', N'StudentAccount'),
  (N'FK_GraduateCertificate_graduateId', N'GraduateCertificate', N'graduateId', N'Graduate'),
  (N'FK_GraduateCertificate_fileId', N'GraduateCertificate', N'fileId', N'CertificateFile'),
  (N'FK_CertificateTemplate_fileId', N'CertificateTemplate', N'fileId', N'CertificateFile');
DECLARE @link SYSNAME, @child SYSNAME, @col SYSNAME, @parent SYSNAME, @statement NVARCHAR(MAX);
WHILE EXISTS (SELECT 1 FROM @links)
BEGIN
  SELECT TOP (1) @link = [name], @child = [child], @col = [col], @parent = [parent] FROM @links ORDER BY [name];
  DELETE @links WHERE [name] = @link;
  IF OBJECT_ID(N'dbo.' + @link, N'F') IS NULL
  BEGIN
    SET @statement = N'IF EXISTS (SELECT 1 FROM dbo.' + QUOTENAME(@child) + N' c WHERE c.' + QUOTENAME(@col) + N' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.'
      + QUOTENAME(@parent) + N' p WHERE p.[_id] = c.' + QUOTENAME(@col) + N')) PRINT N''NOT LINKED, some rows name a record that is gone: ' + @link + N''';
ELSE ALTER TABLE dbo.' + QUOTENAME(@child) + N' ADD CONSTRAINT ' + QUOTENAME(@link) + N' FOREIGN KEY (' + QUOTENAME(@col) + N') REFERENCES dbo.' + QUOTENAME(@parent) + N' ([_id]);';
    EXEC sys.sp_executesql @statement;
  END;
END;
COMMIT TRANSACTION;
