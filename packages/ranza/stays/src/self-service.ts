import { withOrganizationContext, type PrismaClient } from "@ranza/db";
import type { StaysDeps } from "./ports";

/**
 * What a Resident does in the Portal beyond reading their Stay (RANZ-97,
 * PS-S1-*): is told the Property's facts and notices, answers a notice, asks for
 * a service, reports a fault, asks for nights away and reads the statement of
 * their account.
 *
 * Every call is one database function that proves, in its own body, that the
 * Stay is the acting user's, and asks the Resident form of the capability gate
 * (ADR 0009). This file words what they refuse and shapes what they return;
 * it decides nothing, and holds no table grant.
 */

export const SERVICE_CATEGORIES = [
  "housekeeping",
  "maintenance",
  "amenities",
  "front_desk",
  "other",
] as const;
export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];

/** `service_requests_title_check`, `_details_check`. */
export const REQUEST_TITLE = { min: 3, max: 200 } as const;
export const REQUEST_DETAILS = { max: 2000 } as const;
/** `attendance_leave_requests_reason_check`, `_span_check`. */
export const LEAVE_REASON = { min: 2, max: 300 } as const;

export interface PortalInfo {
  wifiSsid: string | null;
  wifiPassword: string | null;
  frontDeskPhone: string | null;
  emergencyPhone: string | null;
  checkInInstructions: string | null;
  houseRules: string | null;
}

export type AnnouncementSeverity = "info" | "important" | "urgent";

export interface Announcement {
  announcementId: string;
  title: string;
  body: string;
  severity: AnnouncementSeverity;
  requiresAcknowledgment: boolean;
  publishedAt: string;
  expiresAt: string | null;
  acknowledgedAt: string | null;
}

export type ServiceRequestStanding =
  "new" | "in_progress" | "resolved" | "cancelled";

export interface OwnServiceRequest {
  requestId: string;
  number: number;
  title: string;
  details: string | null;
  category: ServiceCategory;
  status: ServiceRequestStanding;
  reportedAt: string;
  resolvedAt: string | null;
}

export interface OwnFault {
  requestId: string;
  number: number;
  title: string;
  details: string | null;
  status: string;
  reportedAt: string;
  statusChangedAt: string;
}

export type LeaveRequestStanding =
  "requested" | "approved" | "declined" | "withdrawn";

export interface OwnLeaveRequest {
  requestId: string;
  fromNight: string;
  toNight: string;
  reason: string;
  status: LeaveRequestStanding;
  requestedAt: string;
  decidedAt: string | null;
  decisionNote: string | null;
}

export interface StatementLine {
  lineId: string;
  postedAt: string;
  /** Only a room night carries one; a payment or a manual charge has the day it was posted. */
  businessDate: string | null;
  kind: string;
  source: string;
  paymentMethod: string | null;
  instalmentNumber: number | null;
  instalmentsTotal: number | null;
  reversesLineId: string | null;
  amountMinor: string;
  runningBalanceMinor: string;
  currency: string;
  folioStatus: "open" | "closed";
}

export interface InstalmentRow {
  number: number;
  of: number;
  dueOn: string;
  amountMinor: string;
  paidMinor: string;
  outstandingMinor: string;
  currency: string;
  state: "paid" | "overdue" | "due" | "upcoming";
}

/** Why a Resident's request was not taken, worded by the screen, never by the database. */
export type ResidentRefusal =
  /** The Stay is not theirs, not current, or the Property does not offer this. */
  | "unavailable"
  /** Too many of their own are still open. */
  | "too_many_open"
  /** The nights asked for cannot be asked for. */
  | "nights"
  /** The notice is not one they can answer. */
  | "notice"
  /** The request is no longer waiting. */
  | "not_waiting";

export class ResidentRefusedError extends Error {
  constructor(readonly reason: ResidentRefusal) {
    super(`the Portal refused: ${reason}`);
    this.name = "ResidentRefusedError";
  }
}

