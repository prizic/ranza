#!/usr/bin/env bash
# Takes a logical backup of the Ranza database: a custom-format pg_dump, its
# SHA-256, and a manifest of row counts that restore-verify.sh checks the backup
# against. Prunes the oldest beyond the retention.
#
# Runs on the host, from the source tree deploy/push.sh put there:
#
#   deploy/backup.sh
#
# Settings, all optional:
#
#   RANZA_ENV_FILE     the compose environment file     /opt/apps/ranza/.env
#   BACKUP_DIR         where backups are written        /opt/apps/ranza/backups
#   BACKUP_KEEP        how many backups to retain       14
#   BACKUP_CONTAINER   dump from this container instead of the compose `db`
#                      service; for a developer's database, where there is no
#                      compose environment
#   POSTGRES_USER, RANZA_DB   the owner role and the database   ranza, ranza
#
# A backup holds every Organization's data, personal data included, so the
# directory is 0700 and every file in it 0600. This protects against a mistake or
# corruption on the host. It does not protect against losing the host: copy the
# directory off it (docs/runbooks/production-operations.md).
set -euo pipefail
umask 077

root=/opt/apps/ranza
env_file=${RANZA_ENV_FILE:-$root/.env}
backup_dir=${BACKUP_DIR:-$root/backups}
keep=${BACKUP_KEEP:-14}
owner=${POSTGRES_USER:-ranza}
database=${RANZA_DB:-ranza}
cd "$(dirname "$0")"

case "$keep" in
  '' | *[!0-9]* | 0)
    echo "BACKUP_KEEP must be a whole number of at least 1 (got '$keep'): pruning to 0 would delete the backup just taken" >&2
    exit 2
    ;;
esac

# Runs a command inside the database container, with stdin passed through.
dbexec() {
  if [ -n "${BACKUP_CONTAINER:-}" ]; then
    docker exec -i "$BACKUP_CONTAINER" "$@"
  else
    docker compose --env-file "$env_file" exec -T db "$@"
  fi
}

if [ -z "${BACKUP_CONTAINER:-}" ] && [ ! -f "$env_file" ]; then
  echo "$env_file is missing. Set RANZA_ENV_FILE, or BACKUP_CONTAINER for a container with no compose environment." >&2
  exit 1
fi

sha256() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$@"; else shasum -a 256 "$@"; fi
}

mkdir -p "$backup_dir"
chmod 700 "$backup_dir"

stamp=$(date -u +%Y%m%dT%H%M%SZ)
base="$backup_dir/ranza-$stamp"
partial="$base.dump.partial"
trap 'rm -f "$partial" "$base.counts.partial"' EXIT

# The tables that history can only be added to, found by their triggers — a
# BEFORE UPDATE and a BEFORE DELETE that refuse — rather than by a list that
# somebody must remember to extend. Their counts are taken BEFORE the dump, so
# the restored copy can never legitimately hold fewer rows than this says.
immutable_sql=$(dbexec psql -U "$owner" -d "$database" -At -c "
  select coalesce(string_agg(
           format('select %L as relation, count(*) as n from %I.%I', s || '.' || t, s, t),
           ' union all ' order by s, t), '')
    from (select event_object_schema as s, event_object_table as t
            from information_schema.triggers
           where action_timing = 'BEFORE'
             and event_manipulation in ('UPDATE', 'DELETE')
           group by 1, 2
          having count(distinct event_manipulation) = 2) immutable")
if [ -n "$immutable_sql" ]; then
  printf '%s\n' "$immutable_sql" |
    dbexec psql -U "$owner" -d "$database" -At -F $'\t' >"$base.counts.partial"
else
  : >"$base.counts.partial"
fi

echo "== dumping $database"
dbexec pg_dump -U "$owner" -d "$database" --format=custom --compress=6 >"$partial"

# A dump that cannot be listed cannot be restored, and finding that out during
# an incident is the worst time to.
if ! dbexec pg_restore --list <"$partial" >/dev/null; then
  echo "FAILED the dump was written but pg_restore cannot read it; keeping nothing" >&2
  exit 1
fi

mv "$partial" "$base.dump"
mv "$base.counts.partial" "$base.counts"
(cd "$backup_dir" && sha256 "ranza-$stamp.dump" >"ranza-$stamp.dump.sha256")
chmod 600 "$base.dump" "$base.counts" "$base.dump.sha256"

# Newest first; everything past the retention goes, with its companions. Dumps
# are named by UTC timestamp, so name order is age order.
pruned=0
# shellcheck disable=SC2012
for old in $(ls -1 "$backup_dir"/ranza-*.dump 2>/dev/null | sort -r | tail -n +"$((keep + 1))"); do
  rm -f "$old" "$old.sha256" "${old%.dump}.counts"
  pruned=$((pruned + 1))
done
retained=$(ls -1 "$backup_dir"/ranza-*.dump | wc -l | tr -d ' ')

bytes=$(wc -c <"$base.dump" | tr -d ' ')
echo "ok  $base.dump ($bytes bytes)"
echo "    $(cut -d' ' -f1 "$base.dump.sha256")"
echo "    retained $retained, pruned $pruned (BACKUP_KEEP=$keep)"
