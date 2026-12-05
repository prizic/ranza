#!/usr/bin/env bash
# Replaces the replicas of a service without a moment when none can serve:
# start a full set of NEW replicas beside the old ones, wait until every new one
# reports healthy (Traefik sends traffic only to healthy containers), then stop
# and remove the old ones.
#
#   deploy/rollout.sh                      workspace portal storefront
#   deploy/rollout.sh workspace            just that one
#
# `docker compose up -d` alone is NOT this: it recreates every replica of a
# changed service together, so for the seconds a container takes to become ready
# nothing serves. (`update_config` in a compose file is Docker Swarm's, and plain
# Compose ignores it.) The steps around this script (build, migrate, the worker
# and Control Plane, the verification) are in
# docs/runbooks/production-operations.md.
#
# If a new replica does not become healthy within ROLLOUT_HEALTH_TIMEOUT seconds
# (default 180) the new ones are removed and the old ones are left running,
# untouched; the exit status is non-zero.
#
# A migration in the release must be expand-only, because the old replicas run
# against the new schema until the last of them is stopped
# (scripts/migration-expand-only-check.mjs).
#
# Settings, optional: COMPOSE_FILE (docker-compose.prod.yml), RANZA_ENV_FILE
# (/opt/apps/ranza/.env), ROLLOUT_HEALTH_TIMEOUT, ROLLOUT_DRAIN_SECONDS (how long
# an old replica is given to finish what it is doing; default 30).
set -euo pipefail

cd "$(dirname "$0")"
env_file=${RANZA_ENV_FILE:-/opt/apps/ranza/.env}
export COMPOSE_FILE=${COMPOSE_FILE:-docker-compose.prod.yml}
health_timeout=${ROLLOUT_HEALTH_TIMEOUT:-180}
drain=${ROLLOUT_DRAIN_SECONDS:-30}

if [ ! -f "$env_file" ]; then
  echo "$env_file is missing. Set RANZA_ENV_FILE." >&2
  exit 1
fi
if [ "$#" -gt 0 ]; then
  services=("$@")
else
  services=(workspace portal storefront)
fi

compose() { docker compose --env-file "$env_file" "$@"; }

health() {
  docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$1" 2>/dev/null || echo gone
}

for service in "${services[@]}"; do
  old_ids=$(compose ps -q "$service" | sort)
  count=$(printf '%s\n' "$old_ids" | grep -c . || true)

  if [ "$count" -eq 0 ]; then
    echo "== $service has no running replicas: starting it"
    compose up -d --no-deps --wait "$service"
    continue
  fi

  echo "== $service: $count running, adding $count new"
  compose up -d --no-deps --no-recreate --scale "$service=$((count * 2))" "$service"
  new_ids=$(compose ps -q "$service" | sort | grep -vxF "$old_ids" || true)
  new_count=$(printf '%s\n' "$new_ids" | grep -c . || true)
  if [ "$new_count" -ne "$count" ]; then
    echo "FAILED expected $count new $service replicas, found $new_count; leaving the old ones running" >&2
    # shellcheck disable=SC2086
    [ -z "$new_ids" ] || docker rm -f $new_ids >/dev/null
    exit 1
  fi

  deadline=$(($(date +%s) + health_timeout))
  for id in $new_ids; do
    until [ "$(health "$id")" = healthy ]; do
      if [ "$(date +%s)" -ge "$deadline" ] || [ "$(health "$id")" = gone ]; then
        echo "FAILED a new $service replica did not become healthy in ${health_timeout}s; removing the new ones, the old ones keep serving" >&2
        docker logs --tail 30 "$id" >&2 || true
        # shellcheck disable=SC2086
        docker rm -f $new_ids >/dev/null
        exit 1
      fi
      sleep 2
    done
  done

  echo "== $service: new replicas healthy, draining the old"
  for id in $old_ids; do
    docker stop -t "$drain" "$id" >/dev/null
    docker rm "$id" >/dev/null
  done
  compose up -d --no-deps --no-recreate --scale "$service=$count" "$service"
  echo "ok  $service now runs $count replica(s) of the new revision"
done
