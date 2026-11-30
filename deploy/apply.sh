#!/usr/bin/env bash
# Runs on the host, from the source tree deploy/push.sh put there. Builds the
# images, applies migrations, sets the runtime role passwords, starts every
# service, and refuses to report success until every application answers over
# HTTPS and the worker is still running.
set -euo pipefail

root=/opt/apps/ranza
env_file=$root/.env
cd "$(dirname "$0")"

if [ ! -f "$env_file" ]; then
  echo "$env_file is missing. Copy deploy/.env.example there and fill it in." >&2
  exit 1
fi
set -a
# shellcheck disable=SC1090
. "$env_file"
set +a
export RANZA_REVISION=${RANZA_REVISION:-$(cat ../.revision 2>/dev/null || echo dev)}

compose() { docker compose --env-file "$env_file" "$@"; }

echo "== building $RANZA_REVISION"
compose build

echo "== migrating"
compose up -d --wait db
compose up -d migrate
# `wait` returns the container's exit code, so a failed migration stops the
# deploy here — with its own log, because "exited with status code 1" is not
# a reason.
if ! compose wait migrate >/dev/null; then
  compose logs --no-log-prefix migrate >&2
  echo "FAILED migrations did not apply; nothing new was started" >&2
  exit 1
fi
compose logs --no-log-prefix migrate | tail -n 3

# The migrations create the runtime roles without a password; each environment
# supplies its own. Idempotent, and run every time, so the .env on this host is
# the only place a runtime credential lives. The Control Plane's role is set
# only on a host that has been given its password: the service is off until
# COMPOSE_PROFILES says otherwise, and a role nobody connects as stays without
# a password and so cannot log in.
echo "== setting runtime role passwords"
compose exec -T db psql -U ranza -d ranza -q -v ON_ERROR_STOP=1 \
  -v app="$RANZA_APP_PASSWORD" \
  -v auth="$RANZA_AUTH_PASSWORD" \
  -v worker="$RANZA_WORKER_PASSWORD" <<'SQL'
alter role ranza_app    with login password :'app';
alter role ranza_auth   with login password :'auth';
alter role ranza_worker with login password :'worker';
SQL
if [ -n "${RANZA_CONTROL_PLANE_PASSWORD:-}" ]; then
  compose exec -T db psql -U ranza -d ranza -q -v ON_ERROR_STOP=1 \
    -v control_plane="$RANZA_CONTROL_PLANE_PASSWORD" <<'SQL'
alter role ranza_control_plane with login password :'control_plane';
SQL
fi

echo "== starting"
compose up -d --wait --remove-orphans

# Certificates are issued on first contact, so the first deploy of a hostname
# can take Traefik a moment to answer with a real one.
#
# /api/ready is the question a deploy actually has: not "is something answering"
# but "can it reach both of its database roles". It answers 200 when it can and
# 503 when it cannot, with a short classification of what failed, which is
# printed so a failed deploy says which role and why rather than only that.
echo "== verifying"
ready_body=$(mktemp)
trap 'rm -f "$ready_body"' EXIT
for host in "$WORKSPACE_HOST" "$PORTAL_HOST" "$STOREFRONT_HOST"; do
  answered=
  for attempt in $(seq 1 12); do
    status=$(curl -sS --max-time 10 -o "$ready_body" -w '%{http_code}' \
      "https://$host/api/ready" 2>/dev/null || echo 000)
    if [ "$status" = 200 ]; then
      echo "ok  https://$host is ready"
      answered=yes
      break
    fi
    sleep 5
  done
  if [ -z "$answered" ]; then
    echo "FAILED https://$host/api/ready answered $status, expected 200" >&2
    cat "$ready_body" >&2 2>/dev/null || true
    echo >&2
    exit 1
  fi
done

# The Control Plane is verified when the host runs it, by the same question.
if [ -n "${CONTROL_PLANE_HOST:-}" ] && [ -n "${RANZA_CONTROL_PLANE_PASSWORD:-}" ]; then
  answered=
  for attempt in $(seq 1 12); do
    status=$(curl -sS --max-time 10 -o "$ready_body" -w '%{http_code}' \
      "https://$CONTROL_PLANE_HOST/api/ready" 2>/dev/null || echo 000)
    if [ "$status" = 200 ]; then
      echo "ok  https://$CONTROL_PLANE_HOST is ready"
      answered=yes
      break
    fi
    sleep 5
  done
  if [ -z "$answered" ]; then
    echo "FAILED https://$CONTROL_PLANE_HOST/api/ready answered $status, expected 200" >&2
    cat "$ready_body" >&2 2>/dev/null || true
    echo >&2
    exit 1
  fi
fi

# /api/ready proves both roles can run a query. It cannot prove ranza_auth holds
# the grants on the credential tables, and a sign-in for an account that does not
# exist has to read them to say so: 401 means the application can reach its
# credentials, 500 means it cannot.
for host in "$WORKSPACE_HOST" "$PORTAL_HOST"; do
  status=$(curl -sS --max-time 10 -o /dev/null -w '%{http_code}' \
    "https://$host/api/auth/sign-in/email" \
    -H 'content-type: application/json' -H "origin: https://$host" \
    -d '{"email":"nobody@deploy.invalid","password":"not-a-password"}')
  if [ "$status" != 401 ]; then
    echo "FAILED https://$host cannot reach its auth database (sign-in answered $status, expected 401)" >&2
    docker logs "ranza-$([ "$host" = "$WORKSPACE_HOST" ] && echo workspace || echo portal)" --tail 20 >&2
    exit 1
  fi
  echo "ok  https://$host reaches ranza_auth"
done

# The worker has no port to probe. It exits non-zero when it refuses its
# connection (apps/worker/src/composition.ts) and Docker restarts it, so
# "running" alone proves nothing: a crash loop is running about half the time.
# The same start time five seconds later is what proves it survived its own
# boot checks — and its last lines say what it decided.
started=$(docker inspect -f '{{.State.StartedAt}}' ranza-worker)
sleep 5
if [ "$(docker inspect -f '{{.State.Status}} {{.State.StartedAt}}' ranza-worker)" != "running $started" ]; then
  echo "FAILED worker did not survive its boot checks:" >&2
  docker logs ranza-worker --tail 20 >&2
  exit 1
fi
docker logs ranza-worker --tail 3
# Its own line says it started; a worker that refused its connection says that
# instead, as `worker.start_failed`, and restarts.
if docker logs ranza-worker 2>&1 | grep -q '"event":"worker.start_failed"'; then
  echo "FAILED worker reported worker.start_failed" >&2
  exit 1
fi

# Images are tagged per commit, so a superseded deploy leaves four of them
# behind; a host whose disk fills with old builds is a fleet failure this
# repository has watched happen elsewhere. Rolling back is checking out the
# commit and deploying it, which the build cache makes quick.
echo "== removing superseded images"
# `|| true`: on a re-run of the same revision there is nothing to remove, and
# grep reports an empty selection as a failure.
superseded=$(docker images --format '{{.Repository}}:{{.Tag}}' |
  grep -E '^ranza-(migrate|workspace|portal|storefront|control-plane|worker):' |
  grep -v ":$RANZA_REVISION\$" || true)
[ -z "$superseded" ] || echo "$superseded" | xargs docker image rm >/dev/null
docker image prune -f >/dev/null

echo "== deployed $RANZA_REVISION"
