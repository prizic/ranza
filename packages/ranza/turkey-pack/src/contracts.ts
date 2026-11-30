import type { KbsDocumentType, KbsEventKind, KbsFacilityType } from "./kbs-xml";

export type KbsEndpointMode = "xml_export" | "sandbox_http" | "live_http";
export type KbsDispatchStatus =
  "pending" | "submitted" | "acknowledged" | "failed";
export type GibDocumentStatus =
  "issued" | "submitted" | "accepted" | "cancelled";
export type KvkkRequestType =
  "access" | "rectification" | "erasure" | "objection" | "portability";
export type KvkkRequestStatus =
  "open" | "in_review" | "fulfilled" | "rejected_legal_hold";
export type KvkkRecordCategory =
  | "guest_identity"
  | "folio_and_fiscal"
  | "reservation_history"
  | "communication"
  | "hr_records"
  | "audit_and_security";

export const KVKK_RECORD_CATEGORIES: readonly KvkkRecordCategory[] = [
  "guest_identity",
  "folio_and_fiscal",
  "reservation_history",
  "communication",
  "hr_records",
  "audit_and_security",
];

export const KVKK_REQUEST_TYPES: readonly KvkkRequestType[] = [
  "access",
  "rectification",
  "erasure",
  "objection",
  "portability",
];

export interface KbsSettings {
  readonly propertyId: string;
  readonly facilityCode: string;
  readonly facilityType: KbsFacilityType;
  readonly endpointMode: KbsEndpointMode;
  readonly enabled: boolean;
}

export interface SaveKbsSettingsInput {
  readonly propertyId: string;
  readonly facilityCode: string;
  readonly facilityType: KbsFacilityType;
  readonly endpointMode: KbsEndpointMode;
  readonly enabled: boolean;
}

/** A Guest owed a report. The identity is described and never shown (TR-S1-05). */
export interface KbsQueueRow {
  readonly stayId: string;
  readonly eventKind: KbsEventKind;
  readonly guestName: string;
  readonly unitName: string;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly documentType: KbsDocumentType | null;
  readonly documentMasked: string | null;
  readonly identityValid: boolean;
}

export interface KbsDispatchRow {
  readonly id: string;
  readonly stayId: string;
  readonly eventKind: KbsEventKind;
  readonly documentType: KbsDocumentType;
  readonly documentMasked: string;
  readonly status: KbsDispatchStatus;
  readonly externalReference: string | null;
  readonly errorMessage: string | null;
  readonly attemptCount: number;
  readonly createdAt: string;
  readonly submittedAt: string | null;
}

export interface KbsFile {
  readonly fileName: string;
  readonly xml: string;
}

export type KbsOutcome =
  | { readonly status: "acknowledged"; readonly reference: string }
  | { readonly status: "failed"; readonly message: string };

export interface GibSeriesRow {
  readonly id: string;
  readonly propertyId: string;
  readonly fiscalYear: number;
  readonly documentKind: "e_arsiv" | "e_fatura" | "e_mustahsil";
  readonly seriesPrefix: string;
  readonly lastSequence: number;
  readonly issuerVkn: string;
  readonly issuerTitle: string;
  readonly issuerTaxOffice: string;
}

export interface ConfigureSeriesInput {
  readonly propertyId: string;
  readonly fiscalYear: number;
  readonly documentKind: "e_arsiv" | "e_fatura";
  readonly seriesPrefix: string;
  readonly issuerVkn: string;
  readonly issuerTitle: string;
  readonly issuerTaxOffice: string;
}

export interface InvoiceLine {
  readonly kind: "charge" | "tax" | "allowance";
  readonly description: string;
  readonly amountMinor: number;
  readonly taxCode: string | null;
  readonly taxRateBps: number | null;
}

/** A Folio read as an invoice, before anything is issued. */
export interface InvoicePreview {
  readonly folioId: string;
  readonly propertyId: string;
  readonly propertyName: string;
  readonly currency: string;
  readonly folioStatus: string;
  readonly guestName: string | null;
  readonly billingPartyName: string | null;
  readonly billingTaxId: string | null;
  readonly issueDate: string;
  readonly subtotalMinor: number;
  readonly taxMinor: number;
  readonly lines: readonly InvoiceLine[];
  readonly series: readonly GibSeriesRow[];
  /** The live document of this Folio, if there is one. */
  readonly liveDocumentId: string | null;
}

export interface IssueDocumentInput {
  readonly folioId: string;
  readonly seriesId: string;
  readonly buyerName: string;
  readonly buyerTaxId: string | null;
  readonly buyerTaxOffice: string | null;
  /** One per form: a retry of the same form is the same request. */
  readonly idempotencyKey: string;
}

export interface GibDocumentRow {
  readonly id: string;
  readonly propertyId: string;
  readonly folioId: string;
  readonly documentKind: "e_arsiv" | "e_fatura";
  readonly documentNumber: string;
  readonly ettn: string;
  readonly buyerName: string;
  readonly buyerTaxId: string | null;
  readonly currency: string;
  readonly subtotalMinor: number;
  readonly taxMinor: number;
  readonly totalMinor: number;
  readonly status: GibDocumentStatus;
  readonly cancelReason: string | null;
  readonly issuedAt: string;
  readonly events: readonly {
    readonly eventKind: string;
    readonly reason: string | null;
    readonly externalReference: string | null;
    readonly createdAt: string;
  }[];
}

export interface RetentionRow {
  readonly category: KvkkRecordCategory;
  readonly retentionDays: number;
  readonly legalBasis: string;
  readonly updatedAt: string;
}

export interface KvkkRequestRow {
  readonly id: string;
  readonly guestId: string;
  readonly guestName: string;
  readonly requestType: KvkkRequestType;
  readonly status: KvkkRequestStatus;
  readonly receivedOn: string;
  readonly dueOn: string;
  readonly requestNote: string | null;
  readonly resolutionNote: string | null;
  readonly closedAt: string | null;
}

export type KvkkDecision = "in_review" | "fulfilled" | "rejected";
