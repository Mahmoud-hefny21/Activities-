# SQL Server and Azure SQL

MIU Activities uses Azure SQL by default. Use `DATABASE_PROVIDER=sqlserver` for a configured SQL Server instance, or `DATABASE_PROVIDER=azuresql` for Azure SQL.

| Provider | Settings |
| --- | --- |
| `azuresql` | [azure-sql.env.example](azure-sql.env.example) |
| `sqlserver` | [sqlserver.env.example](sqlserver.env.example) |

Set the connection profile and application secrets in the private environment. For a usual development launch, run `npm.cmd run dev`. An explicit SQL choice in the parent environment takes precedence over the local file. When a development watcher inherits an unsupported provider, it uses the valid SQL choice from `.env`. Production requires valid configuration.

Use the server hostname and a separate port. A SQL Server named instance can use `SQLSERVER_INSTANCE` instead of `SQLSERVER_PORT`. Azure requires verified TLS. Azure authentication supports a SQL login, the default Microsoft Entra credential chain, and an Entra service principal. The Azure sample lists the matching variables.

## Persistence and readiness

Each model has its own table and indexed SQL columns. The checked JSON payload preserves existing 24-character IDs, dates, mixed values, and embedded arrays. `database/document.js` handles model defaults, validation and DTO conversion. `database/models.js` and `database/query.js` use parameterized SQL predicates and enforce optimistic version checks when saving a record.

Writes use SQL transactions and a transaction-owned application lock. Runtime startup verifies the validated schema state, the public revision row, and the four required notification triggers before reading cached application data. The database needs compatibility level 130 or later. In production the selected profile also needs its cutover flag, `AZURE_SQL_CUTOVER_APPROVED=true` or `SQLSERVER_CUTOVER_APPROVED=true`.

## Schema and protected imports

Use a separate empty SQL target for import and set the selected profile?s `*_MIGRATION_TARGET_DATABASE` to the exact configured database name. To create its schema, set `ALLOW_SQLSERVER_SCHEMA=CREATE_EMPTY_TARGET` and run `npm.cmd run sql:schema:apply`.

The existing validated export format remains readable. Set `MIGRATION_EXPORT_FILE` to its absolute path outside the checkout and choose a new private `MIGRATION_REPORT_FILE` for each command.

- `npm.cmd run sql:dry-run` performs offline validation.
- `npm.cmd run sql:import` imports a validated export and verifies the target.
- `npm.cmd run sql:validate` independently reconciles the target with the export.

Take a verified SQL backup before changing a deployed database and restore to a separate target during recovery. Use the selected provider?s backup and restore process.

## Operations and tests

- `npm.cmd run sql:routes:verify` compares the two SQL profiles? registered Express routes offline.
- `npm.cmd run test:sql` runs the SQL test suite. The integration test is opt-in with `SQLSERVER_INTEGRATION_TESTS=true` and requires a separately configured test database.
- `npm.cmd run sql:cleanup` removes expired records from the reviewed expiry tables. Schedule it from a trusted external process.
- `npm.cmd run sql:backup` runs the SQL backup utility for a supported SQL Server profile. Azure SQL uses its managed backups.

## Migrations, private backup and restore

**Environment variable names** (values live only in the private `.env`): `DATABASE_PROVIDER`; local `SQLSERVER_HOST`, `SQLSERVER_PORT`, `SQLSERVER_DATABASE`, `SQLSERVER_USER`, `SQLSERVER_PASSWORD`, `SQLSERVER_OPERATIONS_USER`, `SQLSERVER_OPERATIONS_PASSWORD`, `SQLSERVER_ENCRYPT`, `SQLSERVER_TRUST_SERVER_CERTIFICATE`; Azure `AZURE_SQL_HOST`, `AZURE_SQL_PORT`, `AZURE_SQL_DATABASE`, `AZURE_SQL_USER`, `AZURE_SQL_PASSWORD`, `AZURE_SQL_OPERATIONS_USER`, `AZURE_SQL_OPERATIONS_PASSWORD`. Choose the target per command, e.g. `DATABASE_PROVIDER=azuresql node ...`. Schema changes and exports use the `*_OPERATIONS_*` login.

**Migration order.** `database/migrations/001-platform.sql` creates the full schema of a new database. On an existing database apply the later files in numeric order, `002` to `025` (not `017`, below). Each file is idempotent (guarded by `IF OBJECT_ID / COL_LENGTH / NOT EXISTS`); `npm start` applies the ones an existing database is missing (`scripts/sync-database.cjs`). Read each file first: `003`, `004`, `005`, `008`, `009`, `010` and `011` also drop and re-create CHECK constraints or an index, so they are not purely additive. `014` uses `ONLINE = ON`, which Azure SQL supports but SQL Server Standard/Express does not (there, run the same statements without the `WITH (ONLINE = ON)` clause).

**Remove legacy age data.** `017-remove-student-age.sql` removes the old age columns and age values in account, application and roster payloads. Deploy the version that no longer reads or writes age before applying it to an existing database. Verify a backup first because the removed values cannot be recovered from the migrated tables.

**Backup.** `database-backup/export-snapshot.cjs` writes one consistent snapshot (SNAPSHOT isolation, needs no database setting change on Azure): `backup.sql` with the schema, every table, all rows, constraints and triggers, plus `verification.json` with per-table row counts and SHA-256 hashes. `database-backup/refresh-backup.cjs` exports Azure, restore-verifies it and only then replaces `database-backup/backup.sql` and `backup.verification.json`. Azure point-in-time restore is the second safety net.

**Backup scope and privacy.** The backup contains personal data of students and staff. `database-backup/` is git-ignored: never commit, upload or share it, and never commit `.env*`.

**Restore steps.**
1. Create a new empty database on a local SQL Server (never restore over a live database).
2. Run the whole `backup.sql` against it as one batch (`sqlcmd -S <host>,<port> -d <new db> -i backup.sql`, or `pool.request().batch(...)` with `mssql`). The script refuses a non-empty database, runs in one transaction and checks every table's row count before it commits.
3. Verify: `node database-backup/verify-restore.cjs <folder with backup.sql and verification.json>` restores into a throwaway database, compares every table's rows and hash, checks that constraints are trusted, that `PlatformDatabaseState` is validated, the `PlatformPublicRevision` row and the four `TR_*_PublicRevision` triggers exist, and starts the app against it.
4. Point the app at it by setting `SQLSERVER_DATABASE` (or the Azure variables) and restart the server.
