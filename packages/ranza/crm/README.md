# @ranza/crm

Customers (blueprint 5.12, ADR 0080): corporate and agency accounts with agreed terms, the record of what each Guest agreed to be written to, saved segments, campaigns, interactions and Guest feedback.

## What this module owns

The `crm_accounts`, `crm_account_guests`, `crm_account_booking_groups`, `guest_marketing_consents`, `crm_segments`, `crm_campaigns`, `crm_campaign_recipients`, `crm_interactions` and `crm_feedback` tables, their constraints, row-level security policies and the security-definer functions that write them, in
[`prisma/migrations/20260916022000_crm_accounts_consent_segments_and_feedback`](../../../prisma/migrations/20260916022000_crm_accounts_consent_segments_and_feedback/migration.sql),
[`…022100_crm_commands`](../../../prisma/migrations/20260916022100_crm_commands/migration.sql) and
[`…022200_crm_audience_campaign_send_and_erasure`](../../../prisma/migrations/20260916022200_crm_audience_campaign_send_and_erasure/migration.sql),
which state the end state. The design is [`docs/features/crm/`](../../../docs/features/crm/edge-cases.csv) and [ADR 0080](../../../docs/adr/0080-crm-corporate-accounts-campaigns-and-cross-module-analytics.md).

## Invariant: a campaign writes only to a Guest who agreed

Nothing here weakens this, and no setting reaches it. `app.send_crm_campaign` decides every recipient once, in one transaction, in this order, and records the decision whether or not a message follows:

1. an erased Guest is `skipped_anonymized`;
2. a Guest whose latest row in `guest_marketing_consents` for the campaign's channel is not a grant (or who has none) is `skipped_no_consent`;
3. a Guest with nowhere to be written is `failed`;
4. anyone else is `dispatched`, and only then is a message queued.

The consent log is append-only: a grant and a withdrawal are both rows, the latest decides, and not even the table's owner can edit or delete one. On email, the profile flag `guests.marketing_consent` must also be set (`record_guest_marketing_consent` keeps the two together); SMS is the log alone. Erasing a Guest appends a withdrawal on every channel.

## Contract

```ts
import { createCrmModule } from "@ranza/crm";

const crm = createCrmModule({ db });
await crm.listAccounts(userId, organizationId);
await crm.createAccount(userId, organizationId, input); // creditLimitMinor is a string of minor units, never a float
await crm.linkGuest(userId, accountId, guestId, roleLabel);
await crm.recordConsent(userId, guestId, "email", true, "front_desk_form");
await crm.createSegment(
  userId,
  organizationId,
  propertyId,
  name,
  description,
  criteria,
);
await crm.previewAudience(
  userId,
  organizationId,
  propertyId,
  criteria,
  "email",
); // exact counts, in the same four buckets a send uses
await crm.createCampaign(
  userId,
  organizationId,
  propertyId,
  segmentId,
  name,
  "email",
  words,
);
await crm.sendCampaign(userId, campaignId); // needs crm.send_campaigns, which drafting does not
await crm.recordFeedback(
  userId,
  propertyId,
  stayId,
  guestId,
  5,
  "overall",
  comment,
);
```

Every command takes the acting user first and runs in their request context. A command that does not happen throws `CrmRefusedError` with a `reason`; anything else is a defect or an outage and is the host's to report.

## Rules

- Receives its client; never reads the environment or `process.env` (ADR 0006).
- Row-level security is the boundary. Permissions are `crm.view`, `crm.manage` and `crm.send_campaigns`; each is asked together with reach and the `crm` capability (blueprint 3.5). A row with no Property is the Organization's and needs whole-Organization reach.
- Every writer is a security-definer function that asks all five gates itself and writes its own audit record and outbox event. Application roles have no write grant on any table here.
- An absent record and one the caller cannot reach are the same answer (`not_permitted`).
- Audit and outbox carry ids, enum values and counts. Never an address, a name or a word of a message.
- Money is whole minor units (ADR 0015).
- A campaign is sent in the Organization's `default_locale`; words in that language are required. Other languages are kept for the day it changes.
- SMS is sent only where the worker has an SMS transport configured. Without one the queued message fails as `no_transport`, which is recorded rather than lost (CR-S3-14).
