# @ranza/resources

Bookable things that are not rooms (blueprint 5.19, ADR 0085): a meeting room, a
parking bay, a cabana, booked by the slot, optionally charged to an in-house
Stay's Folio.

[ADR 0085](../../../docs/adr/0085-loyalty-upsells-bookable-resources-public-api-and-webhook-encryption.md)
says why it is shaped this way;
[`docs/features/loyalty-resources-api/`](../../../docs/features/loyalty-resources-api/edge-cases.csv)
says what it owes.

## What this module owns

`bookable_resources`, `resource_bookings`, and the `app.save_bookable_resource`,
`app.book_resource` and `app.set_resource_booking_status` definers, in
[`20260916024700`](../../../prisma/migrations/20260916024700_bookable_resources/migration.sql).

A resource is **not** an Accommodation Unit and shares no key with one: nothing
that counts rooms, prices nights or sells a bed can count it. Two confirmed
bookings of one resource cannot overlap, by an exclusion constraint on
`tstzrange(starts_at, ends_at, '[)')`, so a booking that ends at 11:00 and one
that starts at 11:00 sit side by side, and a race ends with one booking and one
`slot_taken`, whoever writes.

## Contract

```ts
import { createResourcesModule } from "@ranza/resources";

const resources = createResourcesModule({ db }); // ranza_app, never a privileged role

await resources.book(userId, {
  resourceId,
  bookedForName,
  startsAt,
  endsAt,
  stayId,
  note,
});
await resources.setBookingStatus(userId, bookingId, "cancelled"); // reverses the Folio charge
```

A refusal is a `ResourceRefusedError` with a `reason`; the database's SQLSTATE is
the contract, never the text of its message.

## Rules

- Receives its client; never reads the environment (ADR 0006).
- Row-level security and the functions' own checks are the boundary; this
  module checks no permission.
- A booking is cancelled or completed, never deleted.