/** A field the Resident typed that the database would refuse; caught before it is asked. */
export class ResidentInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ResidentInputError";
  }
}

const REFUSALS: Readonly<Record<string, ResidentRefusal>> = {
  RZR01: "unavailable",
  RZR02: "notice",
  RZR03: "nights",
  RZR04: "too_many_open",
  RZR05: "not_waiting",
};

function sqlstateOf(error: unknown): string | null {
  const { code, message, meta } = (error ?? {}) as {
    code?: unknown;
    message?: unknown;
    meta?: { driverAdapterError?: { cause?: { code?: unknown } } };
  };
  const cause = meta?.driverAdapterError?.cause?.code;
  if (typeof cause === "string") return cause;
  if (typeof code === "string" && /^RZR0\d$/.test(code)) return code;
  const found = typeof message === "string" ? /RZR0[1-5]/.exec(message) : null;
  return found ? found[0] : null;
}

function refusalOf(error: unknown): unknown {
  const state = sqlstateOf(error);
  const reason = state === null ? undefined : REFUSALS[state];
  return reason ? new ResidentRefusedError(reason) : error;
}

function text(
  value: string | null | undefined,
  what: string,
  limits: { min?: number; max: number },
): string | null {
  const trimmed = (value ?? "").trim();
  if (trimmed.length === 0 && (limits.min ?? 0) === 0) return null;
  if (
    trimmed.length < Math.max(limits.min ?? 0, 1) ||
    trimmed.length > limits.max
  ) {
    throw new ResidentInputError(
      `${what} is ${limits.min ? `${limits.min} to ` : "at most "}${limits.max} characters`,
    );
  }
  return trimmed;
}

