import { withOrganizationContext } from "@ranza/db";
import {
  KVKK_RECORD_CATEGORIES,
  KVKK_REQUEST_TYPES,
  type KvkkDecision,
  type KvkkRecordCategory,
  type KvkkRequestRow,
  type KvkkRequestStatus,
  type KvkkRequestType,
  type RetentionRow,
} from "./contracts";
import { TurkeyPackInputError } from "./errors";
import type { TurkeyPackDeps } from "./ports";
import { refusal } from "./refusals";

const day = (value: Date): string => value.toISOString().slice(0, 10);

/**
 * KVKK: how long an Organization keeps each category of record, and the register
 * of requests under article 11 with the thirty days the law gives to answer.
 *
 * An erasure is carried out by the one erasure Guest 360 already has
 * (`app.anonymize_guest`); this module registers and answers the request and
 * never deletes anything of its own (ADR 0083).
 */
export function createKvkk(deps: TurkeyPackDeps) {
  async function kvkkRetention(
    userId: string,
    organizationId: string,
  ): Promise<RetentionRow[]> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const rows = await tx.trKvkkRetentionPolicy.findMany({
        where: { organizationId },
      });
      return rows
        .map((row) => ({
          category: row.recordCategory as KvkkRecordCategory,
          retentionDays: row.retentionDays,
          legalBasis: row.legalBasis,
          updatedAt: row.updatedAt.toISOString(),
        }))
        .sort(
          (a, b) =>
            KVKK_RECORD_CATEGORIES.indexOf(a.category) -
            KVKK_RECORD_CATEGORIES.indexOf(b.category),
        );
    });
  }

  async function setKvkkRetention(
    userId: string,
    input: {
      organizationId: string;
      category: KvkkRecordCategory;
      retentionDays: number;
      legalBasis: string;
    },
  ): Promise<void> {
    if (
      !KVKK_RECORD_CATEGORIES.includes(input.category) ||
      !Number.isInteger(input.retentionDays) ||
      input.retentionDays < 1 ||
      input.retentionDays > 36_500
    ) {
      throw new TurkeyPackInputError("retention");
    }
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      try {
        await tx.$queryRaw`select app.tr_kvkk_set_retention(
          ${input.organizationId}::uuid, ${input.category},
          ${input.retentionDays}::integer, ${input.legalBasis})`;
      } catch (error: unknown) {
        throw refusal(error);
      }
    });
  }

  async function kvkkRequests(
    userId: string,
    organizationId: string,
  ): Promise<KvkkRequestRow[]> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const rows = await tx.trKvkkRequest.findMany({
        where: { organizationId },
        orderBy: [{ dueOn: "asc" }, { id: "asc" }],
        include: { guest: { select: { fullName: true } } },
      });
      return rows.map((row) => ({
        id: row.id,
        guestId: row.guestId,
        guestName: row.guest.fullName,
        requestType: row.requestType as KvkkRequestType,
        status: row.status as KvkkRequestStatus,
        receivedOn: day(row.receivedOn),
        dueOn: day(row.dueOn),
        requestNote: row.requestNote,
        resolutionNote: row.resolutionNote,
        closedAt: row.closedAt?.toISOString() ?? null,
      }));
    });
  }

  async function openKvkkRequest(
    userId: string,
    input: {
      guestId: string;
      requestType: KvkkRequestType;
      receivedOn: string;
      note: string | null;
    },
  ): Promise<string> {
    if (!KVKK_REQUEST_TYPES.includes(input.requestType)) {
      throw new TurkeyPackInputError("request");
    }
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      try {
        const [row] = await tx.$queryRaw<{ id: string }[]>`
          select app.tr_kvkk_open_request(
            ${input.guestId}::uuid, ${input.requestType},
            ${input.receivedOn}::date, ${input.note?.trim() || null}) as id`;
        if (!row) throw new TurkeyPackInputError("request");
        return row.id;
      } catch (error: unknown) {
        throw refusal(error);
      }
    });
  }

  /** Answers a request; returns the status it ended in (a legal hold closes an erasure as such). */
  async function resolveKvkkRequest(
    userId: string,
    requestId: string,
    decision: KvkkDecision,
    note: string | null,
  ): Promise<KvkkRequestStatus> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      try {
        const [row] = await tx.$queryRaw<{ status: KvkkRequestStatus }[]>`
          select app.tr_kvkk_resolve_request(
            ${requestId}::uuid, ${decision}, ${note?.trim() || null}) as status`;
        if (!row) throw new TurkeyPackInputError("decision");
        return row.status;
      } catch (error: unknown) {
        throw refusal(error);
      }
    });
  }

  /**
   * Guests of an Organization by name, for registering a request against one.
   * What the viewer's role may not read comes back empty, as a policy decides.
   */
  async function searchKvkkGuests(
    userId: string,
    organizationId: string,
    text: string,
  ): Promise<{ id: string; fullName: string }[]> {
    const needle = text.trim();
    if (needle.length < 2) return [];
    return withOrganizationContext(deps.db, { userId }, (tx) =>
      tx.guest.findMany({
        where: {
          organizationId,
          anonymizedAt: null,
          fullName: { contains: needle, mode: "insensitive" },
        },
        select: { id: true, fullName: true },
        orderBy: [{ fullName: "asc" }, { id: "asc" }],
        take: 8,
      }),
    );
  }

  return {
    searchKvkkGuests,
    kvkkRetention,
    setKvkkRetention,
    kvkkRequests,
    openKvkkRequest,
    resolveKvkkRequest,
  };
}
