# Backup and restore drill (#50)

## How backups work

| | |
|---|---|
| Tool | CloudNativePG with the Barman Cloud plugin (CNPG-I, `plugin-barman-cloud` 0.9.0 / v0.16.0); the in-tree `barmanObjectStore` is deprecated |
| What | continuous WAL archiving (every finished 16 MB WAL segment, gzip) plus a daily base backup |
| Schedule | `ScheduledBackup slotflow-db-daily`: 02:00 Almaty (21:00 UTC), plus one immediately when the environment is created |
| Where | ObjectStore `slotflow-backups`: on EKS, the Terraform-managed S3 bucket `slotflow-db-backup-<account>` (`/dev`, `/prod`), reached with IAM Roles for Service Accounts (#178); on kind, Azurite (a Blob emulator). This drill ran on kind, when the cloud target was still Azure |
| Retention | dev 14 days, prod 30 days (CNPG deletes older backups and WAL); blob versioning and 14-day soft delete in the account; lifecycle rule removes anything older than 30 days |
| Recovery point | any second inside the retention window (point-in-time recovery from base backup + WAL) |

Health: the cluster condition `ContinuousArchiving` and `pg_stat_archiver` (`archived_count`, `failed_count`); the
`LastBackupSucceeded` condition. `kubectl -n slotflow-dev get cluster slotflow-db -o jsonpath='{.status.conditions}'`.

## The drill

`infra/k8s/platform/backup/restore-drill.sh [namespace]` (repeatable; `BALLAST_ROWS` adds synthetic volume, `KEEP=1`
keeps the restored clusters). It:

1. writes a marker row `before-backup` (schema `drill`, separate from application tables);
2. takes an on-demand base backup (`Backup` with `method: plugin`) and waits for `completed`;
3. writes `after-backup`, notes a target time, writes `after-target`, counts the rows of **every** table, switches WAL
   and waits until that segment is archived (these rows exist only in WAL, not in the base backup);
4. restores into a **fresh cluster** `slotflow-db-drill-latest` from the object store and compares row counts of all
   tables with the source, checks the markers, the migrations table, pgvector and the newest message;
5. restores a second fresh cluster `slotflow-db-drill-pitr` to the target time and checks that it stopped exactly
   there (`after-backup` present, `after-target` absent);
6. deletes both drill clusters and the `drill` schema.

## Results: kind, 11 December 2026

Local kind cluster (Kubernetes 1.32, 1 control plane + 2 workers on one laptop, i7-9750H on a power-saving plan),
Postgres 16.16 + pgvector 0.8.7, backups to Azurite in the same cluster. The application data of the dev environment
(1 bot, its channels, dialogs, prices, 9 migrations) plus 1,500,000 synthetic rows in `drill.ballast` (`BALLAST_ROWS`)
so the backup carries real volume: **259 MB** database.

| Step | Time | Result |
|---|---|---|
| Synthetic volume (1.5 M rows) | 53 s | |
| Base backup (`drill-20261211133155`, gzip) | **380 s** | completed, WAL 00000001000000000000002D |
| WAL after the backup archived | < 5 s | segment 00000001000000000000002E |
| Restore to latest into a fresh cluster | **658 s** total = 431 s pulling the Postgres image to a node that did not have it + **227 s** restore | **PASS**: row counts of all 32 tables equal the source; markers `before-backup, after-backup, after-target` (WAL replayed past the base backup); 9 migrations; pgvector 0.8.7 works (`'[1,2,3]' <-> '[1,2,4]' = 1`); newest message identical |
| Point-in-time restore to 13:39:23.66 UTC | **104 s** (image already on the node) | **PASS**: markers `before-backup, after-backup`; `after-target`, written 1.5 s after the target, is absent |

The `Backup` object `drill-20261211133155` remains
under the retention policy.

### What we learned

- **The first scheduled backup failed** on the very first apply: `ScheduledBackup` with `immediate: true` fired while
  the primary was restarting to receive the plugin sidecar ("requested plugin is not available"). The next run
  succeeds; the drill's own on-demand backup confirmed it. Operators should check `LastBackupSucceeded` after the
  first deploy instead of assuming the immediate backup exists.
- **WAL archiving needs the container to exist.** `barman-cloud-wal-archive` does not create it. On Azure, Terraform
  creates `cnpg`; on kind a one-shot Job (`azurite-create-container`, same image as the sidecar) does. Until then
  `ContinuousArchiving` is `False` with `ContainerNotFound`, and WAL piles up in the WAL volume.
- **Restore time is dominated by image pulls on a cold node** (7 min of the 11). On AKS, nodes pull from MCR/GHCR
  quickly, but a restore during an incident should expect a few minutes before Postgres even starts.
- The backup itself (380 s for 259 MB) is CPU-bound gzip on a throttled laptop; on AKS it runs in the instance pod
  while the database keeps serving.

### Recovery objectives this supports

| | dev | prod (plan) |
|---|---|---|
| RPO (data that can be lost) | one unarchived WAL segment: seconds under write load; at most `archive_timeout` (5 min) when idle | same |
| RTO (time to a working database) | about 4 min for 259 MB plus image pull | about 5-10 min at current size; re-run this drill on AKS before launch and after the database passes 5 GB |

## Restoring for real

Restore into a **new** cluster, never over the broken one, then point the app at it:

```bash
# 1. restore (edit name/targetTime as needed; omit recoveryTarget for "latest")
cat <<'YAML' | kubectl apply -f -
apiVersion: postgresql.cnpg.io/v1
kind: Cluster
metadata: { name: slotflow-db-restored, namespace: slotflow-prod }
spec:
  instances: 2
  imageName: ghcr.io/cloudnative-pg/postgresql:16.16-standard-bookworm@sha256:c95981f4c434a58bd28e8cbc9fa17891d195c042fc5b9b54259d7d666b4772ae
  storage: { size: 20Gi }
  bootstrap:
    recovery:
      source: origin
      database: slotflow
      owner: slotflow
      recoveryTarget: { targetTime: "2026-12-11T13:39:23Z" }
  externalClusters:
    - name: origin
      plugin:
        name: barman-cloud.cloudnative-pg.io
        parameters: { barmanObjectName: slotflow-backups, serverName: slotflow-db }
YAML
kubectl -n slotflow-prod wait cluster/slotflow-db-restored --for=condition=Ready --timeout=30m
# 2. verify with the drill's checks (counts, newest message), then switch the app: helm upgrade with
#    --set database.cnpgSecret=slotflow-db-restored-app,database.directHost=slotflow-db-restored-rw and a Pooler for it
# 3. give the restored cluster its own WAL archive (plugins: ... barmanObjectName) with a new serverName
```

The `ENCRYPTION_KEY` in Key Vault must be the one the data was written with (see RUNBOOKS.md): a restored database
with a different key cannot decrypt channel credentials.
