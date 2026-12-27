# After taking the branch: just start the site

`npm start` or `npm run dev` does it by itself. The first start after taking the branch updates the database in `.env` and
fixes its data, then opens the site (`scripts/sync-database.cjs`). It does this once for each version and each database;
if something could not be saved, the next start tries again. Check `.env` before you start.

The university's deployment (`azure-pipelines.yml`, kept in its Azure DevOps only) does not use `npm start`: its step "Update the database" runs
`deploy-database.cjs`, which makes a backup and does the same work before the new version starts. It uses the secret
variables `SQLSERVER_OPERATIONS_USER` and `SQLSERVER_OPERATIONS_PASSWORD`, or else the site's own login. A login that may not
change tables only checks, and an older database stops the deployment. A container started another way does it at its start.

A site on Vercel does not run `npm start`. For its database, put that database in `.env` on a PC and start the site
there once, or use the double-click file:

1. Check that `.env` in the project folder points to the database you want to update, and stop the site.
2. Double-click **fix-club-data.cmd** in this folder. It asks nothing and does everything:
   - installs new packages if the branch needs them
   - adds the tables and columns this version needs, only when some are missing (sync-original-database.sql, below)
   - fills in missing details, and lists what differs without changing it (further down)
3. Read the lines with "PLEASE CHECK": only a person can decide those. Start the site again.

**It saves at once, on the database in `.env`.** It makes no backup, so use a database you have a backup of. To only look first, use the command without `--apply` further down.
It can be run again at any time, and when everything is
right it changes nothing.

# Update the database and check that everything is linked

`npm run db:check` does the same update as `npm start` on the database in `.env`, then checks the links: members, applications,
staff, requests, speakers and check-ins. `npm run db:check -- --look` only checks and changes nothing. **WRONG** or **NOT CHECKED** is
a problem; **LOOK** is something for a person to decide.

# The database updates by itself when the branch is taken

For a computer or server that takes the branch with git, and does not use the pipeline. Once, in the project folder there:

1. Check that `.env` points to the database to update, with a login that may change tables and back up (db_owner).
2. Make a backup yourself and test on a restored copy first.
3. Double-click **auto-update.cmd**. It updates the database now, and turns it on for later.

From then on every `git pull` or merge in that folder that brings a new database script installs new packages, makes a backup
if the tables change, and updates the tables and the data (`auto-update.cjs`). Other pulls change nothing. Restart the site afterwards.

- A failed update changes no tables and does not stop the merge. The reason is printed; the next pull or `npm start` tries again.
- Files copied without git, such as a ZIP, are not noticed: double-click auto-update.cmd again, or start the site with `npm start`.
- To turn it off: `node "changed database script/auto-update.cjs" --uninstall`.

# Updating only the structure, by hand in SSMS

## Optional: update the structure after every `git pull`, with a backup first

**auto-update.cmd** (above) does this and the data too; use that one. Most PCs do not need this: `npm start` already updates the database by itself (top of this file). It is off until someone
turns it on, and it updates the structure only, not the data fixes in fix-club-data.cjs.

Turn this on **once** on the PC that has the original database. Open a terminal in the project folder there
(for example `C:\Users\Mahmoud\Desktop\last version of miu app`), pull the branch, then run:

```
npm install
node "changed database script/auto-sync-original-database.cjs" --install --apply --database <original database name>
```

The name must match `SQLSERVER_DATABASE` in that PC's own `.env`. From then on, every `git pull` that brings
new commits checks `sync-original-database.sql`. If it changed, the original database is backed up, the backup is checked, and
the update runs. If it did not change, nothing happens.

- It needs SQL Server on the same PC, and a login that can back up the database and change tables (database
  owner is enough). With the CREATE ANY DATABASE permission it also reads each backup back to verify it. If the site's login cannot, set `SQLSERVER_OPERATIONS_USER` and
  `SQLSERVER_OPERATIONS_PASSWORD` in that `.env`. It refuses Azure and remote servers.
