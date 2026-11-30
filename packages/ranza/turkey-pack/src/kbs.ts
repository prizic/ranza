import { withOrganizationContext } from "@ranza/db";
import type {
  KbsDispatchRow,
  KbsDispatchStatus,
  KbsEndpointMode,
  KbsFile,
  KbsOutcome,
  KbsQueueRow,
  KbsSettings,
  SaveKbsSettingsInput,
} from "./contracts";
import { TurkeyPackInputError, TurkeyPackRefusedError } from "./errors";
import {
  buildKbsPayload,
  type KbsDocumentType,
  type KbsEventKind,
  type KbsFacilityType,
  type KbsReport,
} from "./kbs-xml";
import type { TurkeyPackDeps, TurkeyPackTransaction } from "./ports";
import { refusal } from "./refusals";

const day = (value: Date): string => value.toISOString().slice(0, 10);

interface IdentityRow {
  out_stay_id: string;
  out_guest_id: string;
  out_full_name: string;
  out_date_of_birth: Date | null;
  out_nationality: string | null;
  out_document_type: KbsDocumentType;
  out_document_number: string;
  out_unit_name: string;
  out_starts_on: Date;
  out_ends_on: Date;
}

/**
 * Police identity reporting (KBS) at a Property: its configuration, the queue
 * of Guests owed a report, the ledger of reports and the file for each.
 *
 * The full identity number is read only to build or to check a report, through
 * a function that records the reading, and is not kept: the ledger holds the
 * number masked and the hash of the report as sent (ADR 0083).
 */
