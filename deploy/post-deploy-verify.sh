#!/usr/bin/env bash
# The gate after a deploy, on staging or production. Exits non-zero, naming every
# failure, when any of these is not true:
#
#   1. /api/health answers 200 on every application, and /api/ready answers 200
#      (which means its database roles answered a query).
#   2. The pgTAP suites in tests/database pass against the target database: the
#      five gates of blueprint 3.5, the append-only rules, the policies. A green
#      local run says the migrations make the right database; this says the
#      database that received them is one.
#
#   deploy/post-deploy-verify.sh
#
# Settings:
#
#   WORKSPACE_HOST, PORTAL_HOST, STOREFRONT_HOST   required (CONTROL_PLANE_HOST
#                                                  too when it is deployed).
#                                                  Read from RANZA_ENV_FILE
#                                                  (/opt/apps/ranza/.env) when
#                                                  that file exists
#   VERIFY_SCHEME         https (http for a local check)
#   VERIFY_ATTEMPTS       12, five seconds apart: a new certificate or replica
#                         takes a moment
#   DIRECT_URL            the OWNER connection to the database, for pgTAP. On the
#                         production host: postgresql://ranza:<password>@127.0.0.1:54329/ranza.
#                         It must not be PgBouncer's port: the suites open
#                         transactions and set roles that a pooler is not for
#   VERIFY_ENV            staging (default) or production
#   VERIFY_PGTAP          auto (default), 1 or 0. auto runs pgTAP when DIRECT_URL
#                         is set, except on production, where it must be 1: see
#                         below
#
# pgTAP on a LIVE database. Every suite runs in a transaction that is never
# committed, so it leaves no rows behind, and it takes only the locks its own
# fixtures take. What it does change is that db-test.mjs runs
# `create extension if not exists pgtap`, and the production schema is
# deliberately free of test dependencies; this script drops the extension again
# if it was the one that installed it. It also needs `psql` and `node` here and
# the source tree beside it (tests/database, and the migration files one suite
# reads), so the production host, which has the tree from deploy/push.sh, is the
# natural place. The weekly drill (restore-verify-cron.sh) runs the same suites
# against a restored COPY, which touches nothing live; prefer it where a deploy
# gate on production is not wanted.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/.." && pwd)
# shellcheck source=sre-lib.sh
. "$here/sre-lib.sh"

env_file=${RANZA_ENV_FILE:-/opt/apps/ranza/.env}
if [ -f "$env_file" ]; then
  set -a
  # shellcheck disable=SC1090
  . "$env_file"
  set +a
fi

scheme=${VERIFY_SCHEME:-https}
attempts=${VERIFY_ATTEMPTS:-12}
environment=${VERIFY_ENV:-staging}
pgtap_mode=${VERIFY_PGTAP:-auto}
failures=()
passed=()
body=$(mktemp)
extension_installed_here=0
trap 'rm -f "$body"' EXIT

fail() {
  failures+=("$1")
  echo "FAILED $1" >&2
}

hosts=()
for name in WORKSPACE_HOST PORTAL_HOST STOREFRONT_HOST CONTROL_PLANE_HOST; do
  value=${!name:-}
  if [ -n "$value" ]; then
    hosts+=("$value")
  elif [ "$name" != CONTROL_PLANE_HOST ]; then
    echo "$name is not set (in the environment or in $env_file)" >&2
    exit 2
  fi
done

probe() {
  local url=$1 status="" attempt
  for attempt in $(seq 1 "$attempts"); do
    status=$(curl -sS --max-time 10 -o "$body" -w '%{http_code}' "$url" 2>/dev/null || echo 000)
    [ "$status" = 200 ] && return 0
    [ "$attempt" = "$attempts" ] || sleep 5
  done
  echo "$status"
  return 1
}

echo "== applications"
for host in "${hosts[@]}"; do
  for path in /api/health /api/ready; do
    if status=$(probe "$scheme://$host$path"); then
      passed+=("$host$path")
      echo "ok  $scheme://$host$path"
    else
      fail "$scheme://$host$path answered $status, expected 200"
      # The body says which role failed and why (a classification, never a message).
      head -c 600 "$body" >&2 2>/dev/null || true
      echo >&2
    fi
  done
done

run_pgtap=0
case "$pgtap_mode" in
  1) run_pgtap=1 ;;
  0) ;;
  auto)
    if [ -n "${DIRECT_URL:-}" ] && [ "$environment" != production ]; then run_pgtap=1; fi
    ;;
  *)
    echo "VERIFY_PGTAP must be auto, 1 or 0 (got '$pgtap_mode')" >&2
    exit 2
    ;;
esac

echo "== pgTAP"
if [ "$run_pgtap" = 1 ]; then
  if [ -z "${DIRECT_URL:-}" ]; then
    fail "VERIFY_PGTAP=1 but DIRECT_URL is not set"
  elif ! command -v psql >/dev/null 2>&1 || ! command -v node >/dev/null 2>&1; then
    fail "pgTAP needs psql and node on this machine"
  elif case "$DIRECT_URL" in *:6432/* | *@pgbouncer*) true ;; *) false ;; esac; then
    fail "DIRECT_URL names PgBouncer; point it at the database itself"
  else
    present=$(psql "$DIRECT_URL" -At -c "select count(*) from pg_extension where extname = 'pgtap'" 2>/dev/null || echo unreachable)
    if [ "$present" = unreachable ]; then
      fail "cannot reach the database at DIRECT_URL"
    else
      [ "$present" != 0 ] || extension_installed_here=1
      if (cd "$repo" && node scripts/db-test.mjs); then
        passed+=("pgTAP")
      else
        fail "the pgTAP suites failed against the target database"
      fi
      if [ "$extension_installed_here" = 1 ]; then
        if psql "$DIRECT_URL" -q -v ON_ERROR_STOP=1 -c "drop extension if exists pgtap" >/dev/null; then
          echo "ok  pgTAP extension removed again: the schema is as it was found"
        else
          fail "pgtap was installed by this run and could not be dropped; drop it by hand"
        fi
      fi
    fi
  fi
else
  echo "SKIPPED pgTAP (VERIFY_ENV=$environment, VERIFY_PGTAP=$pgtap_mode): set VERIFY_PGTAP=1 to run it against this database"
fi

echo "== result"
if [ "${#failures[@]}" -gt 0 ]; then
  echo "FAILED ${#failures[@]} check(s), ${#passed[@]} passed:" >&2
  printf '  - %s\n' "${failures[@]}" >&2
  sre_alert post_deploy.verify_failed critical "${environment}:${#failures[@]}-failed" 1
  exit 1
fi
echo "ok  ${#passed[@]} checks passed"
