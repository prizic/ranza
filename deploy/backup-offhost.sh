#!/usr/bin/env bash
# Takes a backup, encrypts it with an age PUBLIC key, and copies it off this
# host. Run daily by ranza-backup-offhost.timer (deploy/systemd/).
#
#   deploy/backup-offhost.sh
#
# What lands off-host, per run, for stamp S:
#
#   ranza-S.tar.age         the dump, its .sha256 and its .counts, encrypted
#   ranza-S.tar.age.sha256  the checksum of the ENCRYPTED archive
#
# The three files travel together because restore-verify.sh needs all three.
# Only a public key is configured here (BACKUP_AGE_RECIPIENT); the private key
# is never on this host, so a copy of this host is not a copy of its backups. It
# lives on the verification runner (restore-verify-cron.sh) and wherever a real
# restore would be done.
#
# Settings: deploy/sre.env.example documents every one. Required:
#
#   BACKUP_AGE_RECIPIENT      age public key(s), comma-separated
#   BACKUP_OFFHOST_TARGET     s3 | rclone
#   s3:     BACKUP_S3_BUCKET, credentials in the standard AWS_* variables;
#           optional BACKUP_S3_PREFIX, BACKUP_S3_ENDPOINT, BACKUP_S3_OBJECT_LOCK_DAYS
#   rclone: BACKUP_RCLONE_DEST, remote configured through RCLONE_CONFIG_*
#
# Needs: docker (for backup.sh), age, tar, curl, and aws or rclone.
#
# Any failure writes one JSON alert to SRE_ALERT_WEBHOOK_URL and exits with the
# failing command's status. On success it leaves a timestamp for node_exporter's
# textfile collector, which deploy/observability/alerts.yml alerts on when it
# goes stale.
set -euo pipefail
umask 077

here=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=sre-lib.sh
. "$here/sre-lib.sh"

root=/opt/apps/ranza
backup_dir=${BACKUP_DIR:-$root/backups}
target=${BACKUP_OFFHOST_TARGET:-}
stage=configuration
work=

on_exit() {
  local code=$?
  trap - EXIT
  [ -z "$work" ] || rm -rf "$work"
  if [ "$code" -ne 0 ]; then
    echo "FAILED backup-offhost at stage '$stage' (exit $code)" >&2
    sre_alert backup_offhost.failed critical "$stage" "$code"
    sre_metrics ranza_backup_offhost_run.prom \
      "# TYPE ranza_backup_offhost_last_run_success gauge" \
      "ranza_backup_offhost_last_run_success 0"
  fi
  exit "$code"
}
trap on_exit EXIT
trap 'exit 143' TERM
trap 'exit 130' INT

require() {
  command -v "$1" >/dev/null 2>&1 || {
    echo "$1 is required on this host" >&2
    exit 127
  }
}

if [ -z "${BACKUP_AGE_RECIPIENT:-}" ]; then
  echo "BACKUP_AGE_RECIPIENT is not set: refusing to copy an unencrypted backup off-host" >&2
  exit 2
fi
case "$target" in
  s3)
    require aws
    : "${BACKUP_S3_BUCKET:?BACKUP_S3_BUCKET is required for the s3 target}"
    ;;
  rclone)
    require rclone
    : "${BACKUP_RCLONE_DEST:?BACKUP_RCLONE_DEST is required for the rclone target}"
    ;;
  *)
    echo "BACKUP_OFFHOST_TARGET must be s3 or rclone (got '$target')" >&2
    exit 2
    ;;
esac
require age
require tar
require curl

