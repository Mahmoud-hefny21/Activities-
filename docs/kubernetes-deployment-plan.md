# MIU Activities: Deployment to MIU Kubernetes, Database Transfer and MIUSIS Integration

| | |
|---|---|
| Status | Draft for review |
| Date | 2026-12-07 (updated 2026-12-08: database restored on DBSRV01) |
| Branch | `react-spa` (commits `107e4359`, `4626c35b`, `d63e19cf`, `2615e292`; not pushed) |
| Scope | Move the site from Vercel + Azure SQL to MIU's Kubernetes + MIU SQL Server; later, read student data from MIUSIS |

---

## 1. Summary

MIU Activities (clubs, events, attendance, applications, staff workflows) runs today on **Vercel**
(`https://miu-activities.vercel.app`) with an **Azure SQL** database. The plan moves it onto MIU
infrastructure in three independent phases:

| Phase | What | Changes for users |
|---|---|---|
| **A. Deploy** | Run the site as one container on the MicroK8s cluster `10.0.0.126`, published on a public MIU domain | New address; everything else identical |
| **B. Database transfer** | Restore the verified backup of production (2026-12-07 11:50 UTC) into a new database `MIU_Activities` on an MIU SQL Server | None |
| **C. MIUSIS integration** (after go-live) | Read-only lookup of official student details (MIU ID, name, faculty, major, enrolment) from MIUSIS | Forms filled from official records; non-students refused |

A and B ship together as the first release. C is a separate feature release, approved by the
project owner, because it changes what students see.

### Why now

- The Azure SQL database hit its **free monthly allowance on 2026-12-07 at about 12:00 UTC and is
  paused until 2027-01-01** (error from the hourly backup job:
  *"This database has reached the monthly free amount allowance for the month of December 2026 and is paused for the remainder of the month"*).
  Until Azure is switched to paid use, the live site cannot read or write data.
- A complete, verified backup taken **10 minutes before the pause** exists locally, so no data is
  lost and no data has been written to Azure since.

### Decisions already made

| Decision | Choice |
|---|---|
| Role of the Kubernetes deployment | Replaces Vercel as production |
| Cluster | MicroK8s `10.0.0.126`, its own namespace `miu-activities` (not `mainsis`) |
| Kind of app | Standalone public site, **not** an SIS remote: no MainSIS shell, no SisAuth keys |
| Database | Own SQL Server database restored from the backup (Azure is paused) |
| MIUSIS | Read-only, narrow view; never written to, never copied in bulk; after go-live |

---

## 2. Current state

### 2.1 Application

| Item | Value |
|---|---|
| Runtime | Node.js 22, Express (`server.js`, `services/`, `database/`) |
| Pages | React, server-rendered once at start-up from the committed build (`build/react-pages.mjs`, `public/assets/react/`) |
| Database access | `mssql` driver; `DATABASE_PROVIDER` = `azuresql` or `sqlserver` (both supported, no code change to switch) |
| Sign-in | Google (students `@miuegypt.edu.eg`, staff), plus admin and club accounts |
| Media | Cloudinary (images, files). **Not** in the database; unaffected by the move |
| Push | OneSignal web push, bound to the site's domain |
| E-mail | SMTP (workflow notifications, post-event reports) |
| Optional | OpenAI ("Ask AI" help assistant) |
| Android | Trusted Web Activity `com.miu.activities`, verified through `/.well-known/assetlinks.json` on `miu-activities.vercel.app` |

### 2.2 Data

| Item | Value |
|---|---|
| Production DB | Azure SQL (paused until 2027-01-01) |
| Backup | `database-backup/backup.sql` (26 MB, T-SQL schema + data, one transaction) |
| Snapshot time | 2026-12-07 11:50:57 UTC |
| Contents | 43 tables, 12,752 rows, schema up to migration 016 with 017 already reflected |
| Evidence | `database-backup/backup.verification.json`: row count and SHA-256 per table |
| Privacy | Contains personal data (students, members, attendance). Never committed, never e-mailed |

Main tables: `Club` (clubs with members, events, posts, booths, sponsors and stories as JSON),
`StudentAccount`, `Application`, `AttendanceSession`, `AttendanceRecord`, `EventRegistration`,
`EventReport`, `ContentRequest`, `SpeakerRequest`, `WorkflowDefinition`, `WorkflowNotification`,
`UniversityContent`, `CustomStaffRole`, `AuditLog`, `CirclePass`, `SavedContent`, `FeedInteraction`,
plus security tables (`LoginAttempt`, `PasswordResetToken`, ...) and platform tables
(`PlatformMigrationRun`, `PlatformDatabaseState`, ...).

---

## 3. Target architecture

