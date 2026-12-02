# 0074. A file is a row that names bytes in an object store, and a task is a platform row any department may be asked to work

Date: 2026-11-30

Status: Accepted — approved by Albaraa Zain on 2026-12-02 (local approver override)
Builds on [ADR 0006](0006-modules-take-dependencies-by-injection.md),
[ADR 0012](0012-a-write-is-bounded-by-a-policy-not-a-check.md),
[ADR 0018](0018-the-worker-has-its-own-role-and-its-own-context.md),
[ADR 0027](0027-the-worker-ends-a-session-through-one-function-and-no-grant.md),
[ADR 0043](0043-an-export-is-a-record-the-worker-reads-for-its-requester-as-they-are-now.md)
and [ADR 0069](0069-platform-notifications-and-account-recovery.md).
The rows are
[`docs/features/files/edge-cases.csv`](../features/files/edge-cases.csv) (`FL`)
and [`docs/features/tasks/edge-cases.csv`](../features/tasks/edge-cases.csv) (`TK`).

## Context

Three things that wanted a file each kept it as bytes in a database column. A
data export (ADR 0043) holds its whole CSV in `data_exports.file_content`; a
brand logo (RANZ-47) holds up to 512 KB in `organization_brand_logos.content`; a
work order could carry no photograph at all, though a person reporting a leak is
holding a phone. A column is a poor place for a file: every read of the row
drags the bytes, a backup carries them, a 10 MB photograph on a work order would
be 10 MB inside a hot table, and there is no expiry short of deleting the row.

Separately, a Staff Member who needs another department to do something (the
desk asks maintenance for a light, housekeeping asks the desk to move a guest)
had no place to say so but a message outside the product, and a shift that
ended had no note the next one was sure to read. Blueprint 5.17 names both.

## Decision

### 1. A file is a row that says where its bytes are, in a platform module

`packages/platform/files` owns the `files` schema. `files.objects` is one row per
stored file: where the bytes are (`storage_driver`, `bucket`, `object_key`), what
they are (`filename`, `content_type`, `size_bytes`, `sha256`), who stored them,
and when they may go (`retention_until`, `deleted_at`). `files.access_logs` is
append-only: one row per upload, download and delete. The module knows no
hospitality word and decides nothing about what a file is _for_; a host names a
`purpose` and its own table (an attachment, an export, a logo) carries the
permission.

The row is never deleted and what it says about the bytes is never rewritten, by
anybody including the owner role (triggers). The only thing added afterwards is
`deleted_at`, once. An object key is `${organizationId}/${purpose}/${id}`, so the
bytes of two Organizations cannot meet even in one bucket.

### 2. Three stores behind one interface, and the S3 one signs for itself

`s3` (AWS S3, R2, MinIO, Supabase Storage), `local` (a directory) and `memory`
(tests). The S3 store signs Signature Version 4 with `node:crypto` and sends with
`fetch`; no SDK enters the dependency graph. It is checked against AWS's own
published vectors and against a server that verifies signatures.

It has a timeout on every request, three attempts with bounded jittered backoff
on a network error, a timeout, a 5xx, a 408 or a 429, no retry on another 4xx,
and a circuit breaker that leaves a failing store alone for thirty seconds and
then lets one probe through. A refusal (403, 404) proves the store is up and
does not count against the circuit. A write is sent with its hash and the bytes
are checked against that hash first; a read is checked against the hash on the
row and stops at the size on the row, whatever the server says it is sending.

The local store refuses a key that climbs, a symlink that leads out of the root,
and a sibling directory that shares the root's name as a prefix, and writes
through a temporary file that is synced and renamed.

### 3. A host reads its environment; no module does

`FILES_*` variables are parsed in `packages/config` (`resolveFilesStorage`),
which fails fast and names the variables and never their values. None set means
`none`, and every host keeps files the old way: an export in its row, a logo in
its row, a work order that takes no attachment and says so. The setting ships
disabled so an app never fails to start for lack of a bucket.

### 4. The worker has no grant and reaches files through five functions

`ranza_worker` holds no privilege on `files.objects` or `files.access_logs`. It
lists what is due (`list_expired_objects`, ids only, across Organizations),
then, inside one Organization's worker context per file, reads its location,
removes the bytes, and marks the row (`mark_object_deleted`, true once). A job
that produces a file registers it through `worker_register_object`. A file
recorded in a store the process does not hold is left alone and counted: marking
it removed would be a lie. Each function names its worker context before it
touches a row (ADR 0027).