- Close the app before pulling, because updates can lock tables. Restart it afterwards.
- Backups are named `<database>_before_sync_<time>.bak` in SQL Server's own backup folder. They are never deleted for you.
- If an update fails, it is rolled back and the pull shows **DATABASE NOT UPDATED** with the reason. Fix it, then run
  `npm run sql:original:sync`.
- `git pull --rebase` does not trigger it. Run `npm run sql:original:sync` after one.
- Each update runs the whole script again, including 019, which approves attendance still waiting for the Dean.
- To turn it off, run the same file with `--uninstall`.
- It moves database **changes** (tables, columns, rules and data fixes written as migrations). It does not copy test
  records from another PC.

## Updating by hand

Use **sync-original-database.sql** for an existing MIU v1 database from the original SQL Server schema or a later release through 029. It requires compatibility level 130 or later. A database with custom constraints, triggers or divergent tables needs separate review.

1. Make a verified backup and test on a restored copy first. Pause app writes for the update. Index and constraint changes can lock tables.
2. In SSMS, select the target database, verify its name and execute the entire file in a fresh query window. No other SQL file is required.
3. Confirm the final result shows the expected database name and **syncResult = OK**. The attendance count is provisional until then. On error, check the failing step and resolve the cause before retrying.

The script checks the platform version, runs the upgrade in one transaction and checks required column names and the scheduled status before committing. It rolls back on failure. It does not compare every data type or custom constraint. Existing rows that conflict with new unique indexes or constraints can prevent the upgrade.

- Covers 002 through 029. The custom role rule in 008 supersedes 004. The destructive age cleanup in 017 is intentionally excluded. Legacy age data remains in place.
- **019 changes existing records.** Attendance waiting for Dean approval becomes approved under the SSO-final workflow. The script returns the number affected.
- The script can be rerun. It refreshes public revision triggers and some checks, and processes any newly pending Dean attendance records.
- 001-platform.sql is for an empty target only. The individual files from 018 on are included for reference; `node scripts/build-original-sync.cjs` writes them all.
- **023 adds the ClubMember table**: one row for each member of a club, linked to the club, the student account and the accepted application. Triggers keep it equal to the club lists and applications, whoever writes them. Nothing is removed: the list inside Club stays. To see a name, ID, major or phone the club wrote differently from the student account (nothing changes it by itself):
  `SELECT clubId, email, differs FROM dbo.ClubMemberSource WHERE differs IS NOT NULL;`
  A foreign key that existing rows break is printed as **NOT LINKED** and skipped; correct those rows and run the script again.
- To undo 023, run this and restart the site. It then reads the lists as before, and the member data is still all there.

  ```sql
  DROP TRIGGER dbo.TR_Club_Members, dbo.TR_Application_Members, dbo.TR_StudentAccount_Members;
  DROP PROCEDURE dbo.SyncClubMembers;
  DROP VIEW dbo.ClubMemberSource;
  DROP TABLE dbo.ClubMember;
  ALTER TABLE dbo.AttendanceRecord DROP CONSTRAINT IF EXISTS FK_AttendanceRecord_studentAccountId;
  ALTER TABLE dbo.Graduate DROP CONSTRAINT IF EXISTS FK_Graduate_studentAccountId;
  ALTER TABLE dbo.GraduateCertificate DROP CONSTRAINT IF EXISTS FK_GraduateCertificate_graduateId, FK_GraduateCertificate_fileId;
  ALTER TABLE dbo.CertificateTemplate DROP CONSTRAINT IF EXISTS FK_CertificateTemplate_fileId;
  ```
- **024 adds the chats** (`ChatMessage`, `ChatFile`) and **025** lets each side delete a chat from its own list and the administrator mark one as read. New tables and empty columns only.
- **026 removes the table `PasswordResetToken`**: the site has no password reset any more, and it held only links that expired after 20 minutes.
- **027 makes the database easy to read** and changes no data: the view `EventList` (every published event), one view for each kind of request, and a description of every table. The site does not use them. The diagram is in `docs/database.md`. To undo it:
  `DROP VIEW dbo.EventList, dbo.EventRequest, dbo.FeedRequest, dbo.SponsorRequest, dbo.BoothRequest, dbo.EntryPermitRequest, dbo.YearPlanRequest;`
