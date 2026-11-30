"use server";

import { revalidatePath } from "next/cache";
import { isSupportedLocale } from "@ranza/i18n";
import {
  KVKK_RECORD_CATEGORIES,
  KVKK_REQUEST_TYPES,
  type KbsEventKind,
  type KbsFacilityType,
  type KbsEndpointMode,
  type KbsOutcome,
  type KvkkDecision,
  type KvkkRecordCategory,
  type KvkkRequestStatus,
  type KvkkRequestType,
  type TurkeyPackField,
  type TurkeyPackRefusalReason,
} from "@ranza/turkey-pack";
import { getComposition } from "./composition";
import { currentViewer, entitledProperties } from "./viewer";

/**
 * Working the Turkey pack from the Workspace (ADR 0083).
 *
 * Every command goes through the composition root under the acting user's
 * context (ADR 0007), and the database functions decide whether it lands, so
 * nothing here checks a permission. An outcome carries no English: the
 * component chooses the copy from `status`, `reason` and `field`.
 */

export type ComplianceOutcome =
  | { status: "done" }
  | { status: "invalid"; field: TurkeyPackField | "request" }
  | { status: "refused"; reason: TurkeyPackRefusalReason }
  /** Something the module did not expect; it has been reported. */
  | { status: "error" };

type Failed = Exclude<ComplianceOutcome, { status: "done" }>;

