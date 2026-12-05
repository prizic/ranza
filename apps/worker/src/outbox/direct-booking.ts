import { queueDirectBookingEmail } from "@ranza/adapter-notifications";
import type { OutboxSubscription } from "@ranza/platform-outbox";

/**
 * A booking made on the storefront is written to the person who made it
 * (SF-DEF-02, NT-DEF-01).
 *
 * It holds no rule of its own (ADR 0016). Whether there is anyone to write to,
 * in which language, and what to say are answered by
 * `app.direct_booking_notification_details()` from rows the event can name but
 * not rewrite: the payload is a snapshot any member of the Organization may
 * publish, so only the reservation id is taken from it and everything else is
 * read. A reservation that is not a storefront booking of this Organization
 * answers no row, and no row is no email.
 *
 * A confirmation for an instant booking and a "we received your request" for a
 * request-only one are different promises; the booking's own mode decides, and
 * the guest is never told a room is held that the Property has not agreed to.
 *
 * Every failure is a throw: the dispatcher records it, retries on its schedule
 * and leaves the event dead rather than delivered, so a lost email is a dead
 * letter an operator can see and not a booking nobody wrote to. One email per
 * booking is the queue's own idempotency, `direct_booking:<reservation>`.
 */

/** Stable forever: `outbox.deliveries` is keyed on it (ADR 0017). */
const CONSUMER = "notifications.writeToGuestOnDirectBooking";

interface Details {
  organizationId: string;
  organizationName: string;
  guestName: string;
  guestEmail: string;
  locale: string | null;
  referenceCode: string;
  startsOn: string;
  endsOn: string;
  unitName: string;
  totalMinor: string;
  currency: string;
  bookingMode: "instant_confirmed" | "request_only";
}

export const directBookingSubscription: OutboxSubscription = {
  consumer: CONSUMER,
  eventType: "reservation.direct_booked",
  async handle(tx, event) {
    const reservationId = event.payload.reservationId;
    if (typeof reservationId !== "string") {
      throw new Error("reservation.direct_booked names no reservation");
    }

    const [details] = await tx.$queryRaw<Details[]>`
      select organization_id          as "organizationId",
             organization_name        as "organizationName",
             guest_name               as "guestName",
             guest_email              as "guestEmail",
             locale,
             reference_code           as "referenceCode",
             starts_on::text          as "startsOn",
             ends_on::text            as "endsOn",
             unit_name                as "unitName",
             total_minor::text        as "totalMinor",
             currency,
             booking_mode             as "bookingMode"
        from app.direct_booking_notification_details(${reservationId}::uuid)
    `;
    if (!details) return;

    await queueDirectBookingEmail(tx, {
      organizationId: details.organizationId,
      reservationId,
      organizationName: details.organizationName,
      guestName: details.guestName,
      guestEmail: details.guestEmail,
      locale: details.locale,
      referenceCode: details.referenceCode,
      startsOn: details.startsOn,
      endsOn: details.endsOn,
      unitName: details.unitName,
      totalMinor: Number(details.totalMinor),
      currency: details.currency,
      bookingMode: details.bookingMode,
    });
  },
};