recipients=()
IFS=',' read -r -a recipient_list <<<"$BACKUP_AGE_RECIPIENT"
for recipient in "${recipient_list[@]}"; do
  recipient=${recipient// /}
  [ -z "$recipient" ] || recipients+=(-r "$recipient")
done
[ "${#recipients[@]}" -gt 0 ] || {
  echo "BACKUP_AGE_RECIPIENT holds no key" >&2
  exit 2
}

stage=backup
"$here/backup.sh"

stage=select
# shellcheck disable=SC2012
dump=$(ls -1 "$backup_dir"/ranza-*.dump 2>/dev/null | sort -r | head -n 1)
[ -n "$dump" ] && [ -f "$dump" ] || {
  echo "backup.sh succeeded but left no dump in $backup_dir" >&2
  exit 1
}
name=$(basename "$dump" .dump)
for companion in "$dump.sha256" "${dump%.dump}.counts"; do
  [ -f "$companion" ] || {
    echo "missing $companion beside the dump" >&2
    exit 1
  }
done

stage=encrypt
work=$(mktemp -d "$backup_dir/.offhost.XXXXXX")
archive="$work/$name.tar.age"
tar -C "$backup_dir" -cf - "$name.dump" "$name.dump.sha256" "$name.counts" |
  age "${recipients[@]}" >"$archive"
[ -s "$archive" ] || {
  echo "encryption produced an empty archive" >&2
  exit 1
}
(cd "$work" && sre_sha256 "$name.tar.age" >"$name.tar.age.sha256")
bytes=$(wc -c <"$archive" | tr -d ' ')

stage=upload
case "$target" in
  s3)
    prefix=${BACKUP_S3_PREFIX:-ranza/}
    case "$prefix" in */) ;; *) prefix="$prefix/" ;; esac
    aws_args=()
    [ -z "${BACKUP_S3_ENDPOINT:-}" ] || aws_args+=(--endpoint-url "$BACKUP_S3_ENDPOINT")

    upload() {
      local file=$1 key=$2
      if [ -n "${BACKUP_S3_OBJECT_LOCK_DAYS:-}" ]; then
        # `aws s3 cp` has no object-lock options (checked against aws-cli 2.43);
        # only `s3api put-object` does, and it cannot send more than 5 GiB.
        if [ "$(wc -c <"$file" | tr -d ' ')" -gt 5368709120 ]; then
          echo "$file is over 5 GiB, which s3api put-object cannot send; use a default retention rule on the bucket instead of BACKUP_S3_OBJECT_LOCK_DAYS" >&2
          return 1
        fi
        aws "${aws_args[@]}" s3api put-object --bucket "$BACKUP_S3_BUCKET" --key "$key" \
          --body "$file" --object-lock-mode COMPLIANCE \
          --object-lock-retain-until-date "$(sre_days_from_now "$BACKUP_S3_OBJECT_LOCK_DAYS")" >/dev/null
      else
        aws "${aws_args[@]}" s3 cp "$file" "s3://$BACKUP_S3_BUCKET/$key" --only-show-errors
      fi
    }
    upload "$archive" "$prefix$name.tar.age"
    upload "$archive.sha256" "$prefix$name.tar.age.sha256"

    stage=confirm
    remote=$(aws "${aws_args[@]}" s3api head-object --bucket "$BACKUP_S3_BUCKET" \
      --key "$prefix$name.tar.age" --query ContentLength --output text)
    ;;
  rclone)
    dest=${BACKUP_RCLONE_DEST%/}
    rclone copyto "$archive" "$dest/$name.tar.age"
    rclone copyto "$archive.sha256" "$dest/$name.tar.age.sha256"

    stage=confirm
    remote=$(rclone lsf --format s "$dest/$name.tar.age")
    ;;
esac

# Uploaded is not the same as there. The size the target reports must be the size
# that was sent, or the "off-host copy" is a hope.
if [ "$remote" != "$bytes" ]; then
  echo "the off-host copy is $remote bytes but $bytes were sent" >&2
  exit 1
fi

stage=report
now=$(date -u +%s)
# Two files: the timestamp is only ever written by a success, so a run of
# failures leaves it aging, which is what the staleness alert measures. The run
# file says whether the LAST attempt worked.
sre_metrics ranza_backup_offhost.prom \
  "# TYPE ranza_backup_offhost_last_success_timestamp_seconds gauge" \
  "ranza_backup_offhost_last_success_timestamp_seconds $now" \
  "# TYPE ranza_backup_offhost_last_bytes gauge" \
  "ranza_backup_offhost_last_bytes $bytes"
sre_metrics ranza_backup_offhost_run.prom \
  "# TYPE ranza_backup_offhost_last_run_success gauge" \
  "ranza_backup_offhost_last_run_success 1"
echo "ok  $name.tar.age ($bytes bytes) is off-host via $target"