```
 Students / staff (phones, browsers, Android app)
            │  HTTPS  https://<public-domain>          (public certificate)
            ▼
 MIU firewall / reverse proxy  ── NAT/forward 443 ──►  10.0.0.126
            │
            ▼
 MicroK8s ingress (class "public")      namespace: miu-activities
            │  Ingress miu-activities (TLS secret miu-activities-tls)
            ▼
 Service miu-activities :80  ──►  Pod miu-activities :8080   (1 replica)
                                   │  Node 22, non-root
                                   │  /app/state  ◄── PVC miu-activities-state (1 Gi)
                                   │  settings   ◄── Secret miu-activities-env
                                   │
          ┌────────────────────────┼──────────────────────────┬──────────────────────┐
          ▼                        ▼                          ▼                      ▼
  MIU SQL Server            MIUSIS (Phase C)           Internet services        SMTP server
  DB MIU_Activities         view, SELECT only          Google, Cloudinary,
  (runtime login)           (reader login)             OneSignal, OpenAI
```

Build and deploy path:

```
 git (DevOps repo)  ──►  Azure DevOps Server pipeline (pool "default")
                           1. docker build  (APP_VERSION = commit)
                           2. docker push   10.0.0.126:32000/miu-activities:<BuildId>
                           3. Secret miu-activities-env  from pipeline secret variables
                           4. kubectl apply deploy/kubernetes/app.yaml  (service connection 126kubernate)
                           5. kubectl rollout status  (run fails if the pod never becomes Ready)
```

---

## 4. What is already prepared (branch `react-spa`, not pushed)

### 4.1 Server changes (commit `107e4359`)

All are opt-in settings; with none of them set, Vercel and local runs behave exactly as before.
Covered by `tests/trust-proxy.test.js`.

| Setting / change | Why |
|---|---|
| `TRUST_PROXY` (hop count or subnets) | Behind the ingress every request would otherwise come from the ingress pod's IP: one student hitting the Ask-AI rate limit or the login lockout would block everyone. With it, client IP and HTTPS come from `X-Forwarded-*` |
| `SITE_INDEXING=allow` | Outside Vercel production every page is served `noindex`. The public production host must be indexable |
| `APP_VERSION` | Installed apps poll `/api/pwa/version` to detect a new release. Off Vercel the server hashed the whole file tree on every request; now it returns the commit id baked into the image |
| SIGTERM/SIGINT handling | Kubernetes stops pods with SIGTERM; the server now finishes open requests and closes the SQL pool (max 10 s) |

### 4.2 Deployment files (commit `4626c35b`)

| File | Content |
|---|---|
| `Dockerfile` | `node:22-alpine`, `npm ci --omit=dev` (pages are prebuilt), service worker cache stamped with the commit, runs as user `node`, port 8080 |
| `.dockerignore` | Same exclusions as `.vercelignore`; `.env*`, `data/`, `database-backup/`, spreadsheets never enter the image |
| `docker/certs/` | Drop-in for extra CA certificates (MIU internal CA, HTTPS-inspecting proxy). Trusted by npm at build and by the app at runtime (SQL TLS, Google, OneSignal...) |
| `deploy/kubernetes/app.yaml` | Namespace, PVC, Deployment (1 replica, `Recreate`, probes, 256 Mi/50m request, 1 Gi/1 CPU limit), Service, Ingress (20 MB uploads, 120 s timeouts, TLS) |
| `azure-pipelines.yml` | Manual runs; build/push, settings Secret from secret variables (fails on missing required ones, values never logged), apply, wait for rollout |
| `deploy/kubernetes/README.md` | Short operator runbook |

### 4.3 SQL Server in the pipeline (commit `d63e19cf`), done

Pipeline variable `databaseProvider` (default `sqlserver`) selects the `SQLSERVER_*` or
`AZURE_SQL_*` secret variables and writes `DATABASE_PROVIDER` to match.

### 4.4 Certificate stopgap (commit `2615e292`), done

DBSRV01 presents only SQL Server's self-signed certificate, which the app refuses in production.
Until the DBA installs an MIU-CA certificate (needs a scheduled restart that affects MIUSIS), the
opt-in setting `SQLSERVER_ACCEPT_UNVERIFIED_CERTIFICATE=true` lets production connect: still
encrypted, but the server identity is not checked; a warning is logged at every start. The pipeline
writes it while `sqlAcceptUnverifiedCertificate=true` (current default). Azure SQL is unaffected.
Tested against `10.0.0.211` in production mode: refused without the switch, connected with it.
**Remove it** (set the variable to `false`) once the certificate is installed.

### 4.5 Local image test (2026-12-08), done

Image built on Docker Desktop (441 MB; no `.env*`, `data/` or `database-backup/` inside; runs as
uid 1000) and run in production mode against `MIU_Activities` on DBSRV01 with the app login:
"SQL Server connected; validated data loaded"; `/api/pwa/version` returns the commit; home page,
12 pages, `/api/clubs` (23 clubs), university content, manifest, `assetlinks.json` and `sw.js` all
200; no errors in the log. The app additionally requires `SQLSERVER_CUTOVER_APPROVED=true` in
production (pipeline variable `sqlCutoverApproved`). For the local build only, the Kaspersky CA of
the developer PC was placed in `docker/certs/` and removed afterwards (not committed).