function instant(value: Date | null): string | null {
  return value === null ? null : value.toISOString();
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** What a request's transaction hands its callback. */
type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

export function createResidentSelfService(deps: StaysDeps) {
  async function asResident<T>(
    userId: string,
    work: (tx: Tx) => Promise<T>,
  ): Promise<T> {
    try {
      return await withOrganizationContext(deps.db, { userId }, work);
    } catch (error: unknown) {
      throw refusalOf(error);
    }
  }

  /** The Property's facts: empty fields when nothing was set, null when the Stay is not theirs. */
  async function readPortalInfo(
    userId: string,
    stayId: string,
  ): Promise<PortalInfo | null> {
    const rows = await asResident(
      userId,
      (tx) =>
        tx.$queryRaw<PortalInfo[]>`
        select wifi_ssid as "wifiSsid", wifi_password as "wifiPassword",
               front_desk_phone as "frontDeskPhone",
               emergency_phone as "emergencyPhone",
               check_in_instructions as "checkInInstructions",
               house_rules as "houseRules"
          from app.resident_property_portal_info(${stayId}::uuid)
      `,
    );
    return rows[0] ?? null;
  }

  async function listAnnouncements(
    userId: string,
    stayId: string,
  ): Promise<Announcement[]> {
    const rows = await asResident(
      userId,
      (tx) =>
        tx.$queryRaw<
          (Omit<
            Announcement,
            "publishedAt" | "expiresAt" | "acknowledgedAt"
          > & {
            publishedAt: Date;
            expiresAt: Date | null;
            acknowledgedAt: Date | null;
          })[]
        >`
        select announcement_id as "announcementId", title, body, severity,
               requires_acknowledgment as "requiresAcknowledgment",
               published_at as "publishedAt", expires_at as "expiresAt",
               acknowledged_at as "acknowledgedAt"
          from app.resident_announcements(${stayId}::uuid)
      `,
    );
    return rows.map((row) => ({
      ...row,
      publishedAt: row.publishedAt.toISOString(),
      expiresAt: instant(row.expiresAt),
      acknowledgedAt: instant(row.acknowledgedAt),
    }));
  }

  /** Answers a notice, once. The moment returned is the first answer's. */
  async function acknowledgeAnnouncement(
    userId: string,
    stayId: string,
    announcementId: string,
  ): Promise<string> {
    const rows = await asResident(
      userId,
      (tx) =>
        tx.$queryRaw<{ at: Date }[]>`
        select app.resident_acknowledge_announcement(
                 ${stayId}::uuid, ${announcementId}::uuid) as at
      `,
    );
    const [row] = rows;
    if (!row) throw new ResidentRefusedError("notice");
    return row.at.toISOString();
  }

  async function askForService(
    userId: string,
    stayId: string,
    input: { category: ServiceCategory; title: string; details: string | null },
  ): Promise<{ requestId: string; number: number }> {
    if (!SERVICE_CATEGORIES.includes(input.category)) {
      throw new ResidentInputError("that is not a kind of service");
    }
    const title = text(input.title, "a title", REQUEST_TITLE);
    if (title === null) throw new ResidentInputError("a title is required");
    const details = text(input.details, "details", REQUEST_DETAILS);
    const rows = await asResident(
      userId,
      (tx) =>
        tx.$queryRaw<{ requestId: string; number: number }[]>`
        select request_id as "requestId", number
          from app.resident_create_service_request(
                 ${stayId}::uuid, ${input.category}, ${title}, ${details})
      `,
    );
    const [row] = rows;
    if (!row) throw new ResidentRefusedError("unavailable");
    return row;
  }

  async function listServiceRequests(
    userId: string,
    stayId: string,
  ): Promise<OwnServiceRequest[]> {
    const rows = await asResident(
      userId,
      (tx) =>
        tx.$queryRaw<
          (Omit<OwnServiceRequest, "reportedAt" | "resolvedAt"> & {
            reportedAt: Date;
            resolvedAt: Date | null;
          })[]
        >`
        select request_id as "requestId", number, title, details, category,
               status, reported_at as "reportedAt", resolved_at as "resolvedAt"
          from app.resident_list_service_requests(${stayId}::uuid)
         order by reported_at desc, number desc
      `,
    );
    return rows.map((row) => ({
      ...row,
      reportedAt: row.reportedAt.toISOString(),
      resolvedAt: instant(row.resolvedAt),
    }));
  }

  async function reportFault(
    userId: string,
    stayId: string,
    input: { title: string; details: string | null; location: string | null },
  ): Promise<{ requestId: string; number: number }> {
    const title = text(input.title, "a title", REQUEST_TITLE);
    if (title === null) throw new ResidentInputError("a title is required");
    const details = text(input.details, "details", REQUEST_DETAILS);
    const location = text(input.location, "a place", { max: 120 });
    const rows = await asResident(
      userId,
      (tx) =>
        tx.$queryRaw<{ requestId: string; number: number }[]>`
        select request_id as "requestId", number
          from app.resident_report_maintenance_fault(
                 ${stayId}::uuid, ${title}, ${details}, ${location})
      `,
    );
    const [row] = rows;
    if (!row) throw new ResidentRefusedError("unavailable");
    return row;
  }

  async function listFaults(
    userId: string,
    stayId: string,
  ): Promise<OwnFault[]> {
    const rows = await asResident(
      userId,
      (tx) =>
        tx.$queryRaw<
          (Omit<OwnFault, "reportedAt" | "statusChangedAt"> & {
            reportedAt: Date;
            statusChangedAt: Date;
          })[]
        >`
        select request_id as "requestId", number, title, details, status,
               reported_at as "reportedAt",
               status_changed_at as "statusChangedAt"
          from app.resident_list_maintenance_requests(${stayId}::uuid)
         order by reported_at desc, number desc
      `,
    );
    return rows.map((row) => ({
      ...row,
      reportedAt: row.reportedAt.toISOString(),
      statusChangedAt: row.statusChangedAt.toISOString(),
    }));
  }

  async function requestLeave(
    userId: string,
    stayId: string,
    input: { fromNight: string; toNight: string; reason: string },
  ): Promise<{ requestId: string }> {
    if (!DAY.test(input.fromNight) || !DAY.test(input.toNight)) {
      throw new ResidentInputError("the nights are dates");
    }
    const reason = text(input.reason, "a reason", LEAVE_REASON);
    if (reason === null) throw new ResidentInputError("a reason is required");
    const rows = await asResident(
      userId,
      (tx) =>
        tx.$queryRaw<{ requestId: string }[]>`
        select app.resident_request_leave(
                 ${stayId}::uuid, ${input.fromNight}::date,
                 ${input.toNight}::date, ${reason}) as "requestId"
      `,
    );
    const [row] = rows;
    if (!row) throw new ResidentRefusedError("unavailable");
    return row;
  }

  async function listLeaveRequests(
    userId: string,
    stayId: string,
  ): Promise<OwnLeaveRequest[]> {
    const rows = await asResident(
      userId,
      (tx) =>
        tx.$queryRaw<
          (Omit<
            OwnLeaveRequest,
            "requestedAt" | "decidedAt" | "fromNight" | "toNight"
          > & {
            fromNight: string;
            toNight: string;
            requestedAt: Date;
            decidedAt: Date | null;
          })[]
        >`
        select request_id as "requestId",
               to_char(from_night, 'YYYY-MM-DD') as "fromNight",
               to_char(to_night, 'YYYY-MM-DD') as "toNight",
               reason, status, requested_at as "requestedAt",
               decided_at as "decidedAt", decision_note as "decisionNote"
          from app.resident_list_leave_requests(${stayId}::uuid)
         order by requested_at desc, request_id
      `,
    );
    return rows.map((row) => ({
      ...row,
      requestedAt: row.requestedAt.toISOString(),
      decidedAt: instant(row.decidedAt),
    }));
  }

  async function withdrawLeave(
    userId: string,
    stayId: string,
    requestId: string,
  ): Promise<void> {
    await asResident(
      userId,
      (tx) =>
        tx.$executeRaw`
        select app.resident_withdraw_leave_request(
                 ${stayId}::uuid, ${requestId}::uuid)
      `,
    );
  }

  async function readStatement(
    userId: string,
    stayId: string,
  ): Promise<StatementLine[]> {
    const rows = await asResident(
      userId,
      (tx) =>
        tx.$queryRaw<
          (Omit<StatementLine, "postedAt" | "businessDate"> & {
            postedAt: Date;
            businessDate: string | null;
          })[]
        >`
        select line_id as "lineId", posted_at as "postedAt",
               to_char(business_date, 'YYYY-MM-DD') as "businessDate",
               kind, source, payment_method as "paymentMethod",
               instalment_number as "instalmentNumber",
               instalments_total as "instalmentsTotal",
               reverses_line_id as "reversesLineId",
               amount_minor as "amountMinor",
               running_balance_minor as "runningBalanceMinor",
               currency, folio_status as "folioStatus"
          from app.resident_folio_statement(${stayId}::uuid)
         order by posted_at, line_id
      `,
    );
    return rows.map((row) => ({
      ...row,
      postedAt: row.postedAt.toISOString(),
    }));
  }

  async function readInstalments(
    userId: string,
    stayId: string,
  ): Promise<InstalmentRow[]> {
    return asResident(
      userId,
      (tx) =>
        tx.$queryRaw<InstalmentRow[]>`
        select instalment_number as number, instalments_total as "of",
               to_char(due_on, 'YYYY-MM-DD') as "dueOn",
               amount_minor as "amountMinor", paid_minor as "paidMinor",
               outstanding_minor as "outstandingMinor", currency, state
          from app.resident_instalment_schedule(${stayId}::uuid)
         order by instalment_number
      `,
    );
  }

  return {
    readPortalInfo,
    listAnnouncements,
    acknowledgeAnnouncement,
    askForService,
    listServiceRequests,
    reportFault,
    listFaults,
    requestLeave,
    listLeaveRequests,
    withdrawLeave,
    readStatement,
    readInstalments,
  };
}

export type ResidentSelfService = ReturnType<typeof createResidentSelfService>;
