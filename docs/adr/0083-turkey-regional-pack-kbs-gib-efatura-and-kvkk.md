# 0083. The Turkey pack reports identities, issues fiscal documents and answers KVKK requests without ever holding more than it must

Date: 2026-12-01

Status: Proposed

Builds on [ADR 0012](0012-a-write-is-bounded-by-a-policy-not-a-check.md),
[ADR 0015](0015-money-is-an-integer-a-balance-is-a-sum-and-a-correction-is-a-line.md)
and [ADR 0031](0031-an-audit-record-carries-its-location-and-is-read-by-permission.md).
The design is [`docs/features/turkey-pack/`](../features/turkey-pack/edge-cases.csv).
Its pgTAP suite is `tests/database/turkey_pack.test.sql`; the module is
`packages/ranza/turkey-pack`.

## Context

A Property in Turkey owes three things the rest of Ranza does not: it reports
every Guest's identity to the police system (KBS) when they check in, check out
or change room; it issues e-Arşiv or e-Fatura documents numbered by GİB's rules
for what a Folio bills; and it answers requests under KVKK article 11 within
thirty days, including erasure. Each is a place where a defect is not a bad
screen but an offence, and each touches identity numbers, tax numbers and money.

These are decisions the code now assumes. The owner has not made them.

## Decision

### The pack is a module switched on by five gates, and a Property outside Turkey cannot reach a row of it

Subscription, the `turkey_pack` entitlement, the `turkey_pack` Property
capability, reach of the Property, and one of four permissions of its own
(`compliance.view`, `.kbs`, `.gib`, `.kvkk`, held by Owner and Manager and by no
other shipped role). Every table is in `public` with row-level security forced;
`ranza_app` has `select` only, and every write is an `app.*` security-definer
function that asks its caller the gates, then records an audit record and an
outbox event. The seven new tables are never updated or deleted, the table owner
included, by triggers (SQLSTATE 55000), except the narrow progress a report or a
document makes along its own states.

### The KBS ledger holds a number masked, and the file is rebuilt, not stored

`tr_kbs_dispatches` stores `document_number_masked` and a masked copy of the
XML; `payload_sha256` is the hash of the full payload. The full number is read
only by `app.tr_kbs_identity_for_stay`, which records that it was read and for
which kind of document, never the number. A download rebuilds the XML from the
Guest's record and compares the hash; if the record has moved since, the file is
refused (`payload_changed`) rather than silently different from what was
recorded. Consequence: erasing a Guest leaves nothing in the ledger to erase
(TR-S3-10), and the price is that a report cannot be re-downloaded after its
Guest's particulars change.

### A fiscal document's number is taken in the database, under two locks, and its amounts are recomputed there

The number is `PREFIX + YYYY + 9 digits`. It is allocated under a row lock on
the series and an advisory lock on the Folio, so five people issuing at once get
five numbers with no gap and two issuing for one Folio get one document and one
refusal (`RZF10`, also a unique index). The XML the module builds carries the
placeholder `@@DOCUMENT_NUMBER@@`; the function replaces it and hashes what it
stored. The totals the caller states are recomputed from the Folio inside the
function and refused if they differ (`RZF06`): the screen cannot invoice what the
Folio does not bill. The document mirrors the Folio: charges, the tax posted on
them, and discounts taken off. The Folio posts no tax on a discount, so the
invoice claims none back. A cancelled document keeps its number and amounts; its
Folio may be issued another, which takes the next number.

Fiscal documents are in Turkish lira only (`RZF08`). A Folio in another currency
is read as itself and refused at issue.

### Erasure has one implementation

`app.tr_kvkk_resolve_request` delegates an erasure to `app.anonymize_guest`,
Guest 360's own function, so there is one way to erase a Guest and one audit
record for it. A Guest under a legal hold is not erased and the request closes as
`rejected_legal_hold`; a Guest with an open Folio is refused as Guest 360
refuses (`RZG05`) and the request stays open. Thirty days is a check constraint
on the request, not a default.

### No transport is wired in the host

The module takes a `transport` as a dependency. The composition root supplies
none, so every Property exports files and a person records the authority's
reference. A host that wires one gets `submitKbsDispatch` and
`submitGibDocument`, which record an unreachable service as a failed attempt on
the ledger and not as a thrown error.

## What is not verified

Stated plainly, because the pack looks more certified than it is:

- **The KBS XML (`<KbsBildirim>`) is Ranza's own design.** The real KBS contract
  is published to enrolled facilities; it was not available, and the file will
  need replacing for an integration. The same is true of the HTTP transport,
  which is a sandbox shape and not a certified client.
- **UBL tax codes 0015 (KDV) and 0059 (konaklama vergisi) were recalled, not
  checked** against GİB's code list. Anything else is written 9999.
- **The buyer identifier `11111111111` for an unnamed e-Arşiv buyer is a
  convention** from memory, not read from a specification.
- The unit tests prove the module against these assumptions. They cannot prove
  the assumptions.

## Sabotage

Each boundary of the pgTAP suite was broken in a rolled-back copy and the suite
re-run (the header of `turkey_pack.test.sql` lists them). Red counts:

| Break                                                                 | Red    | What went red                                                                 |
| --------------------------------------------------------------------- | ------ | ----------------------------------------------------------------------------- |
| a. `turkey_pack` capability check removed from `tr_kbs_save_settings` | 8      | TR-S4-02                                                                      |
| b. `compliance.kbs` check removed from `tr_kbs_record_dispatch`       | 1      | TR-S4-01 (found missing: the front desk's `record_dispatch` was not asserted) |
| c. `tr_kbs_dispatches_guard_trg` dropped                              | 4      | TR-S1-12                                                                      |
| d. idempotency lookup removed from `tr_kbs_record_dispatch`           | aborts | TR-S1-09, on the unique key: the second defence                               |
| e. masking removed (number stored whole)                              | 3      | TR-S1-08                                                                      |
| f. `tr_gib_documents_guard_trg` dropped                               | 8      | TR-S2-08                                                                      |
| g. totals check removed from `tr_gib_issue_document`                  | 9      | TR-S2-05                                                                      |
| h. `tr_gib_series_guard_trg` dropped                                  | 4      | TR-S2-11                                                                      |
| i. one-live-per-Folio index dropped                                   | 4      | TR-S2-04                                                                      |
| j. legal-hold branch removed from `tr_kvkk_resolve_request`           | aborts | TR-S3-04, because `anonymize_guest` refuses a hold itself                     |
| k. `anonymize_guest` call replaced by a bare update                   | 7      | TR-S3-05                                                                      |
| l. `compliance.gib` relaxed to `compliance.view` on document reads    | 1      | TR-S2-14                                                                      |
| m. organization clause removed from `tr_kvkk_requests_read`           | none   | see below                                                                     |

**m is a finding, not a pass.** The clause is subsumed by
`has_organization_permission`, which is asked about the row's own Organization,
so the two never diverge and the clause is untested. It stays so that a change to
that helper cannot widen the read unseen. Opening the whole policy
(`using (true)`) does go red on TR-S3-08. d and j abort rather than count: in
both a second defence refuses first, which is the design and not a gap.

The integration suite was broken at three points of the module and each went red
on exactly its test: the `payload_changed` comparison removed (TR-S5-03), a
failed send not recorded on the ledger (TR-S5-08), a transport rejection treated
as an acceptance (TR-S5-16). The browser spec's absence assertion (TR-S5-34)
was shown able to fail by granting the role `compliance.gib`. **Not
sabotaged:** the two-connection concurrency tests (TR-S5-12, TR-S5-13) at the
database level; the pgTAP break i covers the index and the advisory lock was not
removed on its own.

One defect was found by running rather than by reading: the module selected
`void`-returning functions through `$queryRaw`, which Prisma cannot read. Four
functions now go through `$executeRaw`.

## Consequences

- A new Organization sees nothing of the pack until the entitlement and the
  capability are granted (the control plane catalogue lists `turkey_pack`), and
  no shipped role other than Owner and Manager gains a page.
- Audit records for the pack are named `kbs_settings.save`,
  `kbs_identity.read`, `kbs_dispatch.*`, `gib_series.*`, `gib_document.*`,
  `kvkk_retention.set` and `kvkk_request.*`, and open their own tab of the
  compliance screen from the audit log.
- Replacing the KBS XML or wiring a transport changes the module and the
  composition root only. The ledger, the hash and the gates do not move.
- Deferred, in the design table: the real contracts (TR-DEF-01), documents in
  another currency (TR-DEF-02), e-Müstahsil (TR-DEF-03), naming the Guest on a
  ledger row (TR-DEF-04) and a machine-readable KVKK export (TR-DEF-05).
