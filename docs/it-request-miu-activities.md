# Request to IT: hosting MIU Activities on our infrastructure

**From:** Software Development
**Subject:** Move the MIU Activities site (student clubs and activities) from Vercel/Azure to our servers

## Background

MIU Activities is the public website and phone app for student clubs, events and activities
(students, club boards, staff). Until now it ran on Vercel with an Azure SQL database. We are moving it
in-house:

- **Database:** already done. `MIU_Activities` has been restored on **DBSRV01 (10.0.0.211)** and
  verified. It is a separate database with its own two SQL logins and has no access to MIUSIS.
- **Application:** one container in Kubernetes (MicroK8s **10.0.0.126**, namespace `miu-activities`),
  deployed through Azure DevOps Server (`devops-srv`) like the SIS modules.

Students use it on their own phones from outside the university, so unlike the SIS modules it
needs a **public address with a public certificate**.

---

## 1. Public domain and certificate (Network / Systems): needed for go-live

| Item | Request |
|---|---|
| Domain name | A public name for the site, e.g. `activities.miuegypt.edu.eg` (your choice; please confirm) |
| Public DNS | A record for that name → the university's public IP |
| Forwarding | TCP **443** (and 80, for the redirect to HTTPS) from the public IP → **10.0.0.126** (cluster ingress) |
| Certificate | A **public** TLS certificate for that name (Let's Encrypt or commercial), as `fullchain.pem` + private key. The internal MIU CA does not work: students' phones do not trust it. Please tell us the renewal owner and date. |
| Internal DNS | `miu-activities.miu-net.local` → **10.0.0.126**, for testing before go-live |
| Reverse proxy | If a firewall/load balancer/WAF sits in front and terminates or forwards HTTPS, please tell us how many proxy hops there are (we set it in the app so client IPs and login lockouts are correct). Upload size up to **20 MB** must be allowed. |

## 2. Outbound internet access from the cluster (Network / Firewall)

The pod on 10.0.0.126 must reach, over HTTPS (443) unless noted:

| Destination | Used for |
|---|---|
| `10.0.0.211:1433` | The database (internal) |
| `accounts.google.com`, `oauth2.googleapis.com`, `www.googleapis.com` | Google sign-in (token and key checks) |
| `drive.google.com` (and the `*.googleusercontent.com` it redirects to) | Club logos imported from Google Drive links |
| `api.cloudinary.com`, `res.cloudinary.com` | Image uploads and hosting |
| `onesignal.com`, `api.onesignal.com` | Push notifications |
| The SMTP server we will use (host/port to confirm) | E-mails (invitations, reports) |
| `api.openai.com` | "Ask AI" feature (only if kept enabled) |

If outbound HTTPS from the servers is inspected (network proxy, or Kaspersky on the DevOps build
agent: on our PCs Kaspersky Endpoint Security re-signs HTTPS), please tell us and send the **root CA
certificate** (`.crt`, public part only). We will add it to the image so the app trusts it.

## 3. Kubernetes cluster 10.0.0.126 (Systems / whoever owns the cluster)

1. **Capacity.** The node's CPU is almost fully reserved. The app asks for 256 MiB RAM / 0.05 CPU
   (limit 1 GiB / 1 CPU). Please confirm there is room, or tell us what to reduce.
2. **Storage.** A 1 GiB persistent volume (default StorageClass, e.g. MicroK8s `hostpath-storage`).
3. **Namespace.** Create namespace `miu-activities`, or allow the `126kubernate` service connection to.
4. **TLS secret.** Create `miu-activities-tls` in that namespace from the public certificate (item 1),
   or give us the files through a secure channel and we create it.

## 4. Azure DevOps Server (devops-srv)

1. A project (e.g. `MIU-Activities`) with a Git repository for the code.
2. Share the existing **`126kubernate`** service connection with it, and allow the `default`
   agent pool.
3. Members: [names to fill in].

We set the pipeline's secret variables (database login, app keys) ourselves; they are never sent
by e-mail.

## 5. Database DBSRV01 (DBA)

### Now
1. **Backups.** Add `MIU_Activities` to the backup jobs. It uses the **FULL** recovery model, so it
   needs **log backups** too (or tell us if you prefer SIMPLE). Current size is small (data file
   256 MB, log 128 MB).
2. **For your information:** two SQL logins were created, `miu_activities_app` (the application:
   read/write on its own tables only, no schema rights) and `miu_activities_ops` (`db_owner` of
   `MIU_Activities` only, for maintenance). Neither has access to any other database.
3. **Port.** 10.0.0.126 (the cluster) must be able to reach 10.0.0.211:1433.

### Later (when a maintenance window is possible)
4. **SQL Server certificate.** SQL Server currently presents its own self-signed certificate. The
   app is temporarily set to accept it (the connection is still encrypted, but the server's identity
   is not checked). Please install a certificate issued by the **MIU internal CA**
   (`miu-net-CA-SRV-CA`) whose name matches the name we connect with (e.g.
   `dbsrvp1.miu-net.local`), and tell us that name. This needs a **SQL Server service restart**,
   which briefly disconnects MIUSIS, so it should be scheduled.
   Please also send the MIU root CA certificate (public `.crt` only).
5. **Patching (advice):** the server reports SQL Server 2017 RTM (14.0.1000). Applying the latest
   cumulative update could be done in the same window.

---

## Summary of what we need back

- [ ] Chosen public domain name, public DNS and 443/80 forwarding to 10.0.0.126
- [ ] Public certificate (+ key) for it, or the `miu-activities-tls` secret created
- [ ] Internal DNS `miu-activities.miu-net.local`
- [ ] Number of proxy hops in front of the cluster
- [ ] Outbound access list opened; the inspecting proxy's root CA if any
- [ ] Cluster capacity confirmed, storage class, namespace
- [ ] DevOps project + `126kubernate` shared
- [ ] `MIU_Activities` in the backup jobs (full + log)
- [ ] Later: SQL certificate from MIU CA + its name, the MIU root CA, scheduled restart
