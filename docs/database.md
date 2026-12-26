# The database

49 tables in SQL Server. Every table has a primary key, and the links below are checked by the database itself.
The same descriptions are inside the database (SQL Server Management Studio: Properties, Extended Properties).

## How the tables are linked

```mermaid
erDiagram
  Application ||--o{ ClubMember : ""
  AttendanceSession ||--o{ AttendanceRecord : ""
  CertificateFile ||--o{ CertificateTemplate : ""
  CertificateFile ||--o{ GraduateCertificate : ""
  ChatFile ||--o{ ChatMessage : ""
  Club ||--o{ Application : ""
  Club ||--o{ AttendanceActivityClosure : ""
  Club ||--o{ AttendanceAssignment : ""
  Club ||--o{ AttendanceRecord : ""
  Club ||--o{ AttendanceSession : ""
  Club ||--o{ ChatMessage : ""
  Club ||--o{ ClubAccount : ""
  Club ||--o{ ClubMember : ""
  Club ||--o{ ContentRequest : ""
  Club ||--o{ EventEvaluation : ""
  Club ||--o{ EventRegistration : ""
  Club ||--o{ EventReport : ""
  Club ||--o{ SpeakerInvite : ""
  Club ||--o{ SpeakerRequest : ""
  Club ||--o{ StudentInterest : ""
  Club ||--o{ SupervisorReview : ""
  ClubAccount ||--o{ SupervisorReview : ""
  Graduate ||--o{ GraduateCertificate : ""
  PlatformMigrationRun ||--o{ PlatformMigrationItem : ""
  SpeakerInvite ||--o{ SpeakerRequest : ""
  StudentAccount ||--o{ Application : ""
  StudentAccount ||--o{ AttendanceRecord : ""
  StudentAccount ||--o{ ClubMember : ""
  StudentAccount ||--o{ EventRegistration : ""
  StudentAccount ||--o{ Graduate : ""
```

## Views, for reading

They keep no data of their own. The site does not need them, except `ClubMemberSource`.

| View | What it shows |
|---|---|
| `BoothRequest` | Booth requests only, with real dates. |
| `ClubMemberSource` | What ClubMember must hold, and what a club wrote differently from the student account. |
| `EntryPermitRequest` | Entry permits only. |
| `EventList` | Every published event, one row each: clubs and MIU. |
| `EventRequest` | Event requests only, with real dates. |
| `FeedRequest` | Feed post requests only. |
| `SponsorRequest` | Sponsor requests only. |
| `YearPlanRequest` | Year plans only. |

```sql
SELECT organizer, title, eventDate, startTime, location FROM dbo.EventList WHERE eventDate >= CAST(GETDATE() AS DATE) ORDER BY eventDate;
```

## Tables

| Table | What it keeps |
|---|---|
| `AccountPhoto` | The profile picture of an account. |
| `AdminAuthState` | The administrator's sign-in. |
| `Application` | A student applying to a club, and the decision. |
| `AttendanceActivityClosure` | An event whose attendance was ended by hand, by whom and when. |
| `AttendanceAssignment` | A member asked to take attendance at an event. |
| `AttendanceDeviceBinding` | The device a student uses for attendance. |
| `AttendanceRecord` | One person at one event: check-in, check-out and approval. |
| `AttendanceSession` | Attendance opened for an event or booth. |
| `AuditLog` | The activity log in Admin: who changed what, before and after. |
| `CertificateFile` | The file behind a certificate design. Never changed. |
| `CertificateTemplate` | A certificate design in the list. |
| `ChatFile` | A file sent in a chat. |
| `ChatMessage` | A message between a student or a club and an office. |
| `CirclePass` | The circular attendance pass shown on a phone. Expires by itself. |
| `Club` | A club: its texts, status, members list, events, posts, booths and sponsors. |
| `ClubAccount` | Staff and club leaders: role, club and committee. |
| `ClubMember` | Who is in which club. The triggers keep it right: never write to it. |
| `ContentRequest` | A request of a club on its way through approval. Read one kind with EventRequest, FeedRequest, SponsorRequest, BoothRequest, EntryPermitRequest or YearPlanRequest. |
| `CustomStaffRole` | A staff role added in Admin. |
| `EventEvaluation` | A student's evaluation of an event. |
| `EventRegistration` | A student registered for an event. |
| `EventReport` | The report a club writes after an event. |
| `FeedInteraction` | A like or comment on a post or story. |
| `Graduate` | A student who graduated. Undone ones stay, with undoneAt in the record. |
| `GraduateCertificate` | A certificate as it was on the day it was issued. |
| `LoginAttempt` | Wrong sign-ins, to stop guessing. Expires by itself. |
| `NotificationDispatch` | A push that was sent, so it is not sent twice. |
| `PasswordRecoveryRateLimit` | How often one address calls the site, to stop abuse. Expires by itself. |
| `PlatformDatabaseState` | The version of this structure. The site checks it when it starts. |
| `PlatformMigrationItem` | Each record of that move. |
| `PlatformMigrationRun` | The move of the first data into this database. |
| `PlatformPublicRevision` | A number that grows with every public change, so open pages refresh. |
| `QuizSubmission` | A result of the club quiz. |
| `SavedContent` | Posts and events a student saved. |
| `SiteNetwork` | Networks that visited, as a hash only. |
| `SiteSetting` | Settings of the site: home page texts, email designs and the like. |
| `SiteVisitor` | A device that visited the site. |
| `SiteVisitorPresence` | Who is on the site now. Expires by itself. |
| `SpeakerCvUpload` | A CV being uploaded with a speaker request. |
| `SpeakerInvite` | A link sent to an external speaker. |
| `SpeakerRequest` | A request for an external speaker, and its approval. |
| `StudentAccount` | Students who signed in: name, email, MIU ID, major and phone. |
| `StudentEmailCode` | Old: email codes from before Google sign-in. Nothing writes it. |
| `StudentFeedback` | A student's rating and comment on a club or MIU post or event. |
| `StudentInterest` | A student who is interested in a club event. |
| `SupervisorReview` | A note of the Faculty Advisor on a request. |
| `UniversityContent` | Events and announcements of MIU and its faculties. |
| `WorkflowDefinition` | The approval steps of each kind of request. |
| `WorkflowNotification` | A notification to a student or an office. |

## Good to know

- `_payload` is the whole record as JSON. The columns beside it are for searching, links and rules. The site writes both together, so never edit one by hand.
- `_id` is the key of a record, `_version` stops two people from saving over each other.
- A change to the structure is always the next file in `database/migrations/`.