export function createKbs(deps: TurkeyPackDeps) {
  async function settings(
    userId: string,
    propertyId: string,
  ): Promise<KbsSettings | null> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const row = await tx.trKbsSetting.findUnique({ where: { propertyId } });
      return row
        ? {
            propertyId: row.propertyId,
            facilityCode: row.facilityCode,
            facilityType: row.facilityType as KbsFacilityType,
            endpointMode: row.endpointMode as KbsEndpointMode,
            enabled: row.enabled,
          }
        : null;
    });
  }

  async function saveKbsSettings(
    userId: string,
    input: SaveKbsSettingsInput,
  ): Promise<void> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      try {
        await tx.$executeRaw`
          select app.tr_kbs_save_settings(
            ${input.propertyId}::uuid, ${input.facilityCode}, ${input.facilityType},
            ${input.endpointMode}, ${input.enabled}
          )`;
      } catch (error: unknown) {
        throw refusal(error);
      }
    });
  }

  async function kbsQueue(
    userId: string,
    propertyId: string,
  ): Promise<KbsQueueRow[]> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      try {
        const rows = await tx.$queryRaw<
          {
            out_stay_id: string;
            out_event_kind: KbsEventKind;
            out_guest_name: string;
            out_unit_name: string;
            out_starts_on: Date;
            out_ends_on: Date;
            out_document_type: KbsDocumentType | null;
            out_document_masked: string | null;
            out_identity_valid: boolean;
          }[]
        >`select * from app.tr_kbs_queue(${propertyId}::uuid)`;
        return rows.map((row) => ({
          stayId: row.out_stay_id,
          eventKind: row.out_event_kind,
          guestName: row.out_guest_name,
          unitName: row.out_unit_name,
          startsOn: day(row.out_starts_on),
          endsOn: day(row.out_ends_on),
          documentType: row.out_document_type,
          documentMasked: row.out_document_masked,
          identityValid: row.out_identity_valid,
        }));
      } catch (error: unknown) {
        throw refusal(error);
      }
    });
  }

  async function kbsDispatches(
    userId: string,
    propertyId: string,
    limit = 50,
  ): Promise<KbsDispatchRow[]> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const rows = await tx.trKbsDispatch.findMany({
        where: { propertyId },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        take: limit,
      });
      return rows.map((row) => ({
        id: row.id,
        stayId: row.stayId,
        eventKind: row.eventKind as KbsEventKind,
        documentType: row.documentType as KbsDocumentType,
        documentMasked: row.documentNumberMasked,
        status: row.status as KbsDispatchStatus,
        externalReference: row.externalReference,
        errorMessage: row.errorMessage,
        attemptCount: row.attemptCount,
        createdAt: row.createdAt.toISOString(),
        submittedAt: row.submittedAt?.toISOString() ?? null,
      }));
    });
  }

  /** Reads the Stay's identity and the Property's configuration into a report. */
  async function readReport(
    tx: TurkeyPackTransaction,
    stayId: string,
    eventKind: KbsEventKind,
  ): Promise<{ report: KbsReport; propertyId: string; mode: KbsEndpointMode }> {
    const [identity] = await tx.$queryRaw<IdentityRow[]>`
      select * from app.tr_kbs_identity_for_stay(${stayId}::uuid)`;
    const stay = await tx.stay.findUnique({
      where: { id: stayId },
      select: { propertyId: true },
    });
    if (!identity || !stay) throw new TurkeyPackRefusedError("not_permitted");
    const configured = await tx.trKbsSetting.findUnique({
      where: { propertyId: stay.propertyId },
    });
    if (!configured?.enabled) throw new TurkeyPackRefusedError("kbs_off");
    return {
      propertyId: stay.propertyId,
      mode: configured.endpointMode as KbsEndpointMode,
      report: {
        facilityCode: configured.facilityCode,
        facilityType: configured.facilityType as KbsFacilityType,
        eventKind,
        stayId,
        fullName: identity.out_full_name,
        dateOfBirth: identity.out_date_of_birth
          ? day(identity.out_date_of_birth)
          : null,
        nationality: identity.out_nationality,
        documentType: identity.out_document_type,
        documentNumber: identity.out_document_number,
        unitName: identity.out_unit_name,
        startsOn: day(identity.out_starts_on),
        endsOn: day(identity.out_ends_on),
      },
    };
  }

  /**
   * Builds the report for a Stay and records it, pending. The same Stay in the
   * same state gives the same key, so asking twice is asking once.
   */
  async function prepareKbsReport(
    userId: string,
    stayId: string,
    eventKind: KbsEventKind,
  ): Promise<string> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      try {
        const { report } = await readReport(tx, stayId, eventKind);
        const payload = buildKbsPayload(report);
        const key = `kbs:${eventKind}:${stayId}:${payload.sha256.slice(0, 16)}`;
        const [row] = await tx.$queryRaw<{ id: string }[]>`
          select app.tr_kbs_record_dispatch(
            ${stayId}::uuid, ${eventKind}, ${payload.sha256}, ${payload.maskedXml}, ${key}
          ) as id`;
        if (!row) throw new TurkeyPackRefusedError("not_permitted");
        return row.id;
      } catch (error: unknown) {
        throw refusal(error);
      }
    });
  }

  /**
   * The report as it was sent, rebuilt from the Stay and checked against the
   * hash the ledger recorded. A Guest whose particulars changed since is not
   * sent a different report under the old record's name (TR-S1-15).
   */
  async function rebuild(tx: TurkeyPackTransaction, dispatchId: string) {
    const dispatch = await tx.trKbsDispatch.findUnique({
      where: { id: dispatchId },
    });
    if (!dispatch) throw new TurkeyPackRefusedError("not_permitted");
    const { report, mode } = await readReport(
      tx,
      dispatch.stayId,
      dispatch.eventKind as KbsEventKind,
    );
    const payload = buildKbsPayload(report);
    if (payload.sha256 !== dispatch.payloadSha256) {
      throw new TurkeyPackRefusedError("payload_changed");
    }
    return { dispatch, payload, report, mode };
  }

  async function kbsFile(userId: string, dispatchId: string): Promise<KbsFile> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      try {
        const { dispatch, payload } = await rebuild(tx, dispatchId);
        return {
          fileName: `kbs-${dispatch.eventKind}-${dispatch.id}.xml`,
          xml: payload.xml,
        };
      } catch (error: unknown) {
        throw refusal(error);
      }
    });
  }

  /** Records what happened outside: a reference from the portal, or a failure. */
  async function recordKbsOutcome(
    userId: string,
    dispatchId: string,
    outcome: KbsOutcome,
  ): Promise<void> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      try {
        const current = await tx.trKbsDispatch.findUnique({
          where: { id: dispatchId },
          select: { status: true },
        });
        if (!current) throw new TurkeyPackRefusedError("not_permitted");
        if (outcome.status === "acknowledged") {
          if (current.status === "pending") {
            await tx.$executeRaw`select app.tr_kbs_mark_dispatch(${dispatchId}::uuid, 'submitted')`;
          }
          await tx.$executeRaw`select app.tr_kbs_mark_dispatch(
            ${dispatchId}::uuid, 'acknowledged', ${outcome.reference})`;
        } else {
          await tx.$executeRaw`select app.tr_kbs_mark_dispatch(
            ${dispatchId}::uuid, 'failed', null, ${outcome.message})`;
        }
      } catch (error: unknown) {
        throw refusal(error);
      }
    });
  }

  /** Puts a failed report back to pending, to be tried again. */
  async function retryKbsDispatch(
    userId: string,
    dispatchId: string,
  ): Promise<void> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      try {
        await tx.$executeRaw`select app.tr_kbs_mark_dispatch(${dispatchId}::uuid, 'pending')`;
      } catch (error: unknown) {
        throw refusal(error);
      }
    });
  }

  /**
   * Sends a report through the injected transport, for a Property whose
   * endpoint is not an export. Records the outcome whichever it is: an
   * unreachable service is a failed attempt on the ledger and not a thrown
   * error, so the queue shows it.
   */
  async function submitKbsDispatch(
    userId: string,
    dispatchId: string,
  ): Promise<KbsOutcome> {
    const transport = deps.transport;
    if (!transport) throw new TurkeyPackRefusedError("transport_unavailable");
    const prepared = await withOrganizationContext(
      deps.db,
      { userId },
      async (tx) => {
        try {
          const { dispatch, payload, report, mode } = await rebuild(
            tx,
            dispatchId,
          );
          if (mode === "xml_export") throw new TurkeyPackInputError("facility");
          if (dispatch.status !== "pending") {
            throw new TurkeyPackRefusedError("bad_transition");
          }
          await tx.$executeRaw`select app.tr_kbs_mark_dispatch(${dispatchId}::uuid, 'submitted')`;
          return { dispatch, payload, report, mode };
        } catch (error: unknown) {
          throw refusal(error);
        }
      },
    );
    const result = await transport.post({
      path: `/kbs/${prepared.mode === "live_http" ? "live" : "sandbox"}/reports`,
      body: prepared.payload.xml,
      idempotencyKey: prepared.dispatch.idempotencyKey,
    });
    const outcome: KbsOutcome =
      result.outcome === "accepted"
        ? { status: "acknowledged", reference: result.reference }
        : { status: "failed", message: result.message };
    await recordKbsOutcome(userId, dispatchId, outcome);
    return outcome;
  }

  return {
    kbsSettings: settings,
    saveKbsSettings,
    kbsQueue,
    kbsDispatches,
    prepareKbsReport,
    kbsFile,
    recordKbsOutcome,
    retryKbsDispatch,
    submitKbsDispatch,
  };
}
