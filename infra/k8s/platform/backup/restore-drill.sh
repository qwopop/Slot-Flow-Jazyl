#!/usr/bin/env bash
# Restore drill: proves that the base backup + archived WAL in ObjectStore slotflow-backups restore into a fresh
# cluster, both to the latest transaction and to a chosen point in time. Prints timings and checks; the results go
# to docs/infra/backup-restore-drill.md.
#   infra/k8s/platform/backup/restore-drill.sh [namespace]          (default slotflow-dev)
#   BALLAST_ROWS=1500000 ...  adds synthetic rows in schema "drill" so the backup has real volume (dropped at the end)
#   KEEP=1 ...                keeps the restored clusters for inspection
set -euo pipefail
NS="${1:-slotflow-dev}"
K="${KUBECTL:-kubectl}"
BALLAST_ROWS="${BALLAST_ROWS:-0}"
TS="$(date -u +%Y%m%d%H%M%S)"
PRIMARY="$("$K" -n "$NS" get cluster slotflow-db -o jsonpath='{.status.currentPrimary}')"
IMAGE="$("$K" -n "$NS" get cluster slotflow-db -o jsonpath='{.spec.imageName}')"

sql() { "$K" -n "$NS" exec "$1" -c postgres -- psql -U postgres -d slotflow -v ON_ERROR_STOP=1 -qtAc "$2"; }
step() { printf '\n== %s\n' "$*"; }
elapsed() { echo $(( $(date +%s) - $1 )); }
# Exact row count of every table in the app schema plus the drill markers, one "table=count" per line.
counts() {
  sql "$1" "select string_agg(format('%s=%s', t, (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', s, t), false, true, '')))[1]::text), E'\n' order by s, t)
            from (select table_schema s, table_name t from information_schema.tables
                  where table_schema in ('public', 'drill') and table_type = 'BASE TABLE') x"
}
wait_for() { # timeout-seconds description command...
  local limit="$1" what="$2"; shift 2
  local start; start=$(date +%s)
  until "$@" >/dev/null 2>&1; do
    [ "$(elapsed "$start")" -ge "$limit" ] && { echo "timed out waiting for $what" >&2; exit 1; }
    sleep 3
  done
}

step "source: $NS/$PRIMARY ($IMAGE)"
sql "$PRIMARY" "create schema if not exists drill;
  create table if not exists drill.marker (id serial primary key, label text not null, at timestamptz not null default clock_timestamp())"
if [ "$BALLAST_ROWS" -gt 0 ]; then
  start=$(date +%s)
  sql "$PRIMARY" "create table if not exists drill.ballast as
    select g as id, md5(g::text) as a, repeat(md5((g * 7)::text), 3) as b, now() - (g || ' seconds')::interval as at
    from generate_series(1, $BALLAST_ROWS) g"
  echo "ballast: $BALLAST_ROWS synthetic rows in $(elapsed "$start")s"
fi
sql "$PRIMARY" "insert into drill.marker(label) values ('before-backup')"
echo "database size: $(sql "$PRIMARY" "select pg_size_pretty(pg_database_size('slotflow'))")"

step "base backup"
start=$(date +%s)
cat <<YAML | "$K" apply -f - >/dev/null
apiVersion: postgresql.cnpg.io/v1
kind: Backup
metadata: { name: drill-$TS, namespace: $NS }
spec:
  cluster: { name: slotflow-db }
  method: plugin
  pluginConfiguration: { name: barman-cloud.cloudnative-pg.io }
YAML
wait_for 1800 "backup drill-$TS" sh -c "[ \"\$($K -n $NS get backup drill-$TS -o jsonpath='{.status.phase}')\" = completed ]"
BACKUP_SECONDS=$(elapsed "$start")
echo "backup drill-$TS completed in ${BACKUP_SECONDS}s: $("$K" -n "$NS" get backup "drill-$TS" -o jsonpath='begin WAL {.status.beginWal}, end WAL {.status.endWal}')"

step "writes after the backup (replayed from WAL only)"
sql "$PRIMARY" "insert into drill.marker(label) values ('after-backup')"
sql "$PRIMARY" "select pg_sleep(1.5)"
TARGET="$(sql "$PRIMARY" "select to_char(clock_timestamp() at time zone 'utc', 'YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"')")"
sql "$PRIMARY" "select pg_sleep(1.5)"
sql "$PRIMARY" "insert into drill.marker(label) values ('after-target')"
SOURCE_COUNTS="$(counts "$PRIMARY")"
WAL="$(sql "$PRIMARY" "select pg_walfile_name(pg_switch_wal())")"
wait_for 300 "WAL $WAL to be archived" sh -c "[ \"\$($K -n $NS exec $PRIMARY -c postgres -- psql -U postgres -qtAc 'select last_archived_wal from pg_stat_archiver')\" \\> \"$WAL\" ] || [ \"\$($K -n $NS exec $PRIMARY -c postgres -- psql -U postgres -qtAc 'select last_archived_wal from pg_stat_archiver')\" = \"$WAL\" ]"
echo "point-in-time target: $TARGET (between markers after-backup and after-target); WAL $WAL archived"