const TURKEY_PACK = { moduleKey: "turkey_pack", capabilityKey: "turkey_pack" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const KBS_EVENTS: readonly KbsEventKind[] = [
  "check_in",
  "check_out",
  "room_change",
];
const FACILITY_TYPES: readonly KbsFacilityType[] = [
  "hotel",
  "dormitory",
  "hostel",
  "apart",
];
const ENDPOINT_MODES: readonly KbsEndpointMode[] = [
  "xml_export",
  "sandbox_http",
  "live_http",
];

function named(error: unknown, name: string): error is Error {
  return error instanceof Error && error.name === name;
}

/**
 * What a failed command becomes. A refusal or a bad input is an answer; any
 * other failure is a defect or an outage, so it is shown as a plain error and
 * recorded: the screen says "try again", and this is the only place anybody
 * learns it happened.
 */
function outcomeOf(
  command: string,
  context: Record<string, string>,
  error: unknown,
): Failed {
  if (named(error, "TurkeyPackInputError")) {
    return {
      status: "invalid",
      field: (error as Error & { field: TurkeyPackField }).field,
    };
  }
  if (named(error, "TurkeyPackRefusedError")) {
    return {
      status: "refused",
      reason: (error as Error & { reason: TurkeyPackRefusalReason }).reason,
    };
  }
  console.error(`turkey_pack.${command}_failed`, context, error);
  return { status: "error" };
}

interface Scope {
  userId: string;
  organizationId: string;
}

/** The Organization a Property belongs to, among those the viewer may use the pack at. */
async function organizationOf(propertyId: string): Promise<string | null> {
  const entitled = await entitledProperties(TURKEY_PACK);
  return (
    entitled.find((property) => property.propertyId === propertyId)
      ?.organizationId ?? null
  );
}

async function runWithData<T>(
  command: string,
  locale: string,
  propertyId: string,
  ids: readonly string[],
  work: (scope: Scope) => Promise<T>,
): Promise<Failed | { status: "done"; data: T }> {
  if (
    !isSupportedLocale(locale) ||
    !UUID.test(propertyId) ||
    !ids.every((id) => UUID.test(id))
  ) {
    return { status: "invalid", field: "request" };
  }
  const viewer = await currentViewer();
  if (!viewer) return { status: "refused", reason: "not_permitted" };
  const organizationId = await organizationOf(propertyId);
  if (!organizationId) return { status: "refused", reason: "not_permitted" };

  try {
    const data = await work({ userId: viewer.userId, organizationId });
    revalidatePath(`/${locale}/compliance`);
    return { status: "done", data };
  } catch (error: unknown) {
    const outcome = outcomeOf(
      command,
      { propertyId, userId: viewer.userId },
      error,
    );
    // A refusal usually means the page is older than the truth: the next read
    // shows what is true now.
    if (outcome.status !== "invalid") revalidatePath(`/${locale}/compliance`);
    return outcome;
  }
}

async function run(
  command: string,
  locale: string,
  propertyId: string,
  ids: readonly string[],
  work: (scope: Scope) => Promise<void>,
): Promise<ComplianceOutcome> {
  const outcome = await runWithData(command, locale, propertyId, ids, work);
  return outcome.status === "done" ? { status: "done" } : outcome;
}

/** A day as the form posts it, or null for one that is not on the calendar. */
function calendarDay(value: string): string | null {
  if (!DAY.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
    ? value
    : null;
}

const invalid = (field: TurkeyPackField | "request"): Failed => ({
  status: "invalid",
  field,
});

export interface DownloadedFile {
  fileName: string;
  xml: string;
}

export async function saveKbsSettingsAction(
  locale: string,
  propertyId: string,
  data: {
    facilityCode: string;
    facilityType: string;
    endpointMode: string;
    enabled: boolean;
  },
): Promise<ComplianceOutcome> {
  if (
    !FACILITY_TYPES.includes(data.facilityType as KbsFacilityType) ||
    !ENDPOINT_MODES.includes(data.endpointMode as KbsEndpointMode)
  ) {
    return invalid("facility");
  }
  return run("save_kbs_settings", locale, propertyId, [], ({ userId }) =>
    getComposition().turkeyPack.saveKbsSettings(userId, {
      propertyId,
      facilityCode: data.facilityCode,
      facilityType: data.facilityType as KbsFacilityType,
      endpointMode: data.endpointMode as KbsEndpointMode,
      enabled: data.enabled,
    }),
  );
}

/** Prepares the report and hands back its file in one step, so the common case is one click. */
export async function prepareKbsReportAction(
  locale: string,
  propertyId: string,
  stayId: string,
  eventKind: string,
): Promise<Failed | { status: "done"; data: DownloadedFile }> {
  if (!KBS_EVENTS.includes(eventKind as KbsEventKind))
    return invalid("request");
  return runWithData(
    "prepare_kbs_report",
    locale,
    propertyId,
    [stayId],
    async ({ userId }) => {
      const pack = getComposition().turkeyPack;
      const dispatchId = await pack.prepareKbsReport(
        userId,
        stayId,
        eventKind as KbsEventKind,
      );
      return pack.kbsFile(userId, dispatchId);
    },
  );
}

export async function kbsFileAction(
  locale: string,
  propertyId: string,
  dispatchId: string,
): Promise<Failed | { status: "done"; data: DownloadedFile }> {
  return runWithData(
    "kbs_file",
    locale,
    propertyId,
    [dispatchId],
    ({ userId }) => getComposition().turkeyPack.kbsFile(userId, dispatchId),
  );
}

export async function recordKbsOutcomeAction(
  locale: string,
  propertyId: string,
  dispatchId: string,
  outcome: KbsOutcome,
): Promise<ComplianceOutcome> {
  return run(
    "record_kbs_outcome",
    locale,
    propertyId,
    [dispatchId],
    ({ userId }) =>
      getComposition().turkeyPack.recordKbsOutcome(userId, dispatchId, outcome),
  );
}

export async function retryKbsDispatchAction(
  locale: string,
  propertyId: string,
  dispatchId: string,
): Promise<ComplianceOutcome> {
  return run(
    "retry_kbs_dispatch",
    locale,
    propertyId,
    [dispatchId],
    ({ userId }) =>
      getComposition().turkeyPack.retryKbsDispatch(userId, dispatchId),
  );
}

export async function configureGibSeriesAction(
  locale: string,
  propertyId: string,
  data: {
    fiscalYear: number;
    documentKind: string;
    seriesPrefix: string;
    issuerVkn: string;
    issuerTitle: string;
    issuerTaxOffice: string;
  },
): Promise<ComplianceOutcome> {
  if (
    (data.documentKind !== "e_arsiv" && data.documentKind !== "e_fatura") ||
    !Number.isInteger(data.fiscalYear)
  ) {
    return invalid("series");
  }
  return run("configure_gib_series", locale, propertyId, [], ({ userId }) =>
    getComposition().turkeyPack.configureGibSeries(userId, {
      propertyId,
      fiscalYear: data.fiscalYear,
      documentKind: data.documentKind as "e_arsiv" | "e_fatura",
      seriesPrefix: data.seriesPrefix,
      issuerVkn: data.issuerVkn,
      issuerTitle: data.issuerTitle,
      issuerTaxOffice: data.issuerTaxOffice,
    }),
  );
}

export async function issueGibDocumentAction(
  locale: string,
  propertyId: string,
  data: {
    folioId: string;
    seriesId: string;
    buyerName: string;
    buyerTaxId: string;
    buyerTaxOffice: string;
    idempotencyKey: string;
  },
): Promise<Failed | { status: "done"; data: { documentId: string } }> {
  return runWithData(
    "issue_gib_document",
    locale,
    propertyId,
    [data.folioId, data.seriesId],
    async ({ userId }) => ({
      documentId: await getComposition().turkeyPack.issueGibDocument(userId, {
        folioId: data.folioId,
        seriesId: data.seriesId,
        buyerName: data.buyerName,
        buyerTaxId: data.buyerTaxId,
        buyerTaxOffice: data.buyerTaxOffice,
        idempotencyKey: data.idempotencyKey,
      }),
    }),
  );
}

export async function gibDocumentFileAction(
  locale: string,
  propertyId: string,
  documentId: string,
): Promise<Failed | { status: "done"; data: DownloadedFile }> {
  return runWithData(
    "gib_document_file",
    locale,
    propertyId,
    [documentId],
    ({ userId }) =>
      getComposition().turkeyPack.gibDocumentXml(userId, documentId),
  );
}

export async function recordGibSubmissionAction(
  locale: string,
  propertyId: string,
  documentId: string,
  status: "submitted" | "accepted",
  reference: string,
): Promise<ComplianceOutcome> {
  return run(
    "record_gib_submission",
    locale,
    propertyId,
    [documentId],
    ({ userId }) =>
      getComposition().turkeyPack.recordGibSubmission(userId, documentId, {
        status,
        reference: reference.trim() || null,
      }),
  );
}

export async function cancelGibDocumentAction(
  locale: string,
  propertyId: string,
  documentId: string,
  reason: string,
): Promise<ComplianceOutcome> {
  return run(
    "cancel_gib_document",
    locale,
    propertyId,
    [documentId],
    ({ userId }) =>
      getComposition().turkeyPack.cancelGibDocument(userId, documentId, reason),
  );
}

export async function setKvkkRetentionAction(
  locale: string,
  propertyId: string,
  data: { category: string; retentionDays: number; legalBasis: string },
): Promise<ComplianceOutcome> {
  if (!KVKK_RECORD_CATEGORIES.includes(data.category as KvkkRecordCategory)) {
    return invalid("category");
  }
  return run(
    "set_kvkk_retention",
    locale,
    propertyId,
    [],
    ({ userId, organizationId }) =>
      getComposition().turkeyPack.setKvkkRetention(userId, {
        organizationId,
        category: data.category as KvkkRecordCategory,
        retentionDays: data.retentionDays,
        legalBasis: data.legalBasis,
      }),
  );
}

export async function openKvkkRequestAction(
  locale: string,
  propertyId: string,
  data: {
    guestId: string;
    requestType: string;
    receivedOn: string;
    note: string;
  },
): Promise<ComplianceOutcome> {
  const receivedOn = calendarDay(data.receivedOn);
  if (!receivedOn) return invalid("request");
  if (!KVKK_REQUEST_TYPES.includes(data.requestType as KvkkRequestType)) {
    return invalid("request");
  }
  return run(
    "open_kvkk_request",
    locale,
    propertyId,
    [data.guestId],
    async ({ userId }) => {
      await getComposition().turkeyPack.openKvkkRequest(userId, {
        guestId: data.guestId,
        requestType: data.requestType as KvkkRequestType,
        receivedOn,
        note: data.note,
      });
    },
  );
}

export async function resolveKvkkRequestAction(
  locale: string,
  propertyId: string,
  requestId: string,
  decision: string,
  note: string,
): Promise<Failed | { status: "done"; data: { status: KvkkRequestStatus } }> {
  if (!["in_review", "fulfilled", "rejected"].includes(decision)) {
    return invalid("decision");
  }
  return runWithData(
    "resolve_kvkk_request",
    locale,
    propertyId,
    [requestId],
    async ({ userId }) => ({
      status: await getComposition().turkeyPack.resolveKvkkRequest(
        userId,
        requestId,
        decision as KvkkDecision,
        note,
      ),
    }),
  );
}

export async function searchKvkkGuestsAction(
  locale: string,
  propertyId: string,
  text: string,
): Promise<
  Failed | { status: "done"; data: { id: string; fullName: string }[] }
> {
  return runWithData(
    "search_kvkk_guests",
    locale,
    propertyId,
    [],
    ({ userId, organizationId }) =>
      getComposition().turkeyPack.searchKvkkGuests(
        userId,
        organizationId,
        text,
      ),
  );
}
