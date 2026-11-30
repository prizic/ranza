#!/usr/bin/env bash
# Proves a backup can be restored, by restoring it: into a temporary database
# beside the real one, never over it, then asserting what a restore must
# preserve, then dropping the temporary database whatever happened.
#
#   deploy/restore-verify.sh                       the newest backup
#   deploy/restore-verify.sh path/to/ranza-X.dump  a named one
#
# A backup nobody has restored is a hope. Run this on a schedule
# (docs/runbooks/production-operations.md), and after any change to how
# backups are taken.
#
# Settings, all optional, as for backup.sh:
#
#   RANZA_ENV_FILE, BACKUP_DIR, POSTGRES_USER
#   RESTORE_CONTAINER  restore into this container instead of the compose `db`
#                      service. It must be a disposable database: this creates
#                      and drops a database in it and nothing more, but a
#                      production container is not where a drill belongs if the
#                      host is short of disk.
#
# What is asserted, and why each one is not just "pg_restore exited 0":
#
#   - the checksum, so a damaged file is named as damaged
#   - every migration finished: a restore of a half-migrated database is a
#     database the application will not start on
#   - every foreign key validated
#   - row-level security is on for every table that has an organization_id: the
#     authorization boundary survived the restore
#   - the three runtime roles are neither superuser nor BYPASSRLS, ranza_app
#     cannot read the outbox and ranza_worker can: the grants survived, because
#     a dump without them restores to a database that works and enforces nothing
#   - the append-only tables are still append-only, and hold at least the rows
#     they held when the backup began: history is never deleted
set -euo pipefail
umask 077

root=/opt/apps/ranza
env_file=${RANZA_ENV_FILE:-$root/.env}
backup_dir=${BACKUP_DIR:-$root/backups}
owner=${POSTGRES_USER:-ranza}
cd "$(dirname "$0")"

dbexec() {
  if [ -n "${RESTORE_CONTAINER:-}" ]; then
    docker exec -i "$RESTORE_CONTAINER" "$@"
  else
    docker compose --env-file "$env_file" exec -T db "$@"
  fi
}

sha256_check() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum -c "$@"; else shasum -a 256 -c "$@"; fi
}

if [ -z "${RESTORE_CONTAINER:-}" ] && [ ! -f "$env_file" ]; then
  echo "$env_file is missing. Set RANZA_ENV_FILE, or RESTORE_CONTAINER for a container with no compose environment." >&2
  exit 1
fi

# shellcheck disable=SC2012
dump=${1:-$(ls -1 "$backup_dir"/ranza-*.dump 2>/dev/null | sort -r | head -n 1)}
if [ -z "$dump" ] || [ ! -f "$dump" ]; then
  echo "no backup to verify (looked for ${1:-$backup_dir/ranza-*.dump})" >&2
  exit 1
fi
counts="${dump%.dump}.counts"

echo "== verifying $dump"
(cd "$(dirname "$dump")" && sha256_check "$(basename "$dump").sha256")

# Always this prefix, never the source's name, so no argument can aim a restore
# at a live database.
scratch="ranza_restore_check_$(date -u +%Y%m%d%H%M%S)_$$"
cleanup() {
  dbexec psql -U "$owner" -d postgres -q -c "drop database if exists \"$scratch\" with (force)" >/dev/null 2>&1 \
    || echo "WARNING could not drop $scratch; drop it by hand" >&2
}
trap cleanup EXIT

dbexec psql -U "$owner" -d postgres -q -v ON_ERROR_STOP=1 -c "create database \"$scratch\"" >/dev/null

echo "== restoring into $scratch"
dbexec pg_restore -U "$owner" -d "$scratch" --exit-on-error <"$dump"

assert() {
  dbexec psql -U "$owner" -d "$scratch" -q -v ON_ERROR_STOP=1 -At "$@"
}

fail() {
  echo "FAILED $1" >&2
  exit 1
}

unfinished=$(assert -c "select count(*) from public._prisma_migrations where finished_at is null and rolled_back_at is null")
applied=$(assert -c "select count(*) from public._prisma_migrations")
[ "$applied" -gt 0 ] || fail "no migrations are recorded in the restored database"
[ "$unfinished" = 0 ] || fail "$unfinished migration(s) in the restored database never finished"
echo "ok  $applied migrations recorded, all finished"

unvalidated=$(assert -c "select count(*) from pg_constraint where not convalidated and contype in ('f', 'u', 'p')")
[ "$unvalidated" = 0 ] || fail "$unvalidated key constraint(s) are not validated"
echo "ok  every key constraint validated"

unprotected=$(assert -c "
  select coalesce(string_agg(n.nspname || '.' || c.relname, ', '), '')
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = c.oid and a.attname = 'organization_id' and not a.attisdropped
   where c.relkind in ('r', 'p') and not c.relrowsecurity")
[ -z "$unprotected" ] || fail "row-level security is off for: $unprotected"
echo "ok  row-level security on for every table with an organization_id"

roles=$(assert -c "
  select count(*) from pg_roles
   where rolname in ('ranza_app', 'ranza_auth', 'ranza_worker')
     and not (rolsuper or rolbypassrls)")
[ "$roles" = 3 ] || fail "the runtime roles are missing, or one is a superuser or BYPASSRLS ($roles of 3 are ordinary)"
grants=$(assert -c "
  select has_table_privilege('ranza_app', 'outbox.events', 'SELECT')::text
      || ',' || has_table_privilege('ranza_worker', 'outbox.events', 'SELECT')::text
      || ',' || has_table_privilege('ranza_auth', 'outbox.events', 'SELECT')::text")
[ "$grants" = "false,true,false" ] || fail "grants did not survive the restore (outbox read for app,worker,auth is $grants, expected false,true,false)"
echo "ok  runtime roles ordinary, and the grants that bound them are intact"

restored=$(assert -F $'\t' -c "
  select coalesce(string_agg(
           format('select %L as relation, count(*) as n from %I.%I', s || '.' || t, s, t),
           ' union all ' order by s, t), '')
    from (select event_object_schema as s, event_object_table as t
            from information_schema.triggers
           where action_timing = 'BEFORE'
             and event_manipulation in ('UPDATE', 'DELETE')
           group by 1, 2
          having count(distinct event_manipulation) = 2) immutable")
if [ -n "$restored" ]; then
  restored_counts=$(printf '%s\n' "$restored" | dbexec psql -U "$owner" -d "$scratch" -q -At -F $'\t')
else
  restored_counts=
fi

# Same tables as the manifest, or a trigger went missing in the restore.
expected_tables=$(cut -f1 "$counts" | sort)
actual_tables=$(printf '%s\n' "$restored_counts" | cut -f1 | sed '/^$/d' | sort)
[ "$expected_tables" = "$actual_tables" ] ||
  fail "the append-only tables differ from the backup's manifest:
  backup:   $(echo "$expected_tables" | tr '\n' ' ')
  restored: $(echo "$actual_tables" | tr '\n' ' ')"

rows=0
while IFS=$'\t' read -r relation before; do
  [ -n "$relation" ] || continue
  after=$(printf '%s\n' "$restored_counts" | awk -F'\t' -v r="$relation" '$1 == r { print $2 }')
  [ "$after" -ge "$before" ] ||
    fail "$relation holds $after rows after the restore but held $before when the backup began"
  rows=$((rows + after))
done <"$counts"
echo "ok  $(echo "$expected_tables" | grep -c . || true) append-only tables intact, $rows rows, none fewer than when the backup began"

echo "== restore verified: $dump"