restore() { # name [targetTime]
  local name="$1" target="${2:-}" rt=""
  [ -n "$target" ] && rt="      recoveryTarget: { targetTime: \"$target\" }"
  cat <<YAML | "$K" apply -f - >/dev/null
apiVersion: postgresql.cnpg.io/v1
kind: Cluster
metadata: { name: $name, namespace: $NS }
spec:
  instances: 1
  imageName: $IMAGE
  storage: { size: 5Gi }
  resources: { requests: { cpu: 100m, memory: 256Mi }, limits: { memory: 1Gi } }
  bootstrap:
    recovery:
      source: origin
      database: slotflow
      owner: slotflow
$rt
  externalClusters:
    - name: origin
      plugin:
        name: barman-cloud.cloudnative-pg.io
        parameters: { barmanObjectName: slotflow-backups, serverName: slotflow-db }
YAML
}

step "restore to the latest transaction into a fresh cluster"
start=$(date +%s)
restore "slotflow-db-drill-latest"
wait_for 1800 "cluster slotflow-db-drill-latest" "$K" -n "$NS" wait "cluster/slotflow-db-drill-latest" --for=condition=Ready --timeout=5s
LATEST_SECONDS=$(elapsed "$start")
echo "ready in ${LATEST_SECONDS}s"
LATEST_COUNTS="$(counts slotflow-db-drill-latest-1)"
if [ "$LATEST_COUNTS" = "$SOURCE_COUNTS" ]; then echo "CHECK row counts of all $(echo "$SOURCE_COUNTS" | wc -l) tables equal the source: PASS"
else echo "CHECK row counts: FAIL"; diff <(echo "$SOURCE_COUNTS") <(echo "$LATEST_COUNTS") || true; exit 1; fi
echo "CHECK markers: $(sql slotflow-db-drill-latest-1 "select string_agg(label, ', ' order by id) from drill.marker")"
echo "CHECK migrations applied: $(sql slotflow-db-drill-latest-1 "select count(*) from schema_migrations")"
echo "CHECK pgvector: $(sql slotflow-db-drill-latest-1 "select extversion from pg_extension where extname = 'vector'"), distance $(sql slotflow-db-drill-latest-1 "select '[1,2,3]'::vector <-> '[1,2,4]'::vector")"
echo "CHECK newest message: $(sql slotflow-db-drill-latest-1 "select coalesce(max(created_at)::text, 'none') from messages") (source: $(sql "$PRIMARY" "select coalesce(max(created_at)::text, 'none') from messages"))"

step "point-in-time restore to $TARGET"
start=$(date +%s)
restore "slotflow-db-drill-pitr" "$TARGET"
wait_for 1800 "cluster slotflow-db-drill-pitr" "$K" -n "$NS" wait "cluster/slotflow-db-drill-pitr" --for=condition=Ready --timeout=5s
PITR_SECONDS=$(elapsed "$start")
echo "ready in ${PITR_SECONDS}s"
MARKERS="$(sql slotflow-db-drill-pitr-1 "select string_agg(label, ', ' order by id) from drill.marker")"
echo "CHECK markers: $MARKERS"
if [ "$MARKERS" = "before-backup, after-backup" ]; then echo "CHECK stopped exactly at the target (after-target absent): PASS"
else echo "CHECK point in time: FAIL"; exit 1; fi

step "summary"
echo "backup ${BACKUP_SECONDS}s | restore latest ${LATEST_SECONDS}s | restore point-in-time ${PITR_SECONDS}s | db $(sql "$PRIMARY" "select pg_size_pretty(pg_database_size('slotflow'))")"
if [ "${KEEP:-0}" != 1 ]; then
  "$K" -n "$NS" delete cluster slotflow-db-drill-latest slotflow-db-drill-pitr --wait=false >/dev/null
  sql "$PRIMARY" "drop schema drill cascade"
  echo "drill clusters deleted, schema drill dropped (the Backup drill-$TS stays under the retention policy)"
fi
