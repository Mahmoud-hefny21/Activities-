# MIU Activities on Kubernetes

The site runs as one container (pages + API) in namespace `miu-activities` on the MicroK8s
cluster `10.0.0.126`, replacing Vercel. It is a standalone public site, not an SIS remote: no
MainSIS shell, no SisAuth keys. Users sign in with the site's own Google / admin / club logins.

| Piece | Value |
|---|---|
| Image | `10.0.0.126:32000/miu-activities:<BuildId>` (pulled as `localhost:32000/...`) |
| Manifests | `deploy/kubernetes/app.yaml` (Namespace, PVC, Deployment, Service, Ingress) |
| Settings | Secret `miu-activities-env`, written by the pipeline from its secret variables |
| Pipeline | `azure-pipelines.yml` (manual runs), service connection `126kubernate` |
| Container | Node 22, port 8080, non-root, one replica, `/app/state` on a 1 Gi volume |
| Database | Azure SQL (same database as Vercel today); our own SQL Server later |

## One-time setup

1. **Capacity.** The node's CPU is almost fully reserved. Check memory before the first deploy:
   `kubectl describe node | grep -A8 "Allocated resources"`. The pod asks for 256 Mi / 50m CPU.
2. **Storage.** The PVC uses the default StorageClass: `kubectl get storageclass` must list one
   marked `(default)` (MicroK8s: `microk8s enable hostpath-storage`).
3. **Service connection rights.** `126kubernate` must be allowed to create a namespace, or an
   admin creates it once: `kubectl create namespace miu-activities`.
4. **DevOps.** A project/repo for this code on `devops-srv`, the `126kubernate` connection shared
   to it, and a pipeline from `azure-pipelines.yml` with the secret variables listed in its header
   (copy the values from Vercel > Settings > Environment Variables; never commit them).
5. **TLS secret** in the namespace, named `miu-activities-tls`:
   - Staging (`miu-activities.miu-net.local`): copy the internal cert from `mainsis`:
     `kubectl get secret testsecret-tls -n mainsis -o yaml | sed 's/namespace: mainsis/namespace: miu-activities/; s/name: testsecret-tls/name: miu-activities-tls/' | grep -v -E 'resourceVersion|uid|creationTimestamp' | kubectl apply -f -`
   - Production: the public certificate and key IT issues for the public domain:
     `kubectl create secret tls miu-activities-tls -n miu-activities --cert=fullchain.pem --key=privkey.pem`
6. **DNS.** Internal A record `miu-activities.miu-net.local -> 10.0.0.126`. For production, a
   public DNS name pointing at the university's public IP, forwarded (443) to `10.0.0.126`.
   If a load balancer/reverse proxy sits in front of the ingress, run the pipeline with
   `trustProxy=2` so client addresses (rate limits, login lockout) stay correct.
7. **Outbound access** from the cluster to: Azure SQL (`*.database.windows.net:1433`),
   `accounts.google.com`, `oauth2.googleapis.com`, `api.cloudinary.com`, `onesignal.com`, the SMTP
   server, and `api.openai.com` if Ask AI is on. If HTTPS is inspected by a proxy, put its root CA
   in `docker/certs/` (see the README there).
8. **Azure SQL firewall.** Allow the university's outbound public IP (Azure portal > SQL server >
   Networking). Without it the pod starts but every data request fails.

## Database

Now: the pod uses the **same Azure SQL database** as Vercel (`DATABASE_PROVIDER=azuresql`), so
Vercel and Kubernetes can run side by side during the switch and rolling back is instant.
Migrations are applied by hand, never by the pipeline. Before go-live, confirm migrations 014-016
are on Azure; 017 deletes data (student age) and runs only after a fresh backup.

Later (separate cutover, needs the owner's OK): move to our own SQL Server.
1. Create database + login on the internal SQL Server; restore a copy of Azure (bacpac).
2. Apply/validate the migrations (`npm run sql:validate` against it).
3. Short write freeze: final copy, then switch the pipeline variables to `DATABASE_PROVIDER=sqlserver`
   with `SQLSERVER_HOST/PORT/DATABASE/USER/PASSWORD` (TLS must verify: `SQLSERVER_ENCRYPT=true`,
   `SQLSERVER_TRUST_SERVER_CERTIFICATE=false` in production).
   The pipeline's settings step currently writes the Azure names; extend it for `SQLSERVER_*` then.

## Deploy and check

Run the pipeline (staging host first). Then:

```
kubectl get pods -n miu-activities
kubectl logs -n miu-activities deploy/miu-activities --tail=100     # "Server running", no SQL errors
curl https://<host>/api/pwa/version                                  # {"version":"<commit>"}
curl -I https://<host>/                                              # 200, no "Fake Certificate"
```

Then in a browser: home page, Google sign-in (needs the host in Google Cloud Console >
Credentials > Authorized JavaScript origins and redirect URI `https://<host>/api/student-auth/google/redirect`),
a club dashboard, an admin login, an image upload, a push notification (OneSignal site URL = host).

## Go-live

1. Production host, its TLS secret, `siteIndexing=allow`, Google origins and OneSignal updated.
2. Point users at the host; keep Vercel running a while as fallback (same database).
3. Rollback: `kubectl rollout undo deployment/miu-activities -n miu-activities`, or send users back
   to Vercel.
