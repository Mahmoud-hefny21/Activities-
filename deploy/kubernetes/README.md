# MIU Activities on Kubernetes

The site runs as one container (pages + API) in namespace `mainsis` (next to the SIS modules) on the MicroK8s
cluster `10.0.0.126`, replacing Vercel. It is a standalone public site, not an SIS remote: no
MainSIS shell, no SisAuth keys. Users sign in with the site's own Google / admin / club logins.

| Piece | Value |
|---|---|
| Image | `10.0.0.126:32000/miu-activities:<BuildId>` (pulled as `localhost:32000/...`) |
| Manifests | `deploy/kubernetes/app.yaml` (Deployment, Service port **5037**, Ingress class `nginx`) |
| Settings | Secret `miu-activities-env`, written by the pipeline from its secret variables |
| Pipeline | `azure-pipelines.yml`, kept in Azure DevOps only (manual runs), service connection `126kubernate` |
| Container | Node 22, port 8080, non-root, one replica, `/app/state` in an emptyDir (reset on redeploy, like /tmp on Vercel) |
| Database | Our SQL Server: `MIU_Activities` on `10.0.0.211` (pipeline variable `databaseProvider=sqlserver`) |

## One-time setup

1. **Capacity.** The node's CPU is almost fully reserved. Check memory before the first deploy:
   `kubectl describe node | grep -A8 "Allocated resources"`. The pod asks for 256 Mi / 50m CPU.
2. **Service port.** 5037 (next free after drafting 5035/5036, checked 2026-12-08). Before taking
   another one, check every remote's pipeline and `kubectl get svc -n mainsis`. No externalIPs:
   the site is reached only through the HTTPS ingress.
3. **Namespace.** `mainsis`, where `126kubernate` already deploys. A namespace of its own later
   needs an admin (`kubectl create namespace miu-activities`) and a copy of the TLS secret.
4. **DevOps.** A project/repo for this code on `devops-srv`, the `126kubernate` connection shared
   to it, and a pipeline from `azure-pipelines.yml` with the secret variables listed in its header
   (copy the values from Vercel > Settings > Environment Variables; never commit them).
5. **Hosts and TLS secrets.** The Ingress serves two names for the same app:
   - Internal `appHost` (`miu-activities.miu-net.local`) with `tlsSecretName` = `testsecret-tls`,
     already in `mainsis`.
   - Public `publicHost` (`activities.miuegypt.edu.eg`, DNS in Cloudflare) with
     `publicTlsSecretName` = `miu-activities-public-tls`. E-mail and push links use this name.
     Create the secret once from the public (or Cloudflare Origin) certificate:
     `kubectl create secret tls miu-activities-public-tls -n mainsis --cert=cert.pem --key=key.pem`
     Until it exists, the ingress serves its default certificate for that name, which only works
     behind Cloudflare with SSL mode "Full" (not "Full (strict)").
6. **DNS.** Internal A record `miu-activities.miu-net.local -> 10.0.0.126` (not there yet; until
   then a hosts-file line `10.0.0.126 miu-activities.miu-net.local` on the testing PC). For production, a
   public DNS name pointing at the university's public IP, forwarded (443) to `10.0.0.126`.
   If a load balancer/reverse proxy sits in front of the ingress, run the pipeline with
   `trustProxy=2` so client addresses (rate limits, login lockout) stay correct.
7. **Outbound access** from the cluster to: the SQL Server (`10.0.0.211:1433`),
   `accounts.google.com`, `oauth2.googleapis.com`, `api.cloudinary.com`, `onesignal.com`, the SMTP
   server, and `api.openai.com` if Ask AI is on. If HTTPS is inspected (a proxy, or antivirus such as Kaspersky
   on the build agent), put its root CA
   in `docker/certs/` (see the README there).
8. **SQL Server certificate.** In production the app only connects over verified TLS. Today
   `10.0.0.211` presents a self-signed certificate, so the pod would refuse it. The DBA installs a
   certificate from the MIU CA for the name used in `SQLSERVER_HOST` (scheduled SQL restart,
   affects MIUSIS), and the MIU root CA goes in `docker/certs/`.
   **Until then (stopgap, current setting):** pipeline variable `sqlAcceptUnverifiedCertificate=true`
   writes `SQLSERVER_ACCEPT_UNVERIFIED_CERTIFICATE=true`: the connection stays encrypted but the
   server's identity is not checked, and the pod logs a WARNING at startup. Set it to `false`
   after the certificate is installed.

## Database

`MIU_Activities` on `10.0.0.211` (DBSRV01), restored from `database-backup/backup.sql` and
verified table by table against `backup.verification.json`. Two logins:
- `miu_activities_app`: the app's login (role `miu_runtime_v1`: read/write catalog tables,
  audit log insert-only, no schema rights). Goes in the pipeline as `SQLSERVER_USER/PASSWORD`.
- `miu_activities_ops`: `db_owner`, for the pipeline's "Update the database" step and checks by hand. Never given to the pod.

Pipeline secret variables: `SQLSERVER_HOST`, `SQLSERVER_DATABASE` (`MIU_Activities`),
`SQLSERVER_USER`, `SQLSERVER_PASSWORD`; optional `SQLSERVER_PORT` (default 1433). **For automatic
database updates:** `SQLSERVER_OPERATIONS_USER` and `SQLSERVER_OPERATIONS_PASSWORD` (the `miu_activities_ops` login). Before the new version
starts, the pipeline makes a backup and updates tables and data (`changed database script/deploy-database.cjs`). If that
fails, the run stops and the running site stays as it was. The build agent must reach the SQL Server (port 1433). The pipeline variable `sqlCutoverApproved=true` writes
`SQLSERVER_CUTOVER_APPROVED=true`; without it the app refuses to use the database in production. To use Azure instead, run with
`databaseProvider=azuresql` and the `AZURE_SQL_*` variables.

## Deploy and check

Run the pipeline (staging host first). Then:

```
kubectl get pods -n mainsis -l app=miu-activities
kubectl logs -n mainsis deploy/miu-activities --tail=100     # "Server running", no SQL errors
curl https://<host>/api/pwa/version                                  # {"version":"<commit>"}
curl -I https://<host>/                                              # 200, no "Fake Certificate"
```

Then in a browser: home page, Google sign-in (needs the host in Google Cloud Console >
Credentials > Authorized JavaScript origins and redirect URI `https://<host>/api/student-auth/google/redirect`),
a club dashboard, an admin login, an image upload, a push notification (OneSignal site URL = host).

## Go-live

1. Production host, its TLS secret, `siteIndexing=allow`, Google origins and OneSignal updated.
2. Point users at the host. Vercel is not a fallback: it cannot reach `10.0.0.211`, and its
   Azure database stops receiving changes once users move.
3. Rollback: `kubectl rollout undo deployment/miu-activities -n mainsis` (previous image,
   same database).
