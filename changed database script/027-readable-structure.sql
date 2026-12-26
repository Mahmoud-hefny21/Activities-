-- Makes the database easy to read without moving or changing any data:
-- * EventList: every published event of the clubs and of MIU in one place, with real dates and times.
-- * One view for each kind of request, with only its own columns (ContentRequest keeps all kinds in one table).
-- * What each table is for, as its description (SQL Server Management Studio: Properties, Extended Properties).
-- The site does not use the views. A date nobody can read is NULL there; "AsWritten" keeps the text.
-- Idempotent and additive. To undo it, drop the seven views.
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
BEGIN TRANSACTION;
IF OBJECT_ID(N'dbo.EventList', N'V') IS NULL
  EXEC(N'CREATE VIEW [dbo].[EventList] AS
SELECT N''club'' COLLATE Latin1_General_100_BIN2 AS source, c.[id] AS clubId, CONVERT(NVARCHAR(4000), c.[name]) COLLATE Latin1_General_100_BIN2 AS organizer, e.requestId AS eventId, CONVERT(NVARCHAR(4000), e.title) COLLATE Latin1_General_100_BIN2 AS title,
  TRY_CONVERT(DATE, NULLIF(e.[date], N''''), 23) AS eventDate, TRY_CONVERT(TIME(0), NULLIF(e.[time], N'''')) AS startTime, TRY_CONVERT(TIME(0), NULLIF(e.endTime, N'''')) AS endTime, CONVERT(NVARCHAR(4000), e.location) COLLATE Latin1_General_100_BIN2 AS location,
  CONVERT(NVARCHAR(20), e.audience) COLLATE Latin1_General_100_BIN2 AS audience, ISNULL(e.registrationEnabled, 0) AS registrationEnabled, ISNULL(e.attendanceEnabled, 0) AS attendanceEnabled,
  CONVERT(NVARCHAR(4000), e.[date]) COLLATE Latin1_General_100_BIN2 AS dateAsWritten, CONVERT(NVARCHAR(4000), e.[time]) COLLATE Latin1_General_100_BIN2 AS timeAsWritten
FROM [dbo].[Club] c CROSS APPLY OPENJSON(c.[_payload], ''$.events'') WITH (requestId BIGINT ''$.requestId'', title NVARCHAR(MAX) ''$.title'', [date] NVARCHAR(100) ''$.date'', [time] NVARCHAR(100) ''$.time'',
  endTime NVARCHAR(100) ''$.attendanceSettings.endTime'', location NVARCHAR(MAX) ''$.location'', audience NVARCHAR(100) ''$.attendanceAudience'', registrationEnabled BIT ''$.registrationEnabled'', attendanceEnabled BIT ''$.attendanceEnabled'') e
UNION ALL
SELECT N''miu'' COLLATE Latin1_General_100_BIN2, NULL, N''MIU'' COLLATE Latin1_General_100_BIN2, u.[id], CONVERT(NVARCHAR(4000), u.[title]) COLLATE Latin1_General_100_BIN2,
  TRY_CONVERT(DATE, NULLIF(u.[date], N''''), 23), TRY_CONVERT(TIME(0), NULLIF(u.[time], N'''')), TRY_CONVERT(TIME(0), NULLIF(JSON_VALUE(u.[_payload], ''$.attendanceSettings.endTime''), N'''')), CONVERT(NVARCHAR(4000), u.[location]) COLLATE Latin1_General_100_BIN2,
  CONVERT(NVARCHAR(20), u.[attendanceAudience]) COLLATE Latin1_General_100_BIN2, ISNULL(u.[registrationEnabled], 0), ISNULL(u.[attendanceEnabled], 0),
  CONVERT(NVARCHAR(4000), u.[date]) COLLATE Latin1_General_100_BIN2, CONVERT(NVARCHAR(4000), u.[time]) COLLATE Latin1_General_100_BIN2
FROM [dbo].[UniversityContent] u WHERE u.[type] = N''event'' AND u.[publishAt] IS NULL;');

IF OBJECT_ID(N'dbo.EventRequest', N'V') IS NULL
  EXEC(N'CREATE VIEW [dbo].[EventRequest] AS
SELECT r.[id], r.[clubId], r.[clubName], r.[title], r.[status], r.[description], TRY_CONVERT(DATE, NULLIF(r.[date], N''''), 23) AS eventDate, TRY_CONVERT(TIME(0), NULLIF(r.[time], N'''')) AS startTime, TRY_CONVERT(TIME(0), NULLIF(JSON_VALUE(r.[_payload], ''$.endTime''), N'''')) AS endTime, r.[date] AS dateAsWritten, r.[time] AS timeAsWritten,
  r.[location], r.[budget], r.[registrationEnabled], r.[attendanceEnabled], r.[attendanceAudience], r.[submittedAt], r.[publishedAt], r.[createdAt], r.[updatedAt]
FROM [dbo].[ContentRequest] r WHERE r.[type] = N''event'';');

IF OBJECT_ID(N'dbo.FeedRequest', N'V') IS NULL
  EXEC(N'CREATE VIEW [dbo].[FeedRequest] AS
SELECT r.[id], r.[clubId], r.[clubName], r.[title], r.[status], r.[description], r.[publishAt], r.[submittedAt], r.[publishedAt], r.[createdAt], r.[updatedAt]
FROM [dbo].[ContentRequest] r WHERE r.[type] = N''feed'';');

IF OBJECT_ID(N'dbo.SponsorRequest', N'V') IS NULL
  EXEC(N'CREATE VIEW [dbo].[SponsorRequest] AS
SELECT r.[id], r.[clubId], r.[clubName], r.[title], r.[status], r.[sponsorName], r.[sponsorCompany], r.[sponsorContact], r.[sponsorEmail], r.[sponsorPhone], r.[sponsorType], r.[sponsorAmount], r.[sponsorBenefits], r.[sponsorDescription], r.[sponsorNotes],
  r.[submittedAt], r.[publishedAt], r.[createdAt], r.[updatedAt]
FROM [dbo].[ContentRequest] r WHERE r.[type] = N''sponsor'';');

IF OBJECT_ID(N'dbo.BoothRequest', N'V') IS NULL
  EXEC(N'CREATE VIEW [dbo].[BoothRequest] AS
SELECT r.[id], r.[clubId], r.[clubName], r.[title], r.[status], r.[boothName], r.[boothPurpose], r.[boothDescription], r.[boothLocation], r.[boothSize], r.[boothEquipment], TRY_CONVERT(DATE, NULLIF(r.[boothSetupDate], N''''), 23) AS setupDate, TRY_CONVERT(DATE, NULLIF(r.[boothOpenDate], N''''), 23) AS openDate,
  TRY_CONVERT(DATE, NULLIF(r.[boothCloseDate], N''''), 23) AS closeDate, r.[boothOpenDate] AS openDateAsWritten, r.[boothCloseDate] AS closeDateAsWritten, r.[boothContact], r.[boothNotes], r.[submittedAt], r.[publishedAt], r.[createdAt], r.[updatedAt]
FROM [dbo].[ContentRequest] r WHERE r.[type] = N''booth'';');

IF OBJECT_ID(N'dbo.EntryPermitRequest', N'V') IS NULL
  EXEC(N'CREATE VIEW [dbo].[EntryPermitRequest] AS
SELECT r.[id], r.[clubId], r.[clubName], r.[title], r.[status], r.[description], r.[date], r.[time], r.[location], r.[submittedAt], r.[publishedAt], r.[createdAt], r.[updatedAt]
FROM [dbo].[ContentRequest] r WHERE r.[type] = N''entry_permit'';');

IF OBJECT_ID(N'dbo.YearPlanRequest', N'V') IS NULL
  EXEC(N'CREATE VIEW [dbo].[YearPlanRequest] AS
SELECT r.[id], r.[clubId], r.[clubName], r.[title], r.[status], r.[description], r.[submittedAt], r.[publishedAt], r.[createdAt], r.[updatedAt]
FROM [dbo].[ContentRequest] r WHERE r.[type] = N''year_plan'';');

DECLARE @about TABLE ([kind] VARCHAR(5) NOT NULL, [name] SYSNAME NOT NULL, [text] NVARCHAR(400) NOT NULL);
INSERT INTO @about VALUES
  ('TABLE', N'Club', N'A club: its texts, status, members list, events, posts, booths and sponsors.'),
  ('TABLE', N'ClubMember', N'Who is in which club. The triggers keep it right: never write to it.'),
  ('TABLE', N'ClubAccount', N'Staff and club leaders: role, club and committee.'),
  ('TABLE', N'StudentAccount', N'Students who signed in: name, email, MIU ID, major and phone.'),
  ('TABLE', N'Application', N'A student applying to a club, and the decision.'),
  ('TABLE', N'StudentInterest', N'A student who is interested in a club event.'),
  ('TABLE', N'ContentRequest', N'A request of a club on its way through approval. Read one kind with EventRequest, FeedRequest, SponsorRequest, BoothRequest, EntryPermitRequest or YearPlanRequest.'),
  ('TABLE', N'UniversityContent', N'Events and announcements of MIU and its faculties.'),
  ('TABLE', N'EventRegistration', N'A student registered for an event.'),
  ('TABLE', N'EventReport', N'The report a club writes after an event.'),
  ('TABLE', N'EventEvaluation', N'A student''s evaluation of an event.'),
  ('TABLE', N'AttendanceSession', N'Attendance opened for an event or booth.'),
  ('TABLE', N'AttendanceRecord', N'One person at one event: check-in, check-out and approval.'),
  ('TABLE', N'AttendanceAssignment', N'A member asked to take attendance at an event.'),
  ('TABLE', N'AttendanceActivityClosure', N'An event whose attendance was ended by hand, by whom and when.'),
  ('TABLE', N'AttendanceDeviceBinding', N'The device a student uses for attendance.'),
  ('TABLE', N'CirclePass', N'The circular attendance pass shown on a phone. Expires by itself.'),
  ('TABLE', N'SpeakerInvite', N'A link sent to an external speaker.'),
  ('TABLE', N'SpeakerRequest', N'A request for an external speaker, and its approval.'),
  ('TABLE', N'SpeakerCvUpload', N'A CV being uploaded with a speaker request.'),
  ('TABLE', N'SupervisorReview', N'A note of the Faculty Advisor on a request.'),
  ('TABLE', N'WorkflowDefinition', N'The approval steps of each kind of request.'),
  ('TABLE', N'WorkflowNotification', N'A notification to a student or an office.'),
  ('TABLE', N'NotificationDispatch', N'A push that was sent, so it is not sent twice.'),
  ('TABLE', N'Graduate', N'A student who graduated. Undone ones stay, with undoneAt in the record.'),
  ('TABLE', N'GraduateCertificate', N'A certificate as it was on the day it was issued.'),
  ('TABLE', N'CertificateTemplate', N'A certificate design in the list.'),
  ('TABLE', N'CertificateFile', N'The file behind a certificate design. Never changed.'),
  ('TABLE', N'ChatMessage', N'A message between a student or a club and an office.'),
  ('TABLE', N'ChatFile', N'A file sent in a chat.'),
  ('TABLE', N'FeedInteraction', N'A like or comment on a post or story.'),
  ('TABLE', N'SavedContent', N'Posts and events a student saved.'),
  ('TABLE', N'QuizSubmission', N'A result of the club quiz.'),
  ('TABLE', N'StudentFeedback', N'A student''s rating and comment on a club or MIU post or event.'),
  ('TABLE', N'AccountPhoto', N'The profile picture of an account.'),
  ('TABLE', N'CustomStaffRole', N'A staff role added in Admin.'),
  ('TABLE', N'SiteSetting', N'Settings of the site: home page texts, email designs and the like.'),
  ('TABLE', N'AdminAuthState', N'The administrator''s sign-in.'),
  ('TABLE', N'LoginAttempt', N'Wrong sign-ins, to stop guessing. Expires by itself.'),
  ('TABLE', N'PasswordRecoveryRateLimit', N'How often one address calls the site, to stop abuse. Expires by itself.'),
  ('TABLE', N'StudentEmailCode', N'Old: email codes from before Google sign-in. Nothing writes it.'),
  ('TABLE', N'AuditLog', N'The activity log in Admin: who changed what, before and after.'),
  ('TABLE', N'SiteVisitor', N'A device that visited the site.'),
  ('TABLE', N'SiteVisitorPresence', N'Who is on the site now. Expires by itself.'),
  ('TABLE', N'SiteNetwork', N'Networks that visited, as a hash only.'),
  ('TABLE', N'PlatformDatabaseState', N'The version of this structure. The site checks it when it starts.'),
  ('TABLE', N'PlatformPublicRevision', N'A number that grows with every public change, so open pages refresh.'),
  ('TABLE', N'PlatformMigrationRun', N'The move of the first data into this database.'),
  ('TABLE', N'PlatformMigrationItem', N'Each record of that move.'),
  ('VIEW', N'EventList', N'Every published event, one row each: clubs and MIU.'),
  ('VIEW', N'EventRequest', N'Event requests only, with real dates.'),
  ('VIEW', N'FeedRequest', N'Feed post requests only.'),
  ('VIEW', N'SponsorRequest', N'Sponsor requests only.'),
  ('VIEW', N'BoothRequest', N'Booth requests only, with real dates.'),
  ('VIEW', N'EntryPermitRequest', N'Entry permits only.'),
  ('VIEW', N'YearPlanRequest', N'Year plans only.'),
  ('VIEW', N'ClubMemberSource', N'What ClubMember must hold, and what a club wrote differently from the student account.');
DECLARE @kind VARCHAR(5), @name SYSNAME, @text NVARCHAR(400);
WHILE EXISTS (SELECT 1 FROM @about)
BEGIN
  SELECT TOP (1) @kind = [kind], @name = [name], @text = [text] FROM @about ORDER BY [name];
  DELETE @about WHERE [name] = @name;
  -- A description somebody else wrote stays.
  IF OBJECT_ID(N'dbo.' + @name) IS NOT NULL AND NOT EXISTS (SELECT 1 FROM sys.extended_properties WHERE [major_id] = OBJECT_ID(N'dbo.' + @name) AND [minor_id] = 0 AND [name] = N'MS_Description')
    EXEC sys.sp_addextendedproperty N'MS_Description', @text, N'SCHEMA', N'dbo', @kind, @name;
END;
COMMIT TRANSACTION;
