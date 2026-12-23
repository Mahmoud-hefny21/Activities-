# Running MIU Activities on your own computer

This guide takes you from an empty machine to the app running at `http://localhost:1112`
against your own local SQL Server database. Read [`AGENTS.md`](../AGENTS.md) too: it explains
how the code is organised and the rules every change must follow.

You start with an **empty** database. The real data is not in this repository and is never
shared: it contains personal data of students and staff. Create your own test data in the app.

## 1. Install

| Tool | Notes |
| --- | --- |
| [Node.js 22](https://nodejs.org) (LTS) | The production image uses Node 22. |
| [Git](https://git-scm.com) | |
| [SQL Server 2019 or later](https://www.microsoft.com/sql-server/sql-server-downloads) | **Express** or **Developer** edition, both free. |
| [SSMS](https://learn.microsoft.com/sql/ssms/download-sql-server-management-studio-ssms) | SQL Server Management Studio. |

## 2. Get the code

```
git clone https://github.com/Mahmoud-hefny21/Activities-.git
cd Activities-
git checkout test-bugs-and-admin-bugs
npm ci
```

The current work is on the `test-bugs-and-admin-bugs` branch.

### Updating a computer that already has the project

Stop the server (Ctrl+C), then:

```
git checkout -- data/club-views.json
git fetch
git checkout test-bugs-and-admin-bugs
git pull
npm start
```

- `git pull` brings the new code and removes the files and folders that were deleted. The pages are already built.
- `npm start` and `npm run dev` install the packages by themselves when `package-lock.json` changed.
- The first line drops the view counters the server writes, which can otherwise block the pull.
- The `checkout` line matters on a computer that is still on `react-spa`: a plain `git pull` there brings nothing new.
- The database is updated **automatically**: the first start after taking a new version adds the missing tables and columns
  to the database in `.env` and fixes its data (names, clubs, heads, badges, committees). It saves at once and makes no
  backup, so check `.env` and have a backup first. It only edits and never deletes, and it runs once per version and database.
  It worked when the last line says `0 failed`. Details: the README in `changed database script`.

## 3. Prepare SQL Server

The app connects over TCP with a SQL login (user name and password), not Windows login.

1. **Allow SQL logins.** In SSMS, right-click the server → *Properties* → *Security* → choose
   *SQL Server and Windows Authentication mode* → OK. Restart the SQL Server service
   (right-click the server → *Restart*).
2. **Turn on TCP/IP.** Open *SQL Server Configuration Manager* → *SQL Server Network
   Configuration* → *Protocols for SQLEXPRESS* (or *MSSQLSERVER*) → enable *TCP/IP*. Restart the
   SQL Server service.
   - For a named instance such as `SQLEXPRESS`, also make sure the *SQL Server Browser* service
     is running (*SQL Server Services* → *SQL Server Browser* → Start mode *Automatic* → Start).
3. **Create the database and a login.** In SSMS open a new query window on `master` and run
   (choose your own password):

   ```sql
   CREATE DATABASE miu_activities_dev;
   GO
   CREATE LOGIN miu_dev WITH PASSWORD = 'Choose-A-Strong-Password-1';
   GO
   USE miu_activities_dev;
   CREATE USER miu_dev FOR LOGIN miu_dev;
   ALTER ROLE db_owner ADD MEMBER miu_dev;
   GO
   ```

## 4. Create the tables

1. In SSMS, open `database/migrations/001-platform.sql` from the project
   (*File* → *Open* → *File*).
2. In the database drop-down on the toolbar choose **`miu_activities_dev`** (not `master`).
3. Press *Execute*. It creates every table, index and trigger in one transaction. It refuses to
   run in a database that already has tables.
4. Mark the empty database as ready. The app checks this at startup and refuses to start without
   it (on the real servers the official import tool sets it):

   ```sql
   USE miu_activities_dev;
   UPDATE dbo.PlatformDatabaseState SET validatedAt = SYSUTCDATETIME() WHERE id = 1;
   ```

`001-platform.sql` is the complete current schema. The files `002`–`020` in the same folder
are upgrades for older databases: you do not need them on a new one.

## 5. Create `.env`

Create a file named `.env` in the project folder (next to `package.json`). It is git-ignored:
**never commit it**.

```
PORT=1112

DATABASE_PROVIDER=sqlserver
SQLSERVER_HOST=localhost
SQLSERVER_INSTANCE=SQLEXPRESS
SQLSERVER_DATABASE=miu_activities_dev
SQLSERVER_AUTH_MODE=sql
SQLSERVER_USER=miu_dev
SQLSERVER_PASSWORD=Choose-A-Strong-Password-1
SQLSERVER_ENCRYPT=true
SQLSERVER_TRUST_SERVER_CERTIFICATE=true

# Your local administrator account (any email and password you like)
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=Choose-An-Admin-Password-1
ADMIN_SESSION_SECRET=any-random-text-of-at-least-32-characters

# Ask the project owner for this value (it is not a secret)
GOOGLE_CLIENT_ID=
```

- **Default instance or fixed port:** if you installed the default instance (`MSSQLSERVER`),
  remove the `SQLSERVER_INSTANCE` line and write `SQLSERVER_PORT=1433` instead. Use one of the
  two, never both.
- `SQLSERVER_TRUST_SERVER_CERTIFICATE=true` is for your local server only (it has a self-signed
  certificate).
- **Left out on purpose:** Cloudinary (image uploads), OneSignal (push notifications), SMTP
  (email) and OpenAI. Without them those features do not work locally; everything else does.
  Never put production keys or the production database in your `.env`.

## 6. Build and run

```
npm run build:react
npm start
```

Open **http://localhost:1112**.

- **Admin dashboard:** open `http://localhost:1112/pages/admin-login.html` and sign in with
  `ADMIN_EMAIL` / `ADMIN_PASSWORD` from your `.env`. Create clubs, events and other test data
  from there.
- **Google sign-in** works only on origins the project's Google settings allow. Use port `1112`
  exactly.
- The server renders every page once at startup. **After every `npm run build:react`, stop the
  server (Ctrl+C) and start it again**, or you will see old pages.
- `npm run dev` starts the server and restarts it when server files change (you still rebuild
  after changing pages in `client/`).

## 7. Before you commit

Run all the checks. They must all pass (see `AGENTS.md`):

```
npm run build:react
npm run check:frontend
npx vitest run
node --test
node tests/entry-permit-workflow.js && node tests/speaker-request-workflow.js && node tests/attendance-circular-code.js
```

- Running the server changes `data/club-views.json`. Do not commit it; undo it with
  `git checkout -- data/club-views.json`.
- Never commit `.env*` or `database-backup/`.

## 8. Sending your work

- Work on `test-bugs-and-admin-bugs`, or on your own branch made from it.
- **Never push to `main`.**
- Push your branch to GitHub and open a pull request into `test-bugs-and-admin-bugs`. The owner reviews it and
  moves it to the main repository.

## Troubleshooting

| Error at startup | Fix |
| --- | --- |
| `SQL database has not passed migration validation` | Run the `UPDATE dbo.PlatformDatabaseState …` statement from step 4. |
| `Failed to connect … ECONNREFUSED` / `ETIMEOUT` | TCP/IP is off, the SQL Server service is stopped, or (named instance) *SQL Server Browser* is not running. See step 3. |
| `Login failed for user 'miu_dev'` | Mixed (SQL) authentication is off, or the password in `.env` is different. Restart SQL Server after changing the mode. |
| `Cannot open database "miu_activities_dev"` | The login has no user in that database: run the `CREATE USER` / `ALTER ROLE` lines from step 3. |
| `Configure SQLSERVER_PORT or SQLSERVER_INSTANCE, not both.` | Keep only one of the two lines in `.env`. |
| `SQLSERVER_… must be configured` | A value in `.env` is empty or still a placeholder. |
| `Refusing schema creation in a non-empty database` | `001-platform.sql` ran against a database that already has tables (often `master`). Choose `miu_activities_dev` in the drop-down. |
| Pages look old after a change | Rebuild, then restart the server. |
| Vitest says "no tests" or "failed to find suite" | Delete `node_modules/.vite`. If it persists, run it from PowerShell instead of Git Bash. |
