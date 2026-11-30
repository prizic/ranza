# @ranza/observability

Structured logging, in-process metrics, readiness checks and request
correlation. Cross-cutting infrastructure: it sits below every module, imports
none, and reads no environment — a host decides the log level and the sink and
passes them in (ADR 0006, ADR 0066).

| Export                  | What it is                                                                                         |
| ----------------------- | -------------------------------------------------------------------------------------------------- |
| `createLogger`          | Newline-delimited JSON with recursive redaction, email masking and circular-reference safety       |
| `createMetricsRegistry` | Counters and latency histograms; `snapshot()` is a point-in-time read, not a time series           |
| `checkReadiness`        | Named dependency checks with a time limit each; reports a classification, never a driver's message |
| `resolveRequestId`      | Repeats a safe `x-request-id` or makes a UUID v4                                                   |
| `createHealthPayload`   | The liveness answer                                                                                |
| `redact`                | The redaction used by the logger, for a host that needs it elsewhere                               |

## Redaction

Keys are compared lower-cased with punctuation dropped, so `x-api-key`,
`apiKey` and `API_KEY` are one name. `password`, `token`, `secret`,
`authorization`, `cookie`, `apiKey`, `documentNumber`, `creditCard`, `ssn` and
`tcKimlik` are replaced with `[REDACTED]` whatever their type. Strings are
scrubbed for credentials inside URLs and `Bearer` tokens, and email addresses
keep their local part only (`a@***`).

Strict on purpose: a numeric field called `tokenCount` is redacted too. Counts
belong in the metrics registry.

## Readiness

`ready` means every check passed, `unhealthy` that a critical one failed, and
`degraded` that only a non-critical one did. A check that does not answer within
its limit fails as `timeout`. The report carries a short classification
(`failed:ECONNREFUSED`); the real error goes to `onFailure`, for the host's own
log.
