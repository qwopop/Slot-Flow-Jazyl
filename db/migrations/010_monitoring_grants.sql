-- Prometheus reads queue depth and the worker heartbeat through the database's metrics exporter (CloudNativePG runs
-- its custom queries as a member of the built-in pg_monitor role). Without these grants every scrape fails with
-- "permission denied" and the queue / worker alerts can never fire (#89). Column-level and read-only: the exporter
-- sees when jobs run and whether they failed, never their payloads.
GRANT SELECT (status, run_at, created_at) ON jobs TO pg_monitor;
GRANT SELECT (name, beat_at) ON heartbeats TO pg_monitor;