### 5. Links to files are proved by their own triggers, because a key may not span the schema

Prisma cannot introspect a foreign key into another schema (P4002), so the
`files` and `tasks` schemas stay out of `schema.prisma` and nothing in `public`
has a foreign key to `files.objects`. Each link proves what a key would:
`maintenance_attachments` (purpose, same Property, JPEG/PNG/WebP/PDF, at most 10
MB, not removed, one attachment per file, never changed), brand logos (hash,
size and type must be the file's own, purpose `brand_logo`, same Organization,
in the store or the row and never both), and data exports (`file_object_id` or
`file_content`, never both; ready needs one). Three `app.*` definers complete and
read a stored export.

### 6. Reach, and what a Resident reads

A row with a place is read and written by whoever reaches the place; a row with
none by whoever reaches the whole Organization. A write is bounded by a policy
and a column grant: a request may record `deleted_at` and nothing else. The log
is held back for `audit.read`. A Resident reads the record of one purpose, the
brand logo of their own Organization, through their own policy (ADR 0009) and
never through a widening of the Staff one. Attachments have no Resident policy.

### 7. Uploads go through a route handler

A server action's body limit is 4 MB and an attachment may be 10 MB, so the
upload is a route handler. The module reads the bytes' own signature and stores
the type they have, not the type the browser sent.

### 8. Tasks are a platform row; a handover is written once

`packages/platform/tasks` owns the `tasks` schema: `tasks.items`, an append-only
`tasks.comments`, and `tasks.shift_handovers`. A task has a title, one of seven
departments, a priority, a status (open, in progress, blocked, done, cancelled),
an optional due moment, an optional assignee who must reach the place, and
optionally the `source_type` and `source_id` the host attached it to. A task is
never deleted: one that is not wanted is cancelled with a reason, and blocking
needs one too. A handover is written once, carries the department's active high
and urgent tasks unless its author names others, and can be acknowledged once, by
somebody other than its author. Author, creator, completer and acknowledger are
stamped by triggers from `app.current_user_id()`.

The permissions are `tasks.view`, `tasks.manage` and `tasks.handover`, held by
owner, manager and front desk; housekeeping reads and works tasks. Tasks is
Platform Core, so no Organization buys it and no Property switches it on, and
the adapter `packages/adapters/ranza-tasks` translates between the two vocabularies.

## Consequences

- A host that sets nothing is unchanged. A host that sets `FILES_STORAGE_DRIVER`
  stores new exports, logos and attachments in the store; existing rows keep
  their bytes in the row and read as before.
- An S3 outage makes attachments and stored exports fail with a store error and
  nothing else. The circuit stops the failure from taking the request's time.
- A request-written file can be orphaned: the bytes are stored first and taken
  out again if the row is refused, but a process that dies between the two
  leaves an object with no row. It is unreachable and holds no secret a person
  can ask for, and a reconciliation sweep is left as a follow-up (FL-S1-65).
- Replacing a brand logo removes the old object inside the same transaction as
  the save. If the store refuses the removal the save rolls back and the old
  logo stays, which is the safer failure.
- Every thumbnail of an attachment writes a download access record. That is
  accurate and noisy; a quieter policy for images is a product decision.
- `docs/features/files` and `docs/features/tasks` rows are all `proposed` until
  the owner approves them on the pull request.

## Known weakness, proposed fix

`objects_insert_reach` and `objects_update_reach` admit any member with reach,
because the permission lives in the host table that names the file and the
`files` module cannot know what a purpose means. A member who can run SQL as
`ranza_app` could therefore create a file nothing references or mark an
unreferenced one removed. The application never exposes either, and a file that
something references is protected by that table's own trigger. The fix is a
purpose-to-permission map in the database, which would make the module know the
host's permissions and so belongs in a later ADR (FL-S1-65).

## Not decided here

- Virus scanning of uploads. The type allowlist and signature check stop a page
  being stored as a picture; they do not stop a malicious PDF.
- Image resizing or thumbnails.
- Signed, expiring download URLs straight from the store, instead of streaming
  through the application.
- Multi-part upload above 50 MiB.
