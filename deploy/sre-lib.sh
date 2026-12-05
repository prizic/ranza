# shellcheck shell=bash
# Sourced by backup-offhost.sh, restore-verify-cron.sh and post-deploy-verify.sh.
# Not executable on its own.
#
# Two things every scheduled job here needs and none should write twice: a way
# to say "this failed" that reaches a person, and a way to leave a timestamp
# that an alert rule can read.

# Escapes a string for the inside of a JSON string literal.
sre_json_escape() {
  printf '%s' "$1" | tr -d '\000-\037' | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g'
}

# POSTs a fixed-shape JSON alert to SRE_ALERT_WEBHOOK_URL:
#
#   sre_alert <event> <severity> <stage> <exit_code>
#
# The body is event, severity, host, stage, exit code and a timestamp, built from
# values the scripts themselves choose. It never carries command output, a path
# to a secret or an error message: those can hold credentials, and the journal
# has them for whoever is allowed to read it. An alert that cannot be delivered
# is reported on stderr and never changes the caller's exit status; the failure
# that triggered it is the thing to preserve.
sre_alert() {
  local event=$1 severity=$2 stage=$3 code=$4 body
  body=$(printf '{"event":"%s","severity":"%s","service":"ranza","host":"%s","stage":"%s","exit_code":%s,"timestamp":"%s"}' \
    "$(sre_json_escape "$event")" "$(sre_json_escape "$severity")" \
    "$(sre_json_escape "$(hostname)")" "$(sre_json_escape "$stage")" \
    "$code" "$(date -u +%Y-%m-%dT%H:%M:%SZ)")
  if [ -z "${SRE_ALERT_WEBHOOK_URL:-}" ]; then
    echo "ALERT NOT SENT (SRE_ALERT_WEBHOOK_URL is unset): $body" >&2
    return 0
  fi
  if ! curl -fsS --max-time 15 --retry 2 --retry-delay 2 \
    -H 'content-type: application/json' -d "$body" -o /dev/null \
    "$SRE_ALERT_WEBHOOK_URL"; then
    echo "ALERT DELIVERY FAILED for $event at stage $stage" >&2
  fi
  return 0
}

# Writes a Prometheus textfile-collector file, atomically, for node_exporter:
#
#   sre_metrics <file-name.prom> <metric lines...>
#
# A directory that is missing or unwritable is a warning, not a failure: losing
# the metric must not turn a good backup into a failed one. The staleness alert
# fires on the missing timestamp, which is the right way to find out.
sre_metrics() {
  local name=$1 dir=${SRE_METRICS_DIR:-/var/lib/node_exporter/textfile_collector} tmp
  shift
  if [ ! -d "$dir" ] || [ ! -w "$dir" ]; then
    echo "WARNING metrics directory $dir is not writable; $name not written" >&2
    return 0
  fi
  tmp=$(mktemp "$dir/.$name.XXXXXX") || return 0
  printf '%s\n' "$@" >"$tmp"
  chmod 644 "$tmp"
  mv "$tmp" "$dir/$name"
}

sre_sha256() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$@"; else shasum -a 256 "$@"; fi
}

sre_sha256_check() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum -c "$@"; else shasum -a 256 -c "$@"; fi
}

# Seconds since the epoch for a backup name's stamp, 20261130T031500Z.
sre_stamp_epoch() {
  local stamp=$1 iso
  iso="${stamp:0:4}-${stamp:4:2}-${stamp:6:2} ${stamp:9:2}:${stamp:11:2}:${stamp:13:2}"
  if date -u -d "$iso" +%s 2>/dev/null; then return 0; fi
  date -u -j -f '%Y-%m-%d %H:%M:%S' "$iso" +%s
}

# A date N days from now as an ISO-8601 UTC string, GNU or BSD date.
sre_days_from_now() {
  date -u -d "+$1 days" +%Y-%m-%dT%H:%M:%SZ 2>/dev/null ||
    date -u -v "+$1d" +%Y-%m-%dT%H:%M:%SZ
}
