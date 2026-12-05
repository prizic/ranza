#!/usr/bin/env bash
# The weekly restore drill: restores the newest backup into a throwaway
# PostgreSQL container, asserts what a restore must preserve, runs the pgTAP
# suites against the restored copy, and throws the container away. Run weekly by
# ranza-restore-verify.timer (deploy/systemd/).
#
#   deploy/restore-verify-cron.sh
#
# Where the backup comes from:
#
#   BACKUP_AGE_IDENTITY set    the newest ranza-*.tar.age on the off-host target
#                              (the same BACKUP_OFFHOST_TARGET settings as
#                              backup-offhost.sh): downloaded, its checksum
#                              checked, decrypted with this PRIVATE key. This is
#                              the drill that proves the copy you would actually
#                              restore from. Run it on a machine that is NOT the
#                              database host, which is the only one that holds
#                              the private key.
#   BACKUP_AGE_IDENTITY unset  the newest backup in BACKUP_DIR. Proves the dump
#                              and the drill, not the off-host copy.
#
# What it does with it:
#
#   1. restore-verify.sh into the container, which asserts the checksum, the
#      migrations, the foreign keys, row-level security, the runtime roles and
#      grants, and that the append-only tables hold at least the rows the
#      backup's manifest says they held.
#   2. A SECOND restore into its own database, then `node scripts/db-test.mjs`
#      (what `pnpm db:test` runs) against it. restore-verify.sh drops its
#      database when it ends, so the pgTAP suites need a restore of their own.
#
# Needs: docker, and for step 2 node and psql on this machine. pg_dump carries no
# roles, so the container is given the four runtime roles first, as a restore
# onto a new cluster must (docs/runbooks/production-operations.md).
#
# Any failure sends an alert to SRE_ALERT_WEBHOOK_URL. A passing run leaves a
# timestamp for node_exporter's textfile collector.
#
# Extra settings: RESTORE_VERIFY_IMAGE (default ranza-postgres-pgtap:local, built
# from docker/postgres when missing), RESTORE_VERIFY_PGTAP=0 to skip step 2 on a
# machine without node and psql (it is reported as skipped, never as passed),
# RESTORE_VERIFY_MAX_AGE_HOURS (default 30) for how old the newest backup may be.
set -euo pipefail
umask 077

here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/.." && pwd)
# shellcheck source=sre-lib.sh
. "$here/sre-lib.sh"

root=/opt/apps/ranza
backup_dir=${BACKUP_DIR:-$root/backups}
image=${RESTORE_VERIFY_IMAGE:-ranza-postgres-pgtap:local}
max_age_hours=${RESTORE_VERIFY_MAX_AGE_HOURS:-30}
run_pgtap=${RESTORE_VERIFY_PGTAP:-1}
container="ranza-restore-verify-$$"
stage=configuration
work=
pgtap_ran=0

on_exit() {
  local code=$?
  trap - EXIT
  docker rm -f "$container" >/dev/null 2>&1 || true
  [ -z "$work" ] || rm -rf "$work"
  if [ "$code" -ne 0 ]; then
    echo "FAILED restore-verify-cron at stage '$stage' (exit $code)" >&2
    sre_alert restore_verify.failed critical "$stage" "$code"
    sre_metrics ranza_restore_verify_run.prom \
      "# TYPE ranza_restore_verify_last_run_success gauge" \
      "ranza_restore_verify_last_run_success 0"
  fi
  exit "$code"
}
trap on_exit EXIT
trap 'exit 143' TERM
trap 'exit 130' INT

require() {
  command -v "$1" >/dev/null 2>&1 || {
    echo "$1 is required on this machine" >&2
    exit 127
  }
}
require docker
if [ "$run_pgtap" = 1 ]; then
  require node
  require psql
fi

work=$(mktemp -d "${TMPDIR:-/tmp}/ranza-restore-verify.XXXXXX")

