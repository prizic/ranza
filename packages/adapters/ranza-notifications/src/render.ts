import type {
  NotificationChannel,
  NotificationLocale,
} from "@ranza/platform-notifications";
import { COPY, fill } from "./copy";
import { formatCalendarDate, formatMoney, formatQuantity } from "./format";
import { oneLine, renderHtml, renderPlainText, type Layout } from "./html";

/**
 * Turns a Ranza fact into the words that tell somebody about it.
 *
 * Pure: the same input is the same message, so a template can be tested by
 * reading what it says and a change to one is a diff somebody can review. It
 * reads no clock, no environment and no database.
 */

export const TEMPLATE_KEYS = [
  "staff_invitation",
  "portal_invitation",
  "password_reset",
  "booking_confirmation",
  "booking_request_received",
  "overdue_instalment_alert",
  "inventory_low_stock_alert",
  "guardian_leave_alert",
  "guardian_absence_alert",
] as const;
export type TemplateKey = (typeof TEMPLATE_KEYS)[number];

export interface StaffInvitationData {
  recipientName?: string | undefined;
  organizationName: string;
  roleName: string;
  acceptUrl: string;
  /** An ISO timestamp. */
  expiresAt: string;
}

export interface PortalInvitationData {
  recipientName?: string | undefined;
  organizationName: string;
  portalUrl: string;
  expiresAt: string;
}

export interface PasswordResetData {
  recipientName?: string | undefined;
  resetUrl: string;
  expiresInMinutes: number;
}

export interface BookingConfirmationData {
  recipientName?: string | undefined;
  organizationName: string;
  reference: string;
  /** `YYYY-MM-DD`. */
  arrivalDate: string;
  departureDate: string;
  unitName: string;
  /** What the booking comes to, in minor units. Both or neither: a total with no currency says nothing. */
  totalMinor?: number | undefined;
  currency?: string | undefined;
}

/** A booking the Property has to confirm: the same facts, and a different promise. */
export type BookingRequestData = BookingConfirmationData;

/** The people who reorder, told an item is at or under its reorder level. */
export interface LowStockData {
  recipientName?: string | undefined;
  organizationName: string;
  propertyName: string;
  itemName: string;
  itemSku: string;
  locationName: string;
  /** The unit of measure's key, as the ledger holds it (`piece`, `kg`, ...). */
  uom: string;
  /** Milli-units: 1.5 kg is 1500. */
  onHandMilli: number;
  reorderLevelMilli: number;
}

export interface OverdueInstalmentData {
  /** Who is being written to: the Resident, or the person who answers for them. */
  audience: "resident" | "guardian";
  recipientName?: string | undefined;
  residentName: string;
  organizationName: string;
  amountMinor: number;
  currency: string;
  /** `YYYY-MM-DD`. */
  dueDate: string;
}

/** The guardian of a Resident, told how a request for nights away was decided. */
export interface GuardianLeaveData {
  recipientName?: string | undefined;
  residentName: string;
  organizationName: string;
  decision: "approved" | "declined";
  /** `YYYY-MM-DD`, the first night away. */
  fromNight: string;
  /** `YYYY-MM-DD`, the last night away. */
  toNight: string;
}

/** The guardian of a Resident, told they were not in at the roll call. */
export interface GuardianAbsenceData {
  recipientName?: string | undefined;
  residentName: string;
  organizationName: string;
  /** `YYYY-MM-DD`, the night they were not in. */
  night: string;
}

export type TemplateData = {
  staff_invitation: StaffInvitationData;
  portal_invitation: PortalInvitationData;
  password_reset: PasswordResetData;
  booking_confirmation: BookingConfirmationData;
  booking_request_received: BookingRequestData;
  overdue_instalment_alert: OverdueInstalmentData;
  inventory_low_stock_alert: LowStockData;
  guardian_leave_alert: GuardianLeaveData;
  guardian_absence_alert: GuardianAbsenceData;
};