- **028 removes the table `StudentEmailCode`**, only when it is empty: students sign in with Google, so no email codes are sent.
- **029 lets a staff role added in Admin have its own chats**: `ChatMessage.office` is wider and accepts its key. No row changes.
- To rebuild the standalone script from the repository, run `node scripts/build-original-sync.cjs`. It reads files only and writes the SQL files of this folder.

## Shrinking images already stored in the database (optional)

New uploads are already converted to WebP by the site. This script does the same for old rows. It needs the project's
`node_modules` (`npm install` once) and the same `.env` database settings the site uses. Run it from the project folder:

```
node "changed database script/convert-stored-images-to-webp.cjs"
```

That is a **dry run**: it changes nothing and prints how much it would save. If the number is worth it, take a database backup, then:

```
node "changed database script/convert-stored-images-to-webp.cjs" --apply --database <your database name>
```

It only replaces an image when the WebP is smaller, skips the audit log, never touches a row that changed while it ran,
and a second run does nothing. Photos kept on Cloudinary are not affected (the database only holds their links).

## Checking and fixing all members, staff and clubs in one go

**On a deployment, at `npm start` and with the double-click file it never replaces or deletes what is saved** (decided by the owner on
2026-12-25, because the university works in its own database). There it only fills in missing names, IDs, majors and phone
numbers, adds a president, vice president, head or co-head who is missing from their club's members list
(`add-leaders-to-members.cjs`), corrects the saved number of members, links check-ins to their student and role, approves attendance that waited for the
Dean, adds the signed certificate when it was never there, and puts the Dean's new signature in place of the first one. It also removes staff
passwords and expired rows (below). Everything else in the list below is printed as "LEFT AS IT IS" and
saved only by the full command, `--apply --database <name>`. Nothing copies records from one database to another.

**fix-club-data.cjs** checks every member, student account, staff account and active club, and makes the saved data agree
with itself. The full command, from the project folder:

```
node "changed database script/fix-club-data.cjs"
node "changed database script/fix-club-data.cjs" --apply --database <your database name>
```

The first command saves nothing: it lists what would be fixed, and what a person has to check. The second one saves.
It does this:

- a Vice President, Head or Co-Head badge without its dashboard gets the dashboard
- someone who has one of those roles but is not in the club's members list is added to it, with the badge of the role
- someone who has one of those roles but a plain badge gets the badge (developer accounts are left alone)
- one committee written two ways ("A.C" and "AC") gets one name; names that are only similar are listed for you
- committees the owner said are the same get one name, with their members, heads, badges and forms: DIMAS "DI" and
  "Drug info" are "Drug information", Kinetic Ground "PR" is "Psychology & Research", MIU-MUNAL "IT" is "Innovation & Technology" (`SAME_COMMITTEE` in the script)
- a member whose accepted application says something else than the member list follows the application
- the saved number of members becomes the real number
- an MIU ID that does not match the MIU email follows the email, in clubs and student accounts
- majors are written as in the site's own list ("BI", "2023-Pharmacy", "Architecture" is part of Engineering), also in applications, check-ins and graduates; unclear ones stay as they are
- a missing major or phone number is filled in from the person's other records, never replaced
- a person whose name is written differently between clubs, or in their student account, gets one name everywhere: the
  fullest one, spelled like the student account ("Mona Adel" and "Mona Adel Samir" become "Mona Adel Samir")
- one email is one person: when its names are different, all records get the student account's name, or the one that
  starts like the MIU email. The old name is printed
- a committee with two or more Heads keeps one, and the others become Co-Heads with the same dashboard. The Head is the
  one whose badge names exactly that committee, or else the first in the member list
- every check-in is linked to the student account of its MIU email, so a student's history stays complete after a change of
  club or role and after graduation
- attendance still waiting for the Dean becomes approved, because SSO is the last step now. This is also needed after
  running sync-original-database.sql by hand: that file changes the column, and the site reads the record itself
