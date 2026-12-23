# Updating an existing MIU SQL Server database

## Automatic updates on the original PC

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

## Members with the Vice President badge but no dashboard

The badge used to be a title only. This script gives the Vice President dashboard to members who already have that badge.
Run it from the project folder with the same `.env` settings the site uses:

```
node "changed database script/give-badge-access.cjs"
node "changed database script/give-badge-access.cjs" --apply --database <your database name>
```

The first command changes nothing and lists who would get access. Check the names before running the second one.
It never removes access, and running it again does nothing.
