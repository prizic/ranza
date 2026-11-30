# @ranza/platform-files

Somewhere to keep files that is not a database column: a record of each stored
file, three stores that hold the bytes, and the checks that make a file the one
that was stored (blueprint 9.8, ADR 0074).

A reusable module. It does not know what a file is _for_: a host names a
`purpose` and maps it to the permission that may fetch the bytes.

## What it holds

The `files` schema, written by `prisma/migrations/20260916019000_platform_files_foundation`:

- `files.objects`: one row per stored file. Where the bytes are (`storage_driver`,
  `bucket`, `object_key`), what they are (`filename`, `content_type`,
  `size_bytes`, `sha256`), who stored them (stamped by the database from the
  acting user, never supplied), when they may go (`retention_until`) and whether
  they have (`deleted_at`). A row is never deleted and what it says about the
  bytes is never rewritten; only the removal of the bytes is recorded afterwards.
- `files.access_logs`: append-only. One row per upload, download and delete, so
  "who fetched that" has an answer that survives the file. Readable with
  `audit.read`.
- Five functions for the worker, which holds no grant on either table:
  `list_expired_objects`, `expired_object_location`, `mark_object_deleted`,
  `worker_register_object` and `worker_object_location`. Each names the worker's
  Organization before it touches a row.

A place is an opaque `scope_id` inside the Organization (or none, for the whole
of it), and a person is a user id. What those are is the host's to say.

## Contract

```ts
const files = createFileService({ store });

// In the caller's transaction, which carries the acting user.
const stored = await files.uploadWithin(tx, {
  organizationId,
  scopeId, // a place, or null for the whole Organization
  purpose: "maintenance_attachment", // lower case and underscores
  filename, // as a browser sent it; the directory part is dropped
  contentType, // checked against the list below, never taken on trust
  body, // Uint8Array
  allowedContentTypes: ["image/jpeg", "image/png"],
  maxBytes: 10 * 1024 * 1024, // narrower than the 50 MiB every store holds
});

const { file, body } = await files.downloadWithin(tx, stored.id); // logs the download
await files.deleteWithin(tx, stored.id); // marks it, then removes the bytes
```

An upload stores the bytes first and the row second, and takes the bytes out
again if the row is refused, so a policy that says no does not leave a file
behind. A download says not found for a row the policies hide, and refuses
bytes whose hash is not the one on the row.

The module never decides who may see a file beyond the reach the policies give.
The host's own table (an attachment, an export, a logo) carries the permission,
and a host reads that row first.

## Stores

| Driver   | For                                                        |
| -------- | ---------------------------------------------------------- |
| `s3`     | Production: AWS S3, Cloudflare R2, MinIO, Supabase Storage |
| `local`  | A directory on one machine; a development setup            |
| `memory` | Tests                                                      |

`createObjectStore(configuration)` builds the one a host's environment names, or
nothing when it names none. Reading that environment is the host's job
(`resolveFilesStorage` in `@ranza/config`), because no module here may.

### The S3 store

Signs with Signature Version 4 using `node:crypto` and sends with `fetch`; there
is no SDK to carry. Path-style addressing is the default for a custom endpoint;
virtual-hosted style is available for AWS.

- Every request has a timeout (10 s).
- A network error, a timeout, a 5xx, a 408 or a 429 is tried again, up to three
  times, after a delay of a random fraction of `100 ms × 2^(attempt − 1)` capped at 2 s.
- Any other 4xx is the answer and is not repeated.
- After five failures in a row the circuit opens for thirty seconds and every
  call fails at once with `StoreUnavailableError`; then one request is let
  through, and its answer closes or reopens the circuit. A refusal (403, 404)
  proves the store is up and does not count against it.
- A write is sent with its `x-amz-content-sha256` and the bytes are checked
  against the hash first. A read is checked against the hash on the row and
  stops at the size on the row, whatever the server says it is sending.

### The local store

A key is `/`-separated segments of `[a-z0-9._-]`, none of them `.` or `..`. The
path it names must be inside the root after symlinks are resolved, so a link
that leads out, or a sibling directory that shares the root's name as a prefix,
is refused. A write goes to a temporary file opened exclusively, is synced, and
is renamed into place.

## Retention

`createRetentionSweeper({ db, store })` is the worker's half. It asks the
database which files are past `retention_until`, and for each one enters that
file's Organization, removes the bytes and marks the row. A file that lives in a
store this process does not hold is left alone and reported: marking it removed
would be a lie.

## Boundaries

- No `process.env`, no database connection of its own: the host hands both in.
- No Ranza vocabulary, enforced by `scripts/dependency-boundaries.mjs`.
- A key may not span the `files` schema, so nothing in `public` has a foreign key
  to `files.objects`: each link (an export, a logo, an attachment) proves what a
  key would in its own trigger or function.