- a member with the badge "Board" is moved from their committee to the Board
- MIU Choir: the co-head whose badge says media and marketing leads Marketing & Media, not Vocalist (`LEADS_BY_BADGE`)
- the certificate with Dr. Mohamed EL Sawy's signature is added once, and is the active design when no other one is
  (`add-signed-certificate.cjs`, `dean-signature.png`). A design with his first signature gets the new one (asked by the owner on
  2026-12-27); the first one is deleted, unless an issued certificate prints it. Where it is there already, its icons, numbers and labels are put under each other

It only lists: clubs without a president, vice president or Faculty Advisor, and accounts with a role that leads nowhere.

It deletes only six test events, with their registrations and attendance, as the owner asked on 2026-12-24: "E2E Tech Talk" of
Utopia, "testing" and "test" of MIU-MUNAL, and MIU's own "test" of 2026-11-30, 2026-12-03 and 2026-12-07
(`remove-test-club-events.cjs`, matched by number and exact title). It also deletes the notifications, unsent emails and
records of pushes from before 2026-12-21 (`remove-old-notifications.cjs`; the requests they were about stay), and what testing left behind:
two "TEST" ratings, the passes of those test events, the photo records of test accounts and two old club logins that no longer exist, IEEE's sample
hackathon (an event and a post, kept if anyone registered) and a speaker link made by a test account (`remove-test-leftovers.cjs`).

As the owner asked on 2026-12-25 (`remove-temporary-and-passwords.cjs`), this happens by itself too, on every deployment and at the
first `npm start` of a version:

- the passwords staff chose are removed: everyone signs in with Google. The accounts and roles stay. Old administrator sign-ins are
  deleted; the administrator in `.env` is not touched, and without one there nothing is deleted
- expired rows are deleted: visits, sign-in attempts, password request limits, old attendance QR codes and old links of phones to
  accounts. Attendance stays
- the numbers building and testing the website left behind go once (`reset-test-numbers.cjs`): page views are back to 0, and ratings and
  quiz results from before 2026-12-26 are deleted. Votes in polls stay, and so does everything after that date
- ten taglines that were wrong or cut off are corrected (`fix-taglines.cjs`), only where the old text is still there word for word
- the grammar, spelling and punctuation of the clubs' own texts are corrected (`fix-club-texts.cjs`), under the same rule
- the sign-ins and opened dashboards from before 2026-12-26 leave the activity log (same file); every edit stays

Only the full command also gives two neighbours in a club's list their own phone numbers when they have each other's, and one club the
major that the account and at least three other clubs have, when all their other clubs agree. A deployment prints these for the university.

A deployment makes its backup first when the tables change. Before the full command, make one yourself.

Everything else it only edits: events, posts, booths, sponsors, requests, members and attendance all stay.
Nobody is removed and nobody loses a role. Each club is saved
completely or not at all, and running it again finds nothing to do.

## Removing the Rawi "[UI Test]" sample content

Rawi has a sample event, post, booth and sponsor whose titles start with "[UI Test]". While the sample event waits for a
post-event report, Rawi cannot publish new events. This script removes them. Run it from the project folder with the
same `.env` settings the site uses:

```
node "changed database script/remove-ui-test-content.cjs"
node "changed database script/remove-ui-test-content.cjs" --apply --database <your database name>
```

The first command changes nothing and lists what it would remove. Check the list before running the second one.
It only touches the Rawi club and only items whose title starts with "[UI Test]". A linked request is kept as "deleted"
with its history, like the admin's Delete button. Running it again does nothing. The administrator can also delete these
items one by one from Admin → Published website content.

## Head permissions, committees and clubs added by the Dean or PR (no script needed)

Nothing to run for these features. The permissions a president gives a committee head are saved inside the head's
existing account record (the JSON in `ClubAccount._payload`), and the Dean and PR add clubs with the same tables the
administrator uses. Committees a president adds are saved in the club's existing record (`Club._payload`, `committeeAvailability`), and a
member whose committee was removed is marked in the same member list (`unassignedFrom`). No table, column, constraint or
existing row changes. Heads start with no extra permissions.

Checked on 2026-12-23: the local database `miu_activities_dev` has every table and column the code uses, nothing is missing.
