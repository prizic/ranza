# @ranza/platform-files

Kept because a module is the unit of extraction: when this one is published or
ported, this file is what a new consumer reads first (blueprint 9.10).

Versions begin at the first publication, not before — see
[ADR 0011](../../../docs/adr/0011-module-anatomy-is-earned.md). Until then
everything lands under Unreleased.

## Unreleased

### Added

- The `files` schema: `files.objects` (where a file's bytes are, their size and
  SHA-256, who stored them and when they may go) and the append-only
  `files.access_logs` (who uploaded, downloaded and deleted), with reach to the
  place the file belongs to and a Resident's read of one purpose, `brand_logo`
  (ADR 0074).
- Three stores behind one `ObjectStore` interface: an S3-compatible store that
  signs its own Signature Version 4 requests (no SDK), a local-disk store, and
  an in-memory one for tests.
- The S3 store's resilience: a timeout on every request, up to three attempts
  with exponential backoff and jitter on a network error, a timeout, a 5xx, a
  408 or a 429, no retry on any other 4xx, and a circuit breaker that leaves a
  failing store alone for a cooldown and then lets one probe through.
- Integrity: the SHA-256 is checked before a write is sent and again on every
  read, and a read is bounded by the size the record says, declared or not.
- The local store's path defence: a key-segment allowlist, a canonical-path
  check that is not fooled by a sibling directory sharing a prefix, `realpath`
  checks that refuse a symlink leading out of the root, and a temp file that is
  fsynced and renamed into place, so a reader never sees half a file.
- `createFileService`: `uploadWithin`, `describeWithin`, `downloadWithin`,
  `deleteWithin` and `abandon`, each inside the caller's transaction, with the
  access log written by the same call. A job with no acting user uploads through
  `files.worker_register_object` instead of the table.
- `createRetentionSweeper`: removes the bytes of files past their retention, one
  worker context per file, leaving a file that lives in another store alone and
  saying so.
- `createObjectStore` and the `FilesStorageConfiguration` a host reads from its
  own environment; `none` keeps the old way of storing files.
