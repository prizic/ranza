# @ranza/turkey-pack

The Turkey regional capability pack (blueprint 10.1, ADR 0083): police identity
reporting (KBS), e-Arsiv and e-Fatura documents issued from a Folio (GIB), and KVKK
retention and data-subject requests.

## What this module owns

The `tr_kbs_settings`, `tr_kbs_dispatches`, `tr_gib_series`, `tr_gib_documents`,
`tr_gib_document_events`, `tr_kvkk_retention_policies` and `tr_kvkk_requests` tables,
their constraints, triggers, policies and the `app.tr_*` functions that write them, in
[`…023500`](../../../prisma/migrations/20260916023500_turkey_pack_kbs_police_identity_reporting/migration.sql),
[`…023600`](../../../prisma/migrations/20260916023600_turkey_pack_gib_fiscal_documents/migration.sql) and
[`…023700`](../../../prisma/migrations/20260916023700_turkey_pack_kvkk_compliance/migration.sql).
The design is [`docs/features/turkey-pack/`](../../../docs/features/turkey-pack/edge-cases.csv)
and [ADR 0083](../../../docs/adr/0083-turkey-regional-pack-kbs-gib-efatura-and-kvkk.md).

## Who may reach it

All five gates of blueprint 3.5: the subscription, the `turkey_pack` entitlement, the
`turkey_pack` capability on the Property, the Property's reach, and a `compliance.*`
permission. No shipped role other than `owner` and `manager` holds one, so no existing
Organization gains a page by this module existing.

| Permission        | Reads                                     | Writes                               |
| ----------------- | ----------------------------------------- | ------------------------------------ |
| `compliance.view` | KBS settings, series, retention, requests | nothing                              |
| `compliance.kbs`  | + the KBS queue and ledger                | settings, reports                    |
| `compliance.gib`  | + fiscal documents                        | series, issue, send, cancel          |
| `compliance.kvkk` | + requests                                | retention, open and answer a request |

## Invariants

- **A fiscal document is never changed.** Its number, ETTN, amounts and XML cannot be
  updated by anyone, the table owner included; only its status moves, along legal
  transitions, and a cancellation keeps the number. It is never deleted.
- **A number is allocated once and in order.** `PREFIX + YYYY + nine digits`, taken under
  a lock on the series row and a lock on the Folio, so two people issuing at once end with
  one document and one refusal, and no number is skipped or reused.
- **The ledger holds no full identity number.** A KBS report is recorded with the number
  masked and the hash of the report as sent. The number is read, audited without its
  value, only to build or to check a report.
- **Nothing is erased here.** A KVKK erasure is carried out by `app.anonymize_guest`, the
  one erasure Guest 360 has; a legal hold closes the request as `rejected_legal_hold`.
- **Money is integer minor units.** No float is formed between a Folio line and the XML.
  Only lira (`TRY`) Folios are issued.

## Contract

```ts
import { createTurkeyPackModule } from "@ranza/turkey-pack";

const pack = createTurkeyPackModule({ db, transport }); // transport is optional
await pack.saveKbsSettings(userId, {
  propertyId,
  facilityCode,
  facilityType,
  endpointMode,
  enabled,
});
const dispatchId = await pack.prepareKbsReport(userId, stayId, "check_in");
const { xml } = await pack.kbsFile(userId, dispatchId);
await pack.recordKbsOutcome(userId, dispatchId, {
  status: "acknowledged",
  reference,
});

const preview = await pack.invoicePreview(userId, folioId);
const documentId = await pack.issueGibDocument(userId, {
  folioId,
  seriesId,
  buyerName,
  buyerTaxId,
  buyerTaxOffice,
  idempotencyKey,
});
await pack.cancelGibDocument(userId, documentId, "reason");

await pack.setKvkkRetention(userId, {
  organizationId,
  category,
  retentionDays,
  legalBasis,
});
await pack.openKvkkRequest(userId, { guestId, requestType, receivedOn, note });
await pack.resolveKvkkRequest(userId, requestId, "fulfilled", note);
```

A refusal is a `TurkeyPackRefusedError` with a `reason`, and a bad input a
`TurkeyPackInputError` with a `field`; the host chooses the words.

## What it does not know

The element names of the KBS XML are Ranza's own; the real KBS contract is published to
enrolled facilities and has not been checked. The UBL-TR tax codes (`0015` KDV, `0059`
accommodation tax) were recalled and not checked against GIB's code list. The HTTP
transport is a sandbox shape, not a certified integration with GIB or KBS. ADR 0083
lists each of these, and each is a decision for the owner before a Property relies on it.

## Rules

- `deps` carries the database client and, optionally, a transport. Nothing here reads
  `process.env`, so the module cannot open a connection or find an endpoint by itself.
- The transport is injected with its own `fetch`, clock and sleep; a test needs no network.
