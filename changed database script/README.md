# Changed database scripts (branch `mahmoud`)

You already have a database: run **one file**, `sync-original-database.sql`, on it **before** deploying the new code.
It brings your original database up to date with this branch. It adds four columns, allows one new status, and deletes nothing.
Running it a second time changes nothing.

```
sqlcmd -S localhost,14330 -d <your database> -i "sync-original-database.sql"
```

(Or open it in SSMS, choose your database, and press Execute.)

At the end it prints four checks. All must say `OK`.

## What is inside

| File | What it is |
|---|---|
| `sync-original-database.sql` | **The one to run.** 018 + 019 + 020 below, in order, in one file. |
| `018-attendance-checkout.sql` | Adds the nullable column `AttendanceRecord.checkedOutAt` (check-out time). Already inside the sync file. |
| `019-attendance-sso-final.sql` | Attendance approval is now PR → SSO, and SSO's approval is final. Marks every list still "Waiting for Dean" as approved and prints how many records changed. Already inside the sync file. |
| `020-scheduled-publishing.sql` | Scheduled publishing: adds the nullable column `ContentRequest.publishAt` (when approved content goes live; empty = on approval) and allows the status `scheduled` ("Approved & Scheduled"); adds `UniversityContent.publishAt` and `publishedAt` for MIU Events posts scheduled for later. Existing rows are not changed. Already inside the sync file. |
| `convert-stored-images-to-webp.cjs` | **Optional, run after the sync file.** Turns PNG/JPEG images saved inside the database as text (base64) into smaller WebP. Not SQL: it is a Node script (see below). |
| `001-platform.sql` | Reference only: the full schema for a **new, empty** database. Do not run it on a database that already has data. |

Do not run 018, 019 or 020 as well as the sync file: they are the same changes (running them again would do nothing).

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
