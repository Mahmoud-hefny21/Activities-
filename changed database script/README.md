# Changed database scripts (branch `mahmoud`)

Run these on your own SQL Server database **before** deploying the new code.

| File | What to do |
|---|---|
| `018-attendance-checkout.sql` | **Run this one on your existing database.** It adds the nullable column `AttendanceRecord.checkedOutAt` (check-out time). It is safe to run twice and does not change or delete any data. |
| `019-attendance-sso-final.sql` | **Run this one too, after 018.** Attendance approval is now PR → SSO, and SSO's approval is final. It marks every attendance list still "Waiting for Dean" as approved, and prints how many records it changed. Safe to run twice. |
| `001-platform.sql` | Reference only: the full schema for a **new, empty** database, now including `checkedOutAt`. Do not run it on a database that already has data. |

How to run them, in order (SSMS or sqlcmd):

```
sqlcmd -S localhost,14330 -d <your database> -i "018-attendance-checkout.sql"
sqlcmd -S localhost,14330 -d <your database> -i "019-attendance-sso-final.sql"
```

Check it worked: `SELECT COL_LENGTH('dbo.AttendanceRecord', 'checkedOutAt');` returns 7.

Check 019 worked: `SELECT COUNT(*) FROM dbo.AttendanceRecord WHERE approvalStatus = 'pending_dean';` returns 0.