export interface RenderedMessage {
  subject: string;
  bodyText: string;
  /** Null for an sms, which has no markup. */
  bodyHtml: string | null;
}

function greetingFor(
  locale: NotificationLocale,
  name: string | undefined,
): string {
  const copy = COPY[locale];
  const clean = name ? oneLine(name) : "";
  return clean ? fill(copy.greetingNamed, { name: clean }) : copy.greeting;
}

/** The total line of a booking, when both halves of it are known. */
function totalRow(
  label: string,
  data: BookingConfirmationData,
  locale: NotificationLocale,
): { label: string; value: string }[] {
  if (data.totalMinor === undefined || data.currency === undefined) return [];
  return [
    { label, value: formatMoney(data.totalMinor, data.currency, locale) },
  ];
}

function layoutFor<K extends TemplateKey>(
  key: K,
  locale: NotificationLocale,
  data: TemplateData[K],
): { subject: string; layout: Layout } {
  const copy = COPY[locale];
  const base = { locale };

  switch (key) {
    case "staff_invitation": {
      const d = data as StaffInvitationData;
      const c = copy.staffInvitation;
      const values = { organization: d.organizationName, role: d.roleName };
      const subject = fill(c.subject, values);
      return {
        subject,
        layout: {
          ...base,
          title: subject,
          greeting: greetingFor(locale, d.recipientName),
          paragraphs: [fill(c.body, values)],
          action: { label: c.action, href: d.acceptUrl },
          closing: [
            fill(c.expiry, { date: formatCalendarDate(d.expiresAt, locale) }),
            copy.ignoreIfUnexpected,
          ],
        },
      };
    }
    case "portal_invitation": {
      const d = data as PortalInvitationData;
      const c = copy.portalInvitation;
      const values = { organization: d.organizationName };
      const subject = fill(c.subject, values);
      return {
        subject,
        layout: {
          ...base,
          title: subject,
          greeting: greetingFor(locale, d.recipientName),
          paragraphs: [fill(c.body, values)],
          action: { label: c.action, href: d.portalUrl },
          closing: [
            fill(c.expiry, { date: formatCalendarDate(d.expiresAt, locale) }),
            copy.ignoreIfUnexpected,
          ],
        },
      };
    }
    case "password_reset": {
      const d = data as PasswordResetData;
      const c = copy.passwordReset;
      return {
        subject: c.subject,
        layout: {
          ...base,
          title: c.subject,
          greeting: greetingFor(locale, d.recipientName),
          paragraphs: [c.body],
          action: { label: c.action, href: d.resetUrl },
          closing: [fill(c.expiry, { minutes: d.expiresInMinutes })],
        },
      };
    }
    case "booking_confirmation": {
      const d = data as BookingConfirmationData;
      const c = copy.bookingConfirmation;
      const values = {
        organization: d.organizationName,
        reference: d.reference,
      };
      const subject = fill(c.subject, values);
      return {
        subject,
        layout: {
          ...base,
          title: subject,
          greeting: greetingFor(locale, d.recipientName),
          paragraphs: [fill(c.body, values)],
          details: [
            { label: c.reference, value: d.reference },
            {
              label: c.arrival,
              value: formatCalendarDate(d.arrivalDate, locale),
            },
            {
              label: c.departure,
              value: formatCalendarDate(d.departureDate, locale),
            },
            { label: c.unit, value: d.unitName },
            ...totalRow(c.total, d, locale),
          ],
        },
      };
    }
    case "booking_request_received": {
      const d = data as BookingRequestData;
      const c = copy.bookingRequest;
      const values = {
        organization: d.organizationName,
        reference: d.reference,
      };
      const subject = fill(c.subject, values);
      return {
        subject,
        layout: {
          ...base,
          title: subject,
          greeting: greetingFor(locale, d.recipientName),
          paragraphs: [fill(c.body, values), fill(c.notHeld, values)],
          details: [
            { label: c.reference, value: d.reference },
            {
              label: c.arrival,
              value: formatCalendarDate(d.arrivalDate, locale),
            },
            {
              label: c.departure,
              value: formatCalendarDate(d.departureDate, locale),
            },
            { label: c.unit, value: d.unitName },
            ...totalRow(c.total, d, locale),
          ],
        },
      };
    }
    case "inventory_low_stock_alert": {
      const d = data as LowStockData;
      const c = copy.lowStock;
      const unit = c.units[d.uom] ?? d.uom;
      const values = {
        organization: d.organizationName,
        property: d.propertyName,
        item: d.itemName,
        sku: d.itemSku,
        location: d.locationName,
        onHand: `${formatQuantity(d.onHandMilli, locale)} ${unit}`,
        reorderLevel: `${formatQuantity(d.reorderLevelMilli, locale)} ${unit}`,
      };
      const subject = fill(c.subject, values);
      return {
        subject,
        layout: {
          ...base,
          title: subject,
          greeting: greetingFor(locale, d.recipientName),
          paragraphs: [fill(c.body, values)],
          closing: [fill(c.contact, values)],
        },
      };
    }
    case "overdue_instalment_alert": {
      const d = data as OverdueInstalmentData;
      const c = copy.overdueInstalment;
      const values = {
        organization: d.organizationName,
        resident: d.residentName,
        amount: formatMoney(d.amountMinor, d.currency, locale),
        dueDate: formatCalendarDate(d.dueDate, locale),
      };
      const guardian = d.audience === "guardian";
      const subject = fill(
        guardian ? c.subjectGuardian : c.subjectResident,
        values,
      );
      return {
        subject,
        layout: {
          ...base,
          title: subject,
          greeting: greetingFor(locale, d.recipientName),
          paragraphs: [
            fill(guardian ? c.bodyGuardian : c.bodyResident, values),
          ],
          closing: [fill(c.contact, values)],
        },
      };
    }
    case "guardian_leave_alert": {
      const d = data as GuardianLeaveData;
      const c = copy.guardianLeave;
      const from = formatCalendarDate(d.fromNight, locale);
      const to = formatCalendarDate(d.toNight, locale);
      const approved = d.decision === "approved";
      const values = {
        organization: d.organizationName,
        resident: d.residentName,
        period: d.fromNight === d.toNight ? from : `${from} – ${to}`,
      };
      const subject = fill(
        approved ? c.subjectApproved : c.subjectDeclined,
        values,
      );
      return {
        subject,
        layout: {
          ...base,
          title: subject,
          greeting: greetingFor(locale, d.recipientName),
          paragraphs: [
            fill(approved ? c.bodyApproved : c.bodyDeclined, values),
          ],
          closing: [fill(c.contact, values)],
        },
      };
    }
    case "guardian_absence_alert": {
      const d = data as GuardianAbsenceData;
      const c = copy.guardianAbsence;
      const values = {
        organization: d.organizationName,
        resident: d.residentName,
        night: formatCalendarDate(d.night, locale),
      };
      const subject = fill(c.subject, values);
      return {
        subject,
        layout: {
          ...base,
          title: subject,
          greeting: greetingFor(locale, d.recipientName),
          paragraphs: [fill(c.body, values)],
          closing: [fill(c.contact, values)],
        },
      };
    }
    default: {
      const exhaustive: never = key;
      throw new RangeError(`${String(exhaustive)} is not a template`);
    }
  }
}

/**
 * The words, for a channel. An sms is the plain text alone and carries no
 * subject, because a telephone has nowhere to put one.
 */
export function renderMessage<K extends TemplateKey>(
  key: K,
  locale: NotificationLocale,
  data: TemplateData[K],
  channel: Extract<NotificationChannel, "email" | "sms"> = "email",
): RenderedMessage {
  const { subject, layout } = layoutFor(key, locale, data);
  const bodyText = renderPlainText(layout);
  if (channel === "sms") {
    return { subject: "", bodyText, bodyHtml: null };
  }
  return {
    subject: oneLine(subject),
    bodyText,
    bodyHtml: renderHtml(layout),
  };
}
