# Observability for the production host

Logs out, metrics derived from them, and the alert rules that read both. Nothing
here runs inside the compose project: it is what an external monitoring host (or
the same host's own agents) is pointed at.

| File              | What it is                                                                                                                |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `vector.toml`     | Ships the containers' JSON logs to Loki or VictoriaLogs after scrubbing credentials, and exposes four log-derived metrics |
| `alerts.yml`      | Prometheus / vmalert rules: availability, worker, dead letters, webhooks, backups, restore drill                          |
| `alerts.test.yml` | `promtool test rules` cases for those rules: a healthy series stays quiet, a stopped, absent or failing one fires         |

Checked while writing them: `promtool check rules` (10 rules), `promtool test rules`
(15 cases; changing two thresholds makes them fail), `vector validate` and
`vector test` (three unit tests, one of which fails when a pattern is removed
from the scrub). Not checked: a live Loki, Prometheus or vmalert receiving them.

Vector's exporter drops a series that has not been updated for
`flush_period_secs`. Its default, 60 seconds, equals the worker's heartbeat
interval, so `vector.toml` sets ten minutes; leave it above the longest window in
`alerts.yml`. One limit that cannot be fixed in the rules: a counter that first
appears already at N has no earlier sample, so `increase()` does not count the
failures it arrived with. The first burst after a quiet period is under-counted
by one event (`alerts.test.yml` pins this).

## Where every alert gets its signal

A rule that watches a metric nobody produces never fires and looks fine. Each one
below names its source.

| Alert                             | Fires when                                      | Signal and where it is produced                                                                                          |
| --------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `RanzaNotReady`                   | `/api/ready` is not 200 for 2 minutes           | `probe_success{job="ranza-ready"}`: blackbox_exporter probing each public host (scrape config below)                     |
| `RanzaWorkerHeartbeatMissing`     | no `worker.heartbeat` for 3 minutes             | `ranza_worker_heartbeat_total`: Vector counts the worker's heartbeat line (`apps/worker`, once a minute)                 |
| `RanzaDeadLetters`                | `deadLetters > 0` for 5 minutes                 | `ranza_worker_dead_letters`: Vector reads `meta.deadLetters` from that same line                                         |
| `RanzaWebhookDeliveryFailures`    | more than 5 `webhook.delivery_failed` in 10 min | `ranza_webhook_delivery_failed_total`: Vector counts the worker's `webhook.delivery_failed` line                         |
| `RanzaLogShipperDown`             | Vector is not scraped for 3 minutes             | `up{job="vector"}`: Prometheus scraping Vector's `127.0.0.1:9598`                                                        |
| `RanzaOffhostBackupStale`         | no off-host backup success for 26 hours         | `ranza_backup_offhost_last_success_timestamp_seconds`: `deploy/backup-offhost.sh` via node_exporter's textfile collector |
| `RanzaOffhostBackupLastRunFailed` | the last attempt failed                         | `ranza_backup_offhost_last_run_success`: same script                                                                     |
| `RanzaRestoreVerifyFailed`        | the weekly drill failed                         | `ranza_restore_verify_last_run_success`: `deploy/restore-verify-cron.sh`, on the verification runner                     |
| `RanzaRestoreVerifyStale`         | no drill success for 8 days                     | `ranza_restore_verify_last_success_timestamp_seconds`: same script                                                       |
| `RanzaRestoreVerifySkippedPgtap`  | the last drill ran without pgTAP                | `ranza_restore_verify_pgtap_ran`: same script                                                                            |

`ranza_log_errors_total` (every `level: error` line, by service) is exported too
but has no rule yet: what rate of errors is abnormal is a number to choose once
there is traffic to measure it against.

The scripts' own failures also post a JSON body to `SRE_ALERT_WEBHOOK_URL`
(`deploy/sre.env.example`), so a failed backup reaches a person even where
Prometheus is not set up. That is the faster path; the rules above are the one
that notices a script that never ran at all.

## Wiring it up

**Vector.** On the production host, with read access to the Docker socket, which
is root-equivalent: run it as its own container and give it nothing else.

```sh
docker run -d --name vector --restart unless-stopped \
  -e LOKI_ENDPOINT=http://loki.internal:3100 \
  -v /var/run/docker.sock:/var/run/docker.sock:ro \
  -v /var/lib/vector:/var/lib/vector \
  -v /opt/apps/ranza/src/deploy/observability/vector.toml:/etc/vector/vector.toml:ro \
  --network host timberio/vector:0.43.1-alpine --config /etc/vector/vector.toml
```

**Prometheus.** Three jobs: Vector, node_exporter (with
`--collector.textfile.directory=/var/lib/node_exporter/textfile_collector`) and
the blackbox probe.

```yaml
scrape_configs:
  - job_name: vector
    static_configs: [{ targets: ["<production-host>:9598"] }]
  - job_name: ranza-ready
    metrics_path: /probe
    params: { module: [http_2xx] }
    static_configs:
      - targets:
          - https://<WORKSPACE_HOST>/api/ready
          - https://<PORTAL_HOST>/api/ready
          - https://<STOREFRONT_HOST>/api/ready
          - https://<CONTROL_PLANE_HOST>/api/ready
    relabel_configs:
      - { source_labels: [__address__], target_label: __param_target }
      - { source_labels: [__param_target], target_label: instance }
      - { target_label: __address__, replacement: "<blackbox-host>:9115" }
```

Vector's metrics listener is on loopback; scrape it through the host's own agent
or a private network, not a public port. Where the restore drill runs on a
separate runner, that runner needs its own node_exporter job.

## What the scrub does and does not do

It removes the value of any JSON key containing `authorization`, `cookie`,
`api_key`, `password`, `secret`, `token`, `session` or `csrf`, and any
`Bearer …` string, from every line. It does not read free text: a secret
written into a message sentence is not found. The applications' logger is the
first defence (`packages/observability`); this is the second.
