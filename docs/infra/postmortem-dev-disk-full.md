# Postmortem: the dev database ran out of WAL disk space

**Type:** real incident, not a drill. **Date:** 16 December 2026. **Environment:** `slotflow-dev`. **Issue:** #240. Blameless: this describes what the system did, not who did it.

## Summary

The dev database stopped with `Not enough disk space` and stayed in CrashLoopBackOff (108 restarts). `dev.slotflow.kz/api/ready` answered `503` with `"database":"down"`, and every deploy to dev failed. WAL archiving was failing (`barman-cloud-wal-archive: exit status 2`), so PostgreSQL could not remove old WAL files and the 2 GiB WAL volume filled up. Growing the volume to 8 GiB and recreating the pod brought the database back, and archiving then worked again.

## Impact

Dev only. Prod has its own database and stayed healthy. No customer data was involved: dev held 200 load-test bots. Deploys to dev failed for several hours.

## Timeline (UTC, 16 December unless stated)

- 15 Dec, evening: load test tiers 1K to 10K run on dev (the last one ends about 20:38).
- 04:34 the first Helm upgrade fails; later runs fail in the migration job or on the release lock.
- About 05:00 #240 is opened from the failed deploy e-mails.
- About 06:00 the cluster shows the cause: `Not enough disk space`.
- About 06:25 the WAL volume claim is raised to 8 GiB by hand; Azure finishes the resize about 3 minutes later.
- About 06:30 the pod is recreated; the cluster is healthy, `ContinuousArchiving=True`, `/api/ready` answers `200`.
- After that a manual backup completes and a **Deploy** run to dev passes (run 49736018682).

## What went wrong

- The disk was found through failed deploys, not through an alert. A `SlotflowDatabaseDiskFilling` rule exists, but alert delivery to Telegram is not set up yet (#52).
- The two scheduled base backups of dev had failed, and nothing told anyone.
- The operator did not expand the WAL volume by itself after the `Cluster` was changed, because the pod was already failing. The volume claim had to be patched directly.

## What is still unknown

Why WAL archiving failed. The pod was recreated during recovery, so its earlier archive logs are gone from the cluster. The retention job logged "not authorized to perform this operation" on the dev path before the restart; whether that is related is not established.

## Actions

| Action | State |
|---|---|
| Raise the dev WAL volume to 8 GiB in the manifest (#240) | done (#251) |
| Deliver alerts to the team's phones so disk and backup problems are seen (#52) | open |
| Watch `ContinuousArchiving` and disk use during the next load tiers (#55) | open |