### 4.6 Still to do

1. ~~Pipeline SQL Server names~~ (4.3, done).
2. **Runtime role script for SQL Server.** A SQL Server version of
   `scripts/azuresql-restrict-runtime.cjs` (same grants, see 6.4). The grants were applied by hand
   on DBSRV01; a repo script is still useful for re-creating them.
3. **Read-only restore check against a remote server.** A variant of
   `database-backup/verify-restore.cjs` that compares an existing database with
   `backup.verification.json` without creating or dropping anything (the current script only
   targets a local server and creates a throw-away database).
   (A one-off version was used for the DBSRV01 restore; it is not in the repo yet.)
4. ~~Image test~~ (4.5, done).

---

## 5. Phase A: Deployment

### 5.1 Responsibilities

| Task | Owner |
|---|---|
| Public domain, public TLS certificate, firewall forward to `10.0.0.126:443` | IT / network |
| Internal DNS `miu-activities.miu-net.local` → `10.0.0.126` (staging) | IT |
| Outbound access from the cluster (list in 5.4) | IT / network |
| Cluster checks (capacity, storage class, namespace rights) | Cluster admin |
| DevOps project, repo, pipeline, secret variables | Developer + DevOps admin |
| Google Cloud Console, OneSignal, Android app updates | Project owner |
| Code, image test, pipeline, verification | Developer |

### 5.2 Cluster prerequisites

1. **Capacity.** The node's CPU is almost fully reserved by existing workloads.
   `kubectl describe node | grep -A8 "Allocated resources"`: need about 256 Mi memory free
   (pod uses 150-400 Mi in practice; limit 1 Gi).
2. **Default StorageClass** for the PVC: `kubectl get storageclass` shows one marked `(default)`
   (`microk8s enable hostpath-storage` otherwise). Note: hostpath storage lives on the node's disk;
   it only holds view counters, not business data.
3. **Namespace rights.** `126kubernate` may create namespace `miu-activities`, or an admin runs
   `kubectl create namespace miu-activities` once.
4. **Registry** `10.0.0.126:32000` reachable from the build agent (already used by SIS remotes).

### 5.3 Domain and TLS

The site must be reachable **from the internet with a publicly trusted certificate**. Students
use phones outside the MIU network, and:

- Phones do not trust the MIU internal CA (`testsecret-tls`): the browser shows a warning, the
  installable app (PWA) and push notifications refuse to work.
- Google sign-in does not accept `.local` origins.

