# After taking the branch: one double-click

1. Check that `.env` in the project folder points to the database you want to update, and stop the site.
2. Double-click **fix-club-data.cmd** in this folder. It installs new packages if the branch needs them, then shows what
   it would change. Nothing is saved yet.
3. Type the database name to save, or press Enter to cancel.
4. Start the site again.

When you save, it does everything in this order:

- makes a full backup in SQL Server's own backup folder; without a backup it stops and asks you
- adds the tables and columns this version needs, only when some are missing (sync-original-database.sql, below)
- fixes the data of all members, students, staff and clubs (the list is further down)

It never runs by itself when you pull: it changes real data, so a person starts it. It can be run again at any time;
when everything is right it changes nothing. On an older database the data fixes are listed only after the structure is
updated, so they are not in the first list.

# Updating only the structure, by hand in SSMS

Use **sync-original-database.sql** for an existing MIU v1 database from the original SQL Server schema or a later release through 020. It requires compatibility level 130 or later. A database with custom constraints, triggers or divergent tables needs separate review.

1. Make a verified backup and test on a restored copy first. Pause app writes for the update. Index and constraint changes can lock tables.
2. In SSMS, select the target database, verify its name and execute the entire file in a fresh query window. No other SQL file is required.
3. Confirm the final result shows the expected database name and **syncResult = OK**. The attendance count is provisional until then. On error, check the failing step and resolve the cause before retrying.

The script checks the platform version, runs the upgrade in one transaction and checks required column names and the scheduled status before committing. It rolls back on failure. It does not compare every data type or custom constraint. Existing rows that conflict with new unique indexes or constraints can prevent the upgrade.

- Covers 002 through 020. The custom role rule in 008 supersedes 004. The destructive age cleanup in 017 is intentionally excluded. Legacy age data remains in place.
- **019 changes existing records.** Attendance waiting for Dean approval becomes approved under the SSO-final workflow. The script returns the number affected.
- The script can be rerun. It refreshes public revision triggers and some checks, and processes any newly pending Dean attendance records.
- 001-platform.sql is for an empty target only. The individual 018, 019 and 020 files here are included for reference.
- To rebuild the standalone script from the repository, run `node scripts/build-original-sync.cjs`. The generator reads files only and writes the SQL file locally.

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

**fix-club-data.cjs** checks every member, student account, staff account and active club, and makes the saved data agree
with itself. The easy way is the double-click file above. The same by hand, from the project folder:

```
node "changed database script/fix-club-data.cjs"
node "changed database script/fix-club-data.cjs" --apply --database <your database name>
```

The first command saves nothing: it lists what would be fixed, and what a person has to check. The second one makes the
full backup and saves (if no backup can be made, make one yourself and add `--have-backup`). It does this:

- a Vice President, Head or Co-Head badge without its dashboard gets the dashboard
- someone who has one of those roles but a plain badge gets the badge (developer accounts are left alone)
- one committee written two ways ("A.C" and "AC") gets one name; names that are only similar are listed for you
- committees the owner said are the same get one name, with their members, heads, badges and forms: DIMAS "DI" and
  "Drug info" are "Drug information", Kinetic Ground "PR" is "Psychology & Research" (`SAME_COMMITTEE` in the script)
- a member whose accepted application says something else than the member list follows the application
- the saved number of members becomes the real number
- an MIU ID that does not match the MIU email follows the email, in clubs and student accounts
- majors are written as in the site's own list ("BI", "2023-Pharmacy"); unclear ones stay as they are
- a missing major or phone number is filled in from the person's other records, never replaced
- a person whose name is written differently between clubs, or in their student account, gets one name everywhere: the
  fullest one, spelled like the student account ("Mona Adel" and "Mona Adel Samir" become "Mona Adel Samir")

It only lists: clubs without a president, vice president or Faculty Advisor, committees with two Heads, a "Board" badge
inside a committee, two names on one email that may be two people, and accounts with a role that leads nowhere.

Nobody is removed and nobody loses a role. The old values are saved first in `database-backup/`. Each club is saved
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
