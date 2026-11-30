/**
 * What the CRM module speaks (blueprint 5.12, ADR 0080).
 *
 * The vocabulary mirrors the database's check constraints, which are the
 * authority: a value this file accepts and the database refuses is a bug in
 * this file, found by the first write.
 */

export const CRM_CAPABILITY = {
  moduleKey: "crm",
  capabilityKey: "crm",
} as const;

export const ACCOUNT_TYPES = [
  "corporate",
  "travel_agency",
  "university",
  "partner",
] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const ACCOUNT_STATUSES = ["active", "suspended", "archived"] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const CONSENT_CHANNELS = ["email", "sms"] as const;
export type ConsentChannel = (typeof CONSENT_CHANNELS)[number];

export const INTERACTION_KINDS = [
  "call",
  "email",
  "meeting",
  "contract",
  "note",
] as const;
export type InteractionKind = (typeof INTERACTION_KINDS)[number];

export const FEEDBACK_CATEGORIES = [
  "overall",
  "cleanliness",
  "service",
  "value",
  "facilities",
] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

/** The languages a campaign can be written in; it is sent in the Organization's own. */
export const CAMPAIGN_LOCALES = ["tr", "en", "ar"] as const;
export type CampaignLocale = (typeof CAMPAIGN_LOCALES)[number];

export type CampaignStatus = "draft" | "queued" | "sent" | "cancelled";

/**
 * The outcome of one Guest in one campaign, as the ledger records it. A
 * Guest who is not written to is a row that says why, so a send can be
 * explained afterwards without holding an address or a word.
 */
export type RecipientStatus =
  | "queued"
  | "dispatched"
  | "skipped_no_consent"
  | "skipped_anonymized"
  | "failed";

/** The buckets an audience preview and a send both count in. */
export const AUDIENCE_BUCKETS = [
  "dispatched",
  "failed",
  "skipped_no_consent",
  "skipped_anonymized",
] as const;
export type AudienceBucket = (typeof AUDIENCE_BUCKETS)[number];

/** A segment is these criteria and nothing else; the database refuses anything more. */
export const GUEST_TYPES = ["guest", "resident"] as const;
export type GuestType = (typeof GUEST_TYPES)[number];

export interface SegmentCriteria {
  guestType?: GuestType;
  minStays?: number;
  accountType?: AccountType;
  hasEmailConsent?: boolean;
  hasSmsConsent?: boolean;
  lastStayWithinDays?: number;
}

export interface AccountRow {
  id: string;
  organizationId: string;
  accountType: AccountType;
  name: string;
  taxId: string | null;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  billingAddress: string | null;
  negotiatedDiscountBps: number;
  creditLimitMinor: string | null;
  currency: string | null;
  status: AccountStatus;
  notes: string | null;
  guestCount: number;
  groupCount: number;
}

export interface AccountGuestRow {
  guestId: string;
  /** Null for a Guest this viewer's other permissions do not let them open. */
  fullName: string | null;
  roleLabel: string | null;
  anonymized: boolean;
}

export interface AccountProduction {
  currency: string;
  stays: number;
  roomNights: number;
  /** Null without `finance.manage_folio`: the amount is not read, not hidden. */
  billedMinor: string | null;
}

export interface InteractionRow {
  id: string;
  accountId: string | null;
  guestId: string | null;
  kind: InteractionKind;
  summary: string;
  occurredAt: string;
}

export interface ConsentState {
  channel: ConsentChannel;
  granted: boolean;
  source: string | null;
  recordedAt: string | null;
}

export interface ConsentHistoryRow {
  id: string;
  channel: ConsentChannel;
  granted: boolean;
  source: string;
  recordedAt: string;
}

export interface SegmentRow {
  id: string;
  propertyId: string | null;
  name: string;
  description: string | null;
  criteria: SegmentCriteria;
  archived: boolean;
}

export interface AudiencePreview {
  totals: Record<AudienceBucket, number>;
  sample: { bucket: AudienceBucket; guestId: string; fullName: string }[];
}

export interface CampaignRow {
  id: string;
  propertyId: string | null;
  segmentId: string | null;
  segmentName: string | null;
  name: string;
  channel: ConsentChannel;
  status: CampaignStatus;
  subjects: Record<CampaignLocale, string | null>;
  bodies: Record<CampaignLocale, string | null>;
  sentAt: string | null;
  counts: Record<AudienceBucket, number>;
}

export interface CampaignDelivery {
  /** What the send decided, by outcome. */
  ledger: { status: RecipientStatus; count: number }[];
  /** What became of the messages queued, by delivery state. Absent when the viewer may not read them. */
  delivery: { status: string; count: number }[];
}

export interface SendResult {
  dispatched: number;
  skippedNoConsent: number;
  skippedAnonymized: number;
  failed: number;
}

export interface FeedbackRow {
  id: string;
  propertyId: string;
  stayId: string | null;
  guestId: string | null;
  guestName: string | null;
  rating: number;
  category: FeedbackCategory;
  comment: string | null;
  response: string | null;
  respondedAt: string | null;
  createdAt: string;
}

export interface FeedbackSummary {
  count: number;
  /** Tenths of a point, so the average is exact: 43 is 4.3. Null when there is none. */
  averageTenths: number | null;
  answered: number;
}

/**
 * Why a CRM write was refused, in the words the screen turns into copy. Every
 * reason is one the database said; none is decided here.
 */
export type CrmRefusalReason =
  | "not_permitted"
  | "out_of_bounds"
  | "name_taken"
  | "campaign_not_draft"
  | "no_words_in_language"
  | "already_answered"
  | "history"
  | "guest_erased";

export class CrmRefusedError extends Error {
  readonly reason: CrmRefusalReason;

  constructor(reason: CrmRefusalReason, options?: ErrorOptions) {
    super(`CRM refused: ${reason}`, options);
    this.name = "CrmRefusedError";
    this.reason = reason;
  }
}
