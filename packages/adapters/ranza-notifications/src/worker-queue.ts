import {
  enqueueWorkerMessageWithin,
  LOCALES,
  type NotificationLocale,
  type WorkerQueueClient,
} from "@ranza/platform-notifications";
import { renderMessage } from "./render";

/**
 * What an outbox subscriber says, queued from inside the dispatcher's
 * transaction (NT-DEF-01, INV-DEF-03).
 *
 * A subscriber receives an event that is untrusted: it names what happened, and
 * the facts to write about it are read from rows by a definer function. These
 * take those facts and queue one message each, idempotent on a key built from
 * the thing that caused it, so a redelivered event queues nothing twice.
 */

function localeOf(value: string | null): NotificationLocale {
  return value !== null && (LOCALES as readonly string[]).includes(value)
    ? (value as NotificationLocale)
    : "tr";
}

export interface DirectBookingFacts {
  organizationId: string;
  reservationId: string;
  /** The Property the guest booked: the only name they know the host by. */
  propertyName: string;
  guestName: string;
  guestEmail: string;
  locale: string | null;
  referenceCode: string;
  startsOn: string;
  endsOn: string;
  unitName: string;
  totalMinor: number;
  currency: string;
  bookingMode: "instant_confirmed" | "request_only";
}

/**
 * One email per storefront booking: a confirmation when the room is held, and a
 * "we have your request" when the Property still has to say yes. The two are
 * different promises, and the second must never read as a confirmation.
 */
export function queueDirectBookingEmail(
  tx: WorkerQueueClient,
  facts: DirectBookingFacts,
): Promise<{ enqueued: boolean }> {
  const locale = localeOf(facts.locale);
  const templateKey =
    facts.bookingMode === "instant_confirmed"
      ? "booking_confirmation"
      : "booking_request_received";
  const rendered = renderMessage(templateKey, locale, {
    recipientName: facts.guestName,
    organizationName: facts.propertyName,
    reference: facts.referenceCode,
    arrivalDate: facts.startsOn,
    departureDate: facts.endsOn,
    unitName: facts.unitName,
    totalMinor: facts.totalMinor,
    currency: facts.currency,
  });
  return enqueueWorkerMessageWithin(tx, {
    organizationId: facts.organizationId,
    channel: "email",
    recipient: facts.guestEmail,
    locale,
    templateKey,
    subject: rendered.subject,
    bodyText: rendered.bodyText,
    bodyHtml: rendered.bodyHtml,
    idempotencyKey: `direct_booking:${facts.reservationId}`,
  });
}

export interface LowStockFacts {
  organizationId: string;
  movementId: string;
  userId: string;
  recipientEmail: string;
  organizationName: string;
  locale: string | null;
  propertyName: string;
  itemName: string;
  itemSku: string;
  uom: string;
  locationName: string;
  onHandMilli: number;
  reorderLevelMilli: number;
}

/** One email per movement per person who reorders, however often the event is delivered. */
export function queueLowStockEmail(
  tx: WorkerQueueClient,
  facts: LowStockFacts,
): Promise<{ enqueued: boolean }> {
  const locale = localeOf(facts.locale);
  const rendered = renderMessage("inventory_low_stock_alert", locale, {
    organizationName: facts.organizationName,
    propertyName: facts.propertyName,
    itemName: facts.itemName,
    itemSku: facts.itemSku,
    locationName: facts.locationName,
    uom: facts.uom,
    onHandMilli: facts.onHandMilli,
    reorderLevelMilli: facts.reorderLevelMilli,
  });
  return enqueueWorkerMessageWithin(tx, {
    organizationId: facts.organizationId,
    channel: "email",
    recipient: facts.recipientEmail,
    locale,
    templateKey: "inventory_low_stock_alert",
    subject: rendered.subject,
    bodyText: rendered.bodyText,
    bodyHtml: rendered.bodyHtml,
    idempotencyKey: `low_stock:${facts.movementId}:${facts.userId}`,
  });
}
