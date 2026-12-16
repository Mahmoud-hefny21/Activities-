# Changed database scripts (branch `mahmoud`)

You already have a database: run **one file**, `sync-original-database.sql`, on it **before** deploying the new code.
It brings your original database up to date with this branch. It adds one column and deletes nothing.
Running it a second time changes nothing.

```
sqlcmd -S localhost,14330 -d <your database> -i "sync-original-database.sql"
```

(Or open it in SSMS, choose your database, and press Execute.)

At the end it prints two checks. Both must say `OK`.

## What is inside

| File | What it is |
|---|---|
| `sync-original-database.sql` | **The one to run.** 018 + 019 below, in order, in one file. |
| `018-attendance-checkout.sql` | Adds the nullable column `AttendanceRecord.checkedOutAt` (check-out time). Already inside the sync file. |
| `019-attendance-sso-final.sql` | Attendance approval is now PR → SSO, and SSO's approval is final. Marks every list still "Waiting for Dean" as approved and prints how many records changed. Already inside the sync file. |
| `001-platform.sql` | Reference only: the full schema for a **new, empty** database. Do not run it on a database that already has data. |

Do not run 018 or 019 as well as the sync file: they are the same changes (running them again would do nothing).
