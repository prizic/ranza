import { createHash } from "node:crypto";
import type { TenantClient } from "@ranza/db";
import {
  enqueueMessageWithin,
  type NotificationChannel,
  type NotificationLocale,
} from "@ranza/platform-notifications";
import {
  renderMessage,
  type BookingConfirmationData,
  type OverdueInstalmentData,
  type PortalInvitationData,
  type StaffInvitationData,
  type TemplateKey,
} from "./render";

/**
 * Ranza's facts, as calls to the platform queue.
 *
 * Each function names a message and says who it is for. The platform module
 * stores what it is handed and never learns what it means, which is what lets
 * the hospitality vocabulary stay on this side of the line.
 *
 * Every one takes the caller's transaction, as `enqueueMessageWithin` does, and
 * every one is idempotent on a key built from the thing that caused the message.
 */

interface Recipient {
  organizationId: string;
  locale: NotificationLocale;
}

/**
 * A short, stable name for a link, without the link.
 *
 * An idempotency key can be read back by a request, and a link here is a
 * credential, so the key is a digest of it. Issuing a new link is a new key and
 * so a new email; enqueueing the same link twice is one.
 */
function digestOf(secret: string): string {
  return createHash("sha256").update(secret).digest("hex").slice(0, 24);
}

async function queue<K extends TemplateKey>(
  tx: TenantClient,
  input: {
    organizationId: string;
    locale: NotificationLocale;
    channel: Extract<NotificationChannel, "email" | "sms">;
    recipient: string;
    templateKey: K;
    rendered: ReturnType<typeof renderMessage>;
    idempotencyKey: string;
  },
): Promise<{ enqueued: boolean }> {
  return enqueueMessageWithin(tx, {
    organizationId: input.organizationId,
    channel: input.channel,
    recipient: input.recipient,
    locale: input.locale,
    templateKey: input.templateKey,
    subject: input.rendered.subject,
    bodyText: input.rendered.bodyText,
    bodyHtml: input.rendered.bodyHtml,
    idempotencyKey: input.idempotencyKey,
  });
}

/** The email that goes with a link a Staff Member was just given to pass on. */
export function queueStaffInvitationEmail(
  tx: TenantClient,
  input: Recipient & StaffInvitationData & { recipientEmail: string },
): Promise<{ enqueued: boolean }> {
  return queue(tx, {
    organizationId: input.organizationId,
    locale: input.locale,
    channel: "email",
    recipient: input.recipientEmail,
    templateKey: "staff_invitation",
    rendered: renderMessage("staff_invitation", input.locale, input),
    idempotencyKey: `staff_invitation:${digestOf(input.acceptUrl)}`,
  });
}

/** The email that goes with a link to the guest portal. */
export function queuePortalInvitationEmail(
  tx: TenantClient,
  input: Recipient & PortalInvitationData & { recipientEmail: string },
): Promise<{ enqueued: boolean }> {
  return queue(tx, {
    organizationId: input.organizationId,
    locale: input.locale,
    channel: "email",
    recipient: input.recipientEmail,
    templateKey: "portal_invitation",
    rendered: renderMessage("portal_invitation", input.locale, input),
    idempotencyKey: `portal_invitation:${digestOf(input.portalUrl)}`,
  });
}

/** One confirmation per booking, however many times something asks for it. */
export function queueBookingConfirmationEmail(
  tx: TenantClient,
  input: Recipient &
    BookingConfirmationData & { recipientEmail: string; reservationId: string },
): Promise<{ enqueued: boolean }> {
  return queue(tx, {
    organizationId: input.organizationId,
    locale: input.locale,
    channel: "email",
    recipient: input.recipientEmail,
    templateKey: "booking_confirmation",
    rendered: renderMessage("booking_confirmation", input.locale, input),
    idempotencyKey: `booking_confirmation:${input.reservationId}`,
  });
}

/**
 * One alert per instalment, per person written to, per day.
 *
 * Per day because an instalment that stays overdue is a reminder the next
 * morning, and not one that is sent every time something looks at it.
 */
export function queueOverdueInstalmentAlert(
  tx: TenantClient,
  input: Recipient &
    OverdueInstalmentData & {
      channel: Extract<NotificationChannel, "email" | "sms">;
      /** An address for an email, a number for an sms. */
      recipientAddress: string;
      instalmentId: string;
      /** `YYYY-MM-DD`, the business day the alert is for. */
      alertDate: string;
    },
): Promise<{ enqueued: boolean }> {
  return queue(tx, {
    organizationId: input.organizationId,
    locale: input.locale,
    channel: input.channel,
    recipient: input.recipientAddress,
    templateKey: "overdue_instalment_alert",
    rendered: renderMessage(
      "overdue_instalment_alert",
      input.locale,
      input,
      input.channel,
    ),
    idempotencyKey: `overdue_instalment_alert:${input.instalmentId}:${input.audience}:${input.channel}:${input.alertDate}`,
  });
}