stage=fetch
if [ -n "${BACKUP_AGE_IDENTITY:-}" ]; then
  require age
  [ -f "$BACKUP_AGE_IDENTITY" ] || {
    echo "BACKUP_AGE_IDENTITY names a file that does not exist" >&2
    exit 2
  }
  case "${BACKUP_OFFHOST_TARGET:-}" in
    s3)
      require aws
      : "${BACKUP_S3_BUCKET:?BACKUP_S3_BUCKET is required for the s3 target}"
      prefix=${BACKUP_S3_PREFIX:-ranza/}
      case "$prefix" in */) ;; *) prefix="$prefix/" ;; esac
      aws_args=()
      [ -z "${BACKUP_S3_ENDPOINT:-}" ] || aws_args+=(--endpoint-url "$BACKUP_S3_ENDPOINT")
      newest=$(aws "${aws_args[@]}" s3api list-objects-v2 --bucket "$BACKUP_S3_BUCKET" --prefix "$prefix" \
        --query "Contents[?ends_with(Key, '.tar.age')] | sort_by(@, &Key)[-1].Key" --output text)
      [ -n "$newest" ] && [ "$newest" != None ] || {
        echo "no ranza-*.tar.age under s3://$BACKUP_S3_BUCKET/$prefix" >&2
        exit 1
      }
      aws "${aws_args[@]}" s3 cp "s3://$BACKUP_S3_BUCKET/$newest" "$work/" --only-show-errors
      aws "${aws_args[@]}" s3 cp "s3://$BACKUP_S3_BUCKET/$newest.sha256" "$work/" --only-show-errors
      ;;
    rclone)
      require rclone
      : "${BACKUP_RCLONE_DEST:?BACKUP_RCLONE_DEST is required for the rclone target}"
      dest=${BACKUP_RCLONE_DEST%/}
      newest=$(rclone lsf --files-only "$dest" | grep '\.tar\.age$' | sort | tail -n 1 || true)
      [ -n "$newest" ] || {
        echo "no ranza-*.tar.age at the rclone destination" >&2
        exit 1
      }
      rclone copyto "$dest/$newest" "$work/$(basename "$newest")"
      rclone copyto "$dest/$newest.sha256" "$work/$(basename "$newest").sha256"
      ;;
    *)
      echo "BACKUP_OFFHOST_TARGET must be s3 or rclone to fetch off-host (got '${BACKUP_OFFHOST_TARGET:-}')" >&2
      exit 2
      ;;
  esac
  archive="$work/$(basename "$newest")"
  (cd "$work" && sre_sha256_check "$(basename "$archive").sha256")
  mkdir "$work/extracted"
  age -d -i "$BACKUP_AGE_IDENTITY" <"$archive" | tar -x -C "$work/extracted"
  # shellcheck disable=SC2012
  dump=$(ls -1 "$work/extracted"/ranza-*.dump | sort -r | head -n 1)
  source_label="off-host $(basename "$archive")"
else
  # shellcheck disable=SC2012
  dump=$(ls -1 "$backup_dir"/ranza-*.dump 2>/dev/null | sort -r | head -n 1 || true)
  source_label="local $dump"
fi
[ -n "${dump:-}" ] && [ -f "$dump" ] || {
  echo "no backup to verify" >&2
  exit 1
}

stage=age-check
stamp=$(basename "$dump" .dump)
stamp=${stamp#ranza-}
age_hours=$((($(date -u +%s) - $(sre_stamp_epoch "$stamp")) / 3600))
if [ "$age_hours" -gt "$max_age_hours" ]; then
  echo "the newest backup is $age_hours hours old (limit $max_age_hours): backups have stopped" >&2
  exit 1
fi
echo "== drilling $source_label ($age_hours h old)"

stage=container
if ! docker image inspect "$image" >/dev/null 2>&1; then
  docker build -q -t "$image" "$repo/docker/postgres" >/dev/null
fi
password=$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')
docker run -d --name "$container" -e POSTGRES_USER=ranza -e POSTGRES_PASSWORD="$password" \
  -p 127.0.0.1::5432 "$image" >/dev/null
ready=
for _ in $(seq 1 60); do
  if docker exec "$container" pg_isready -U ranza -d ranza >/dev/null 2>&1; then
    ready=yes
    break
  fi
  sleep 1
done
[ -n "$ready" ] || {
  echo "the disposable database never became ready" >&2
  exit 1
}
docker exec -i "$container" psql -U ranza -d postgres -q -v ON_ERROR_STOP=1 <<'SQL'
create role ranza_app login;
create role ranza_auth login;
create role ranza_worker login;
create role ranza_control_plane login;
SQL

stage=restore-verify
# Given the dump by path, restore-verify.sh reads its .sha256 and .counts from
# beside it, which is where both the local backup and the extracted archive keep
# them.
RESTORE_CONTAINER="$container" "$here/restore-verify.sh" "$dump"

if [ "$run_pgtap" = 1 ]; then
  stage=pgtap
  docker exec "$container" createdb -U ranza ranza_pgtap
  docker exec -i "$container" pg_restore -U ranza -d ranza_pgtap --exit-on-error <"$dump"
  port=$(docker port "$container" 5432/tcp | head -n 1 | sed 's/.*://')
  (cd "$repo" && DIRECT_URL="postgresql://ranza:$password@127.0.0.1:$port/ranza_pgtap" node scripts/db-test.mjs)
  pgtap_ran=1
else
  echo "SKIPPED pgTAP (RESTORE_VERIFY_PGTAP=0): this run did not test the restored policies"
fi

stage=report
sre_metrics ranza_restore_verify.prom \
  "# TYPE ranza_restore_verify_last_success_timestamp_seconds gauge" \
  "ranza_restore_verify_last_success_timestamp_seconds $(date -u +%s)" \
  "# TYPE ranza_restore_verify_pgtap_ran gauge" \
  "ranza_restore_verify_pgtap_ran $pgtap_ran"
sre_metrics ranza_restore_verify_run.prom \
  "# TYPE ranza_restore_verify_last_run_success gauge" \
  "ranza_restore_verify_last_run_success 1"
echo "ok  restore drill passed for $source_label (pgTAP ran: $pgtap_ran)"