| Environment | Host | TLS secret `miu-activities-tls` from |
|---|---|---|
| Staging | `miu-activities.miu-net.local` (internal) | Copy of `testsecret-tls` from `mainsis` (internal CA) |
| Production | e.g. `activities.miuegypt.edu.eg` (IT decides) | Public certificate (CA or Let's Encrypt) issued by IT |

Staging limits: Google sign-in and push do not work on the internal host; pages, admin/club
logins and data checks do.

Create the production secret:

```bash
kubectl create secret tls miu-activities-tls -n miu-activities --cert=fullchain.pem --key=privkey.pem
```

Proxy hops: the pipeline variable `trustProxy` is `1` (ingress only). If IT puts an HTTP reverse
proxy or load balancer in front of the ingress, set it to `2`. A TCP/NAT forward does not count.

### 5.4 Outbound network access from the cluster

| Destination | Port | For |
|---|---|---|
| MIU SQL Server (`MIU_Activities`) | 1433 | Database |
| MIUSIS SQL Server (Phase C) | 1433 | Student lookup |
| `accounts.google.com`, `oauth2.googleapis.com`, `www.googleapis.com` | 443 | Google sign-in token checks |
| `api.cloudinary.com`, `res.cloudinary.com` | 443 | Media uploads |
| `onesignal.com`, `api.onesignal.com` | 443 | Push notifications |
| SMTP server | 465/587 | E-mail |
| `api.openai.com` (only if Ask AI is on) | 443 | Help assistant |

If outbound HTTPS is inspected by a proxy, its root CA goes into `docker/certs/*.crt` (the
developer machine's npm already fails with `SELF_SIGNED_CERT_IN_CHAIN` on this network).

### 5.5 Azure DevOps

1. Project **MIU-Activities** on `http://devops-srv/DefaultCollection`, one Git repo. The code is
   imported from GitHub (`react-spa`); DevOps becomes the deploy source. GitHub `main` must no
   longer be pushed once Vercel is retired, or stop the Vercel git integration.
2. Share the existing `126kubernate` service connection with the project (do not create a new one).
3. Create the pipeline from `azure-pipelines.yml` and an environment named `MIU-Activities`
   (add an approval check on it for production runs).
4. Secret variables (Edit > Variables > *Keep this value secret*). Values come from Vercel
   (Settings > Environment Variables) and the DBA; they are never written in git or chat.

| Variable | Required | Notes |
|---|---|---|
| `SQLSERVER_HOST`, `SQLSERVER_PORT`, `SQLSERVER_DATABASE`, `SQLSERVER_USER`, `SQLSERVER_PASSWORD` | yes (Phase B) | Runtime login, see 6.4 |
| `ADMIN_SESSION_SECRET` | yes | **Same value as Vercel**, or every admin/club session is signed out |
| `GOOGLE_CLIENT_ID` | yes | Same client; add the new origins (5.7) |
| `LOGIN_ATTEMPT_SECRET`, `VISITOR_TRACKING_SECRET`, `SPEAKER_INVITE_SECRET` | yes in practice | Same values as Vercel, so existing invite links and lockouts stay valid |
| `CLOUDINARY_URL` (or `CLOUDINARY_CLOUD_NAME` / `_API_KEY` / `_API_SECRET`) | yes in practice | Uploads |
| `ONESIGNAL_APP_ID`, `ONESIGNAL_REST_API_KEY` | for push | See 5.7 |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE`, `EMAIL_FROM`, `POST_EVENT_REPORTS_FROM` | for e-mail | |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | optional | Environment admin account |
| `OPENAI_API_KEY`, `OPENAI_MODEL`, `ASK_AI_DAILY_LIMIT` | optional | Ask AI |

Plain variables (per run): `appHost`, `tlsSecretName`, `trustProxy`, `siteIndexing`
(`allow` only for production), `databaseProvider`.

Set by the manifest, not by hand: `NODE_ENV=production`, `PORT=8080`,
`LOCAL_DATA_DIRECTORY=/app/state`, `APP_BASE_URL` and `ONESIGNAL_SITE_URL` = `https://<appHost>`.

### 5.6 Deploy and verify (staging, then production)

```bash
kubectl get pods -n miu-activities                                   # Running, READY 1/1
kubectl logs -n miu-activities deploy/miu-activities --tail=100      # "Server running", no "SQL connection check"
curl https://<host>/api/pwa/version                                  # {"version":"<commit sha>"}
curl -I https://<host>/                                              # 200, real certificate (not "Fake Certificate")
curl -I https://<host>/robots.txt                                    # staging: Disallow; production: no X-Robots-Tag
```

Functional checklist (production host):

- [ ] Home page, clubs, events, feed load with real data
- [ ] Student Google sign-in, My Forms, apply to a club, register for an event
- [ ] Admin login, club login, each dashboard (president, committee head, supervisor, dean, PR, security office)
- [ ] Image upload (Cloudinary), Excel export, attendance QR / circle pass
- [ ] Workflow e-mail received; push notification received
- [ ] `kubectl rollout restart` → pod back to Ready, view counters kept (PVC)

### 5.7 Changing the domain: what breaks and how to handle it

Moving from `miu-activities.vercel.app` to a new domain affects everything bound to the old origin:

| Item | Effect | Action |
|---|---|---|
| Google sign-in | Refused on the new origin | Google Cloud Console > Credentials > OAuth client: add `https://<new>` to Authorized JavaScript origins and `https://<new>/api/student-auth/google/redirect` to redirect URIs, before go-live |
| OneSignal push | Subscriptions belong to the old origin; existing subscribers stop receiving | Change the OneSignal site URL to the new domain; users re-allow notifications on first visit (the site already prompts). Announce it |
| Installed PWAs | Stay pinned to the old domain | Keep the old domain redirecting to the new one (6 months); users reinstall from the new domain |
| Android app `com.miu.activities` | Opens the old domain; Digital Asset Links only verifies that origin | Publish an app update pointing at the new domain; serve `/.well-known/assetlinks.json` on it (already served by the app); keep the redirect until most users updated |
| Old links (shared posts, speaker invites, e-mails) | Point to `vercel.app` | Redirect old domain → new domain, path preserved |
| Search engines | Old domain indexed | Permanent (308) redirect + `SITE_INDEXING=allow` on the new host |

Redirect on Vercel after cut-over: replace the project's `vercel.json` with a single redirect
rule (`/(.*)` → `https://<new>/$1`, permanent) on a separate branch/project; no database needed.

---

## 6. Phase B: Database transfer

### 6.1 Principles

- A **new, dedicated database** `MIU_Activities`. Never merged into MIUSIS or any other database.
- Restore the existing **verified backup**; nothing is re-typed or transformed.
- Verify table by table against the backup's own evidence (row count + SHA-256).
- Least privilege: the app's runtime login cannot change the schema or delete audit records.
- Encrypted, certificate-verified connection (the app refuses anything else in production).

### 6.2 SQL Server requirements

| Requirement | Why |
|---|---|
| SQL Server **2017 or newer** (Standard, Enterprise or Express) | JSON functions (`OPENJSON`, `JSON_MODIFY`), `STRING_AGG` in migrations |
| Database compatibility level **≥ 130** | `OPENJSON` |
| Size | Data ≈ 30 MB today; allow 1 GB + growth; Express (10 GB limit) is enough for years |
| TLS certificate trusted by the pod, matching the hostname the app uses | Verified TLS is enforced in production. Use a certificate from the MIU internal CA; put that CA in `docker/certs/`. **DBSRV01 today: self-signed only, stopgap in 4.4** |
| TCP 1433 reachable from `10.0.0.126` | Pod → database |
| Full recovery model + scheduled backups (full daily, log every 15-60 min) | Production data |

Column collations are explicit in the backup (`Latin1_General_100_BIN2` for keys,
`SQL_Latin1_General_CP1_CI_AS` for payloads), so the server's default collation does not matter.

### 6.3 Create the database and logins (DBA)

```sql
-- 1. Database
CREATE DATABASE [MIU_Activities];
ALTER DATABASE [MIU_Activities] SET RECOVERY FULL;
ALTER DATABASE [MIU_Activities] SET COMPATIBILITY_LEVEL = 150;   -- 140+ is fine

-- 2. Operations login: restore and future migrations (db_owner of this database only)
CREATE LOGIN [miu_activities_ops] WITH PASSWORD = '<strong password>', CHECK_POLICY = ON;
USE [MIU_Activities];
CREATE USER [miu_activities_ops] FOR LOGIN [miu_activities_ops];
ALTER ROLE db_owner ADD MEMBER [miu_activities_ops];

-- 3. Runtime login: used by the pod (permissions granted after the restore, see 6.4)
CREATE LOGIN [miu_activities_app] WITH PASSWORD = '<strong password>', CHECK_POLICY = ON;
CREATE USER [miu_activities_app] FOR LOGIN [miu_activities_app];
```

Passwords go to the developer through a secure channel and straight into the pipeline's secret
variables / local `.env` (never into git, tickets or chat).

### 6.4 Runtime permissions

Same model as Azure today (`scripts/azuresql-restrict-runtime.cjs`, role `miu_runtime_v1`):

```sql
USE [MIU_Activities];
CREATE ROLE [miu_runtime_v1];
ALTER ROLE [miu_runtime_v1] ADD MEMBER [miu_activities_app];
-- For every application table (generated from the catalog by the SQL Server version of the script):
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::[dbo].[<Table>] TO [miu_runtime_v1];
-- Audit log: append-only
GRANT SELECT, INSERT ON OBJECT::[dbo].[AuditLog] TO [miu_runtime_v1];
-- Platform state: read-only
GRANT SELECT ON OBJECT::[dbo].[PlatformDatabaseState] TO [miu_runtime_v1];
GRANT SELECT ON OBJECT::[dbo].[PlatformPublicRevision] TO [miu_runtime_v1];
-- No CREATE/ALTER/DROP, no db_owner.
```

The script verifies afterwards that the runtime login cannot `UPDATE`/`DELETE` `AuditLog` and has
no `CREATE TABLE` right.

### 6.5 Transfer procedure

> **Status 2026-12-08: steps 3-7 done on DBSRV01 (10.0.0.211)**, run by the developer (sysadmin,
> Windows login) rather than the DBA:
> - Server: DBSRV01 / `dbsrvp1`, SQL Server 2017 Enterprise 14.0.1000 (RTM, unpatched), mixed-mode auth.
> - Database `MIU_Activities`: data `D:SQLDBs FileMIU_Activities.mdf` (256 MB, +64 MB), log
>   `D:SQLDBs LogMIU_Activities_log.ldf` (128 MB); compatibility 140, FULL recovery, CHECKSUM.
> - Restore: backup file hash matched the evidence; `sqlcmd -E -C -b -I -d MIU_Activities -i backup.sql`, exit 0.
> - Verification: 43 tables, 12,752 rows, every table's SHA-256 matches; 0 untrusted constraints,
>   4 enabled triggers, platform state validated.
> - Logins: `miu_activities_ops` (db_owner) and `miu_activities_app` (role `miu_runtime_v1`, 39
>   catalog tables, AuditLog insert-only); checked: no sysadmin/db_owner/CONTROL/CREATE TABLE, no
>   other user database. Credentials only in the git-ignored `.env.dbsrv211`.
> - Open: step 8 (`sql:validate`), step 9 (**not yet in the DBA backup jobs**), step 10.

| Step | Who | Action | Check |
|---|---|---|---|
| 1 | Dev | **Dry run locally**: `verify-restore.cjs` restores `backup.sql` into a throw-away database on the local SQL Server and compares every table with `backup.verification.json`, then checks all constraints are enabled and trusted | Script ends without error |
| 2 | Dev | Test the Docker image locally against the local restored database (`DATABASE_PROVIDER=sqlserver`) | Pages and dashboards work |
| 3 | DBA | Create database and logins (6.3) | Ops login connects |
| 4 | Dev + DBA | Copy `backup.sql` to a protected folder on the SQL Server host (internal network, SMB with ACL to the DBA/dev only) | SHA-256 of the copy = original |
| 5 | DBA/Dev | Restore with the ops login: `sqlcmd -S <SQL_HOST> -d MIU_Activities -U miu_activities_ops -i backup.sql -b -I` (one transaction: all or nothing; refuses a non-empty database) | Exit code 0 |
| 6 | Dev | Read-only verification against `backup.verification.json` (new variant, 4.3 #3): 43 tables, 12,752 rows, per-table SHA-256, constraints trusted | All match |
| 7 | Dev | Apply runtime permissions (6.4) and run its self-check | Pass |
| 8 | Dev | `npm run sql:validate` (schema/migration state) with `DATABASE_PROVIDER=sqlserver` against the new database | Pass |
| 9 | DBA | Delete the copied `backup.sql` from the server; take the first full backup of `MIU_Activities` | Backup job green |
| 10 | Dev | Staging deploy pointed at `MIU_Activities`; checklist 5.6 | Pass |

Rollback for this phase: drop and recreate the empty database and repeat from step 5. The source
backup file and Azure (paused, untouched) remain intact.

### 6.6 Data written between snapshot and go-live

- Azure has been paused since ~12:00 UTC on 2026-12-07; the snapshot is from 11:50 UTC. Any write
  in those 10 minutes is the only possible gap.
- **Check before go-live** (only if Azure is resumed, e.g. temporarily on paid compute): compare
  per-table counts / `updatedAt > '2026-12-07T11:50:57Z'` on Azure; if anything is newer, take a
  fresh snapshot with `database-backup/refresh-backup.cjs` and repeat 6.5 from step 3 on an empty
  database.
- If Azure is resumed before the cut-over and the site keeps taking writes there, a **write freeze**
  is needed at cut-over: maintenance notice → final snapshot → restore → switch DNS (≈ 30-60 min).

### 6.7 After the transfer

- **Backups**: SQL Server native backups of `MIU_Activities` replace the hourly Azure export.
  Disable the Windows scheduled task created by `install-backup-schedule.ps1` (it only fails now),
  or point it at the new database for an extra logical copy.
- **Migrations**: the pipeline applies them with the ops login before the new version starts, after
  a backup (`changed database script/deploy-database.cjs`). The runtime login never changes tables.
- **Azure**: keep paused/untouched for 30 days as a fallback copy, then export a final `.bacpac`
  to MIU storage and delete the Azure database (stops any future charges).

---

## 7. Cut-over runbook (Phases A + B go-live)

| T | Step |
|---|---|
| T-7 days | Domain, certificate, DNS, firewall, outbound rules ready; DevOps project and secrets set; Google origins added; Android update submitted |
| T-3 days | Database restored and verified (6.5); staging deploy passes 5.6 |
| T-1 day | Production pipeline run on the production host (`siteIndexing=allow`), smoke test by IP/hosts-file override; announce the new address |
| T-0 | Public DNS live → smoke test → Vercel switched to redirect-only (5.7) → OneSignal site URL updated |
| T+1 day | Watch logs, error rate, sign-ins, e-mails, push; fix forward or roll back |
| T+30 days | Azure database exported and deleted; Vercel redirect kept for 6 months |

### Rollback

| Problem | Action |
|---|---|
| Bad release on Kubernetes | `kubectl rollout undo deployment/miu-activities -n miu-activities` (or rerun the pipeline at the previous commit) |
| Cluster or network unusable | Point DNS back / remove the Vercel redirect. Note: Vercel only works again if Azure is resumed and holds current data, so after go-live the real fallback is restoring the newest `MIU_Activities` backup elsewhere |
| Database problem | Restore the latest native backup of `MIU_Activities` (point-in-time with log backups) |

---

## 8. Phase C: MIUSIS integration

### 8.1 Today vs target

| Field | Today (self-declared) | With MIUSIS |
|---|---|---|
| Identity | Google account `@miuegypt.edu.eg` | Same |
| MIU ID | Derived from the e-mail (`2512345@…` → `2025/12345`) | Confirmed by MIUSIS |
| Name | Typed by the student | Official name |
| Faculty / major | Chosen by the student | Official faculty / major |
| Phone | Typed by the student | Stays student-provided (not shared from SIS) |
| Student status | Not checked | Enrolled / graduated / withdrawn |

Where these fields are stored in the app: `StudentAccount` (name, universityId, major, phone),
copied into `Application`, `AttendanceRecord`, `EventRegistration` and club member rosters
(`Club._payload.memberRoster`). Typing mistakes and outdated majors spread into all of them.

### 8.2 Principles

1. **MIUSIS is the source of truth for identity fields; MIU Activities owns everything else**
   (clubs, events, attendance, applications, workflows).
2. **Read-only.** The app never writes to MIUSIS.
3. **Narrow.** One view with only the fields listed in 8.3; no grades, finance, addresses or
   national IDs.
4. **No bulk copy.** The app looks up one student at a time (sign-in, form submit) and stores the
   few fields it already stores today. It does not mirror MIUSIS tables.
5. **Loose coupling.** If MIUSIS is slow or down, the app keeps working with today's behaviour
   (self-declared fields), and retries later.
6. **Separate databases and logins.** No cross-database queries, synonyms or linked servers from
   `MIU_Activities` into MIUSIS.

### 8.3 Contract: view in MIUSIS (SIS DBA creates it)

Exact source tables are decided by the SIS team; the app depends only on this shape:

```sql
-- In the MIUSIS database. Names are a proposal.
CREATE VIEW [activities].[vw_Student] AS
SELECT
  LOWER(s.<UniversityEmail>)     AS Email,           -- nvarchar(254), unique
  s.<StudentCode>                AS UniversityId,    -- e.g. '2025/12345' (or raw code; app normalises)
  s.<FullNameEnglish>            AS NameEn,
  s.<FullNameArabic>             AS NameAr,
  f.<FacultyName>                AS Faculty,
  m.<MajorName>                  AS Major,
  s.<AcademicStatus>             AS Status,          -- 'Enrolled', 'Graduated', 'Withdrawn', ...
  s.<LastModified>               AS UpdatedAt
FROM ...;

CREATE LOGIN [miu_activities_sis_reader] WITH PASSWORD = '<strong password>';
CREATE USER  [miu_activities_sis_reader] FOR LOGIN [miu_activities_sis_reader];
GRANT SELECT ON [activities].[vw_Student] TO [miu_activities_sis_reader];
-- nothing else: no table access, no other schemas
```

Performance: lookups are by `Email` (one row); the underlying column needs an index. Expected
load: a few thousand lookups per day.

Alternative if the SIS team prefers no direct SQL access: a small read-only HTTP endpoint on an
existing SIS backend (`GET /api/students/by-email/{email}` with a service credential), same fields.
The app side is identical apart from the transport.

### 8.4 App changes (Phase C release)

| Part | Change |
|---|---|
| Settings | `MIUSIS_ENABLED`, `MIUSIS_SQL_HOST`, `MIUSIS_SQL_PORT`, `MIUSIS_SQL_DATABASE`, `MIUSIS_SQL_USER`, `MIUSIS_SQL_PASSWORD` (secret variables); same TLS rules |
| `services/miusis-students.js` | Separate small connection pool (max 2), 3 s timeout, `lookupByEmail(email)` returning the 8.3 fields, normalised MIU ID; 1-hour in-memory cache; circuit breaker when MIUSIS fails |
| Google sign-in (students) | After Google verifies the e-mail: look up MIUSIS; if found, update `StudentAccount` name / universityId / major / faculty and mark `source: "miusis"`; if status is not enrolled, apply the policy chosen by the owner (block, or allow with a flag) |
| Forms (club application, event registration, attendance self check-in) | Pre-fill from the account; MIUSIS-confirmed fields are read-only; phone and motivation stay editable |
| Staff screens | Small "verified by MIUSIS" mark next to student names |
| Fallback | MIUSIS unavailable → today's behaviour, field marked `source: "self"`, re-checked on next sign-in |
| Tests | Unit tests for the service (mock pool), Vitest for the forms (verified vs self-declared), node tests for sign-in policy |

This changes what users see, so per `AGENTS.md` it is a separate, owner-approved release with its
own tests, after the infrastructure move is stable.

### 8.5 One-time reconciliation of existing data

After the lookup works, a read-only report compares the restored data with MIUSIS:

| Check | Example |
|---|---|
| E-mail not found in MIUSIS | Non-student or alumni accounts |
| MIU ID differs | Typed ID ≠ official ID |
| Name differs | Spelling, missing parts |
| Major / faculty differs | Changed major |
| Status not enrolled | Graduated students still on club rosters |

Output: an Excel file for the student activities office (kept out of git, like other member
spreadsheets). Corrections are applied only after the owner approves them, by a reviewed script
(with a database backup first), and logged in `AuditLog`.

### 8.6 Privacy and access

- The reader login sees one view; its password lives only in the pipeline secret variables.
- Only fields the app already stores are kept; MIUSIS values are not logged.
- Access to MIUSIS data through the app follows the app's existing role checks (a club head sees
  only their club's members, as today).
- Data protection review by the university before Phase C goes live.

---

## 9. Operations after go-live

| Topic | How |
|---|---|
| Deploy a new version | Commit → `npm run build:react` (built files are committed) → all checks in `AGENTS.md` → push to the DevOps repo → run the pipeline |
| Logs | `kubectl logs -n miu-activities deploy/miu-activities` (stdout); add to central logging if available |
| Health | `GET /api/pwa/version` (used by the probes); the pod restarts itself after 2 minutes unresponsive |
| Scaling | Stay at **1 replica**: background workflow jobs and in-memory rate limits are not safe to run twice. Scale up (limits) rather than out |
| Secrets rotation | Change the pipeline secret variable → rerun the pipeline (Secret replaced, pod restarted) |
| DB migrations | By hand with the ops login, after a backup (6.7) |
| Certificates | Public certificate renewal by IT; update `miu-activities-tls` before expiry |
| Backups | Native SQL Server backups; restore test once per term with the verification script |

---

## 10. Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| No public domain/certificate available | Medium | Google sign-in, push, PWA unusable for students | Settle with IT first; it blocks go-live |
| Node `10.0.0.126` out of CPU/memory | Medium | Pod stays Pending | Small requests; check capacity before; ask for node resources |
| HTTPS inspection on cluster egress | Medium | Google / Cloudinary / OneSignal calls fail | Add the proxy CA to `docker/certs/`, or exempt the pod's traffic |
| SQL Server certificate not trusted | Medium | App refuses the DB connection | Internal-CA certificate matching the hostname; CA in `docker/certs/` |
| Push subscribers lost with the domain change | High | Users miss notifications until they re-allow | Announce; in-app prompt; keep the old-domain redirect |
| Android app opens the old domain | High | App shows a URL bar or old site | App update before cut-over; redirect |
| Single node, single replica | Low-Med | Downtime during node maintenance | Accepted for now; announce maintenance windows |
| Personal data exposure during transfer | Low | Privacy breach | Internal network only, restricted folder, delete copy after restore |
| MIUSIS view slow or down (Phase C) | Low | Slower sign-in | 3 s timeout, cache, fallback to self-declared |

---

## 11. Open questions

1. Public domain name, who issues the certificate, and is there a reverse proxy in front (`trustProxy` 1 or 2)?
2. ~~Which SQL Server~~ DBSRV01 (10.0.0.211). Still open: who is the DBA, when can the MIU-CA certificate be installed (restart window), and which hostname will it carry?
3. Is HTTPS inspected on the build agent or cluster egress? On developer PCs it is Kaspersky Endpoint
   Security (its CA re-signs every site), not a network proxy. If the agent has it too, its root CA goes
   in `docker/certs/`.
4. Is Azure to be resumed on paid compute before the cut-over (affects 6.6), or left paused?
5. Who publishes the Android app update, and when?
6. Phase C: who on the SIS team defines `vw_Student`; is direct SQL access allowed or must it be an HTTP endpoint; what is the policy for non-enrolled students (block or flag)?
7. The requests to IT/DBA are collected in `docs/it-request-miu-activities.md`.

---

## Appendix A: Environment variables

| Name | Set by | Purpose |
|---|---|---|
| `NODE_ENV=production` | manifest | Production rules (HTTPS cookies, verified SQL TLS) |
| `PORT=8080` | manifest | Listen port |
| `LOCAL_DATA_DIRECTORY=/app/state` | manifest | View counters on the PVC |
| `TRUST_PROXY` | pipeline (`trustProxy`) | Proxy hops in front of the app |
| `SITE_INDEXING` | pipeline (`siteIndexing`) | `allow` on the production host only |
| `APP_BASE_URL`, `ONESIGNAL_SITE_URL` | manifest (`https://<appHost>`) | Links in e-mails, push |
| `APP_VERSION` | image build (commit) | Release marker for installed apps |
| `DATABASE_PROVIDER` | pipeline | `sqlserver` (MIU) or `azuresql` |
| `SQLSERVER_*` / `AZURE_SQL_*` | secret variables | Database connection |
| `ADMIN_SESSION_SECRET`, `LOGIN_ATTEMPT_SECRET`, `VISITOR_TRACKING_SECRET`, `SPEAKER_INVITE_SECRET` | secret variables | Signing keys (keep Vercel's values) |
| `GOOGLE_CLIENT_ID` | secret variable | Google sign-in |
| `CLOUDINARY_*`, `ONESIGNAL_*`, `SMTP_*`, `EMAIL_FROM`, `POST_EVENT_REPORTS_FROM`, `OPENAI_*`, `ASK_AI_DAILY_LIMIT`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | secret variables | Integrations |
| `GRADUATES_SYNC_KEY`, or `GRADUATES_SOURCE_*`, or `GRADUATES_SQL_*` | secret variables | The university's system reports graduates, or this site reads them (`docs/graduates-sync.md`) |
| `MIUSIS_*` | secret variables (Phase C) | Student lookup |

## Appendix B: Useful commands

```bash
# Pod state, logs, events
kubectl get pods,svc,ingress,pvc -n miu-activities
kubectl logs -n miu-activities deploy/miu-activities --tail=200
kubectl describe pod -n miu-activities -l app=miu-activities | tail -30

# Restart / roll back
kubectl rollout restart deployment/miu-activities -n miu-activities
kubectl rollout undo deployment/miu-activities -n miu-activities

# Served certificate
echo | openssl s_client -connect <host>:443 -servername <host> 2>/dev/null | openssl x509 -noout -subject -issuer -dates

# Local image test (Docker Desktop), against a local SQL Server
docker build --build-arg APP_VERSION=local -t miu-activities:local .
docker run --rm -p 8080:8080 --env-file .env.k8s-test miu-activities:local
```
