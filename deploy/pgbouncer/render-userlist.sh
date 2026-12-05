#!/usr/bin/env bash
# Renders PgBouncer's userlist from the role passwords in the host's .env, so the
# pooler and the roles cannot disagree: deploy/apply.sh sets the roles from the
# same file.
#
#   deploy/pgbouncer/render-userlist.sh
#
# Run it before the first start, and again after rotating a role password. A
# running PgBouncer reads the new file on `docker compose kill -s HUP pgbouncer`
# (a reload, no dropped clients); the passwords themselves are changed in the
# database by deploy/apply.sh.
#
# Settings, optional:
#
#   RANZA_ENV_FILE            the environment file        /opt/apps/ranza/.env
#   PGBOUNCER_USERLIST_FILE   where to write              /opt/apps/ranza/pgbouncer/userlist.txt
set -euo pipefail
umask 077

root=/opt/apps/ranza
env_file=${RANZA_ENV_FILE:-$root/.env}
target=${PGBOUNCER_USERLIST_FILE:-$root/pgbouncer/userlist.txt}

if [ ! -f "$env_file" ]; then
  echo "$env_file is missing. Set RANZA_ENV_FILE." >&2
  exit 1
fi
set -a
# shellcheck disable=SC1090
. "$env_file"
set +a

for name in RANZA_APP_PASSWORD RANZA_AUTH_PASSWORD RANZA_WORKER_PASSWORD RANZA_CONTROL_PLANE_PASSWORD; do
  value=${!name:-}
  if [ -z "$value" ]; then
    echo "$name is empty in $env_file; refusing to render a userlist a role could not use" >&2
    exit 1
  fi
  # The userlist quotes each field; a quote or newline would end it early. The
  # .env rules already forbid them (deploy/.env.example), so this is a check.
  case "$value" in
    *'"'* | *$'\n'*)
      echo "$name contains a double quote or a newline, which a userlist cannot hold" >&2
      exit 1
      ;;
  esac
done

mkdir -p "$(dirname "$target")"
chmod 700 "$(dirname "$target")"
partial="$target.partial"
trap 'rm -f "$partial"' EXIT
{
  printf '"ranza_app" "%s"\n' "$RANZA_APP_PASSWORD"
  printf '"ranza_auth" "%s"\n' "$RANZA_AUTH_PASSWORD"
  printf '"ranza_worker" "%s"\n' "$RANZA_WORKER_PASSWORD"
  printf '"ranza_control_plane" "%s"\n' "$RANZA_CONTROL_PLANE_PASSWORD"
} >"$partial"
# The container's user is not root and reads this through a bind mount. The
# directory above is 0700, so other users on the host still cannot reach it.
chmod 644 "$partial"
mv "$partial" "$target"
echo "ok  rendered $target (4 roles)"
