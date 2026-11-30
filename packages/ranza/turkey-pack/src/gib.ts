import { randomUUID } from "node:crypto";
import { withOrganizationContext } from "@ranza/db";
import type {
  ConfigureSeriesInput,
  GibDocumentRow,
  GibDocumentStatus,
  GibSeriesRow,
  InvoiceLine,
  InvoicePreview,
  IssueDocumentInput,
} from "./contracts";
import { TurkeyPackInputError, TurkeyPackRefusedError } from "./errors";
import { validateTcKimlik, validateVkn } from "./identity";
import type { TurkeyPackDeps, TurkeyPackTransaction } from "./ports";
import { refusal } from "./refusals";
import { sha256Hex } from "./xml";
import { buildUblInvoice, type GibDocumentKind } from "./ubl";

const day = (value: Date): string => value.toISOString().slice(0, 10);

interface HeaderRow {
  out_folio_id: string;
  out_property_id: string;
  out_organization_id: string;
  out_property_name: string;
  out_currency: string;
  out_folio_status: string;
  out_billing_party_name: string | null;
  out_billing_tax_id: string | null;
  out_guest_name: string | null;
  out_issue_date: Date;
  out_issue_time: string;
  out_subtotal_minor: bigint;
  out_tax_minor: bigint;
}

interface BasisRow {
  out_row_kind: "charge" | "tax" | "allowance";
  out_line_id: string;
  out_parent_line_id: string | null;
  out_description: string;
  out_amount_minor: bigint;
  out_tax_type: string | null;
  out_tax_code: string | null;
  out_tax_rate_bps: number | null;
}

function seriesRow(row: {
  id: string;
  propertyId: string;
  fiscalYear: number;
  documentKind: string;
  seriesPrefix: string;
  lastSequence: number;
  issuerVkn: string;
  issuerTitle: string;
  issuerTaxOffice: string;
}): GibSeriesRow {
  return {
    id: row.id,
    propertyId: row.propertyId,
    fiscalYear: row.fiscalYear,
    documentKind: row.documentKind as GibSeriesRow["documentKind"],
    seriesPrefix: row.seriesPrefix,
    lastSequence: row.lastSequence,
    issuerVkn: row.issuerVkn,
    issuerTitle: row.issuerTitle,
    issuerTaxOffice: row.issuerTaxOffice,
  };
}

/** A buyer's tax number is a VKN or a T.C. kimlik number, or absent. */
function checkedBuyerTaxId(value: string | null): string | null {
  const trimmed = value?.trim() ?? "";
  if (trimmed === "") return null;
  if (!validateVkn(trimmed) && !validateTcKimlik(trimmed)) {
    throw new TurkeyPackInputError("buyer");
  }
  return trimmed;
}

/**
 * e-Arsiv and e-Fatura documents issued from a Folio (ADR 0083).
 *
 * The module builds the UBL-TR text and the database numbers it: the number is
 * allocated under the series lock, written into the text, and the text hashed,
 * so a document is never numbered twice or left with a gap. What leaves the
 * database as a document is the text it stored and the hash it computed.
 */
export function createGib(deps: TurkeyPackDeps) {
  async function gibSeries(
    userId: string,
    propertyId: string,
  ): Promise<GibSeriesRow[]> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const rows = await tx.trGibSeries.findMany({
        where: { propertyId },
        orderBy: [{ fiscalYear: "desc" }, { seriesPrefix: "asc" }],
      });
      return rows.map(seriesRow);
    });
  }

  async function configureGibSeries(
    userId: string,
    input: ConfigureSeriesInput,
  ): Promise<void> {
    if (!validateVkn(input.issuerVkn.trim())) {
      throw new TurkeyPackInputError("series");
    }
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      try {
        await tx.$queryRaw`
          select app.tr_gib_configure_series(
            ${input.propertyId}::uuid, ${input.fiscalYear}::integer, ${input.documentKind},
            ${input.seriesPrefix}, ${input.issuerVkn.trim()}, ${input.issuerTitle},
            ${input.issuerTaxOffice})`;
      } catch (error: unknown) {
        throw refusal(error);
      }
    });
  }

  async function readInvoice(tx: TurkeyPackTransaction, folioId: string) {
    const [header] = await tx.$queryRaw<HeaderRow[]>`
      select * from app.tr_gib_folio_header(${folioId}::uuid)`;
    if (!header) throw new TurkeyPackRefusedError("not_permitted");
    const basis = await tx.$queryRaw<BasisRow[]>`
      select * from app.tr_gib_folio_lines(${folioId}::uuid)`;
    return { header, basis };
  }

  /** A Folio as an invoice: what would be billed, and the series it could be numbered from. */
  async function invoicePreview(
    userId: string,
    folioId: string,
  ): Promise<InvoicePreview> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      try {
        const { header, basis } = await readInvoice(tx, folioId);
        const series = await tx.trGibSeries.findMany({
          where: {
            propertyId: header.out_property_id,
            fiscalYear: Number(day(header.out_issue_date).slice(0, 4)),
          },
          orderBy: { seriesPrefix: "asc" },
        });
        const live = await tx.trGibDocument.findFirst({
          where: { folioId, status: { not: "cancelled" } },
          select: { id: true },
        });
        const lines: InvoiceLine[] = basis.map((row) => ({
          kind: row.out_row_kind,
          description: row.out_description,
          amountMinor: Number(row.out_amount_minor),
          taxCode: row.out_tax_code,
          taxRateBps: row.out_tax_rate_bps,
        }));
        return {
          folioId,
          propertyId: header.out_property_id,
          propertyName: header.out_property_name,
          currency: header.out_currency,
          folioStatus: header.out_folio_status,
          guestName: header.out_guest_name,
          billingPartyName: header.out_billing_party_name,
          billingTaxId: header.out_billing_tax_id,
          issueDate: day(header.out_issue_date),
          subtotalMinor: Number(header.out_subtotal_minor),
          taxMinor: Number(header.out_tax_minor),
          lines,
          series: series
            .filter((row) => row.documentKind !== "e_mustahsil")
            .map(seriesRow),
          liveDocumentId: live?.id ?? null,
        };
      } catch (error: unknown) {
        throw refusal(error);
      }
    });
  }

  /** Issues a document for a Folio. A retry with the same key answers with the one it wrote. */
  async function issueGibDocument(
    userId: string,
    input: IssueDocumentInput,
  ): Promise<string> {
    const buyerName = input.buyerName.trim();
    if (buyerName === "") throw new TurkeyPackInputError("buyer");
    const buyerTaxId = checkedBuyerTaxId(input.buyerTaxId);
    const buyerTaxOffice = input.buyerTaxOffice?.trim() || null;

    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      try {
        const { header, basis } = await readInvoice(tx, input.folioId);
        const series = await tx.trGibSeries.findUnique({
          where: { id: input.seriesId },
        });
        if (!series || series.propertyId !== header.out_property_id) {
          throw new TurkeyPackRefusedError("series_not_found");
        }
        if (header.out_currency !== "TRY") {
          throw new TurkeyPackRefusedError("currency_not_supported");
        }
        const kind = series.documentKind as GibDocumentKind;
        const charges = basis
          .filter((row) => row.out_row_kind === "charge")
          .map((row) => ({
            id: row.out_line_id,
            description: row.out_description,
            amountMinor: row.out_amount_minor,
          }));
        const allowancesMinor = -basis
          .filter((row) => row.out_row_kind === "allowance")
          .reduce((sum, row) => sum + row.out_amount_minor, 0n);
        const ettn = randomUUID();
        const template = buildUblInvoice({
          kind,
          ettn,
          issueDate: day(header.out_issue_date),
          issueTime: header.out_issue_time,
          currency: "TRY",
          supplier: {
            name: series.issuerTitle,
            taxId: series.issuerVkn,
            taxOffice: series.issuerTaxOffice,
          },
          customer: {
            name: buyerName,
            taxId: buyerTaxId,
            taxOffice: buyerTaxOffice,
          },
          charges,
          allowancesMinor,
          taxes: basis
            .filter((row) => row.out_row_kind === "tax")
            .map((row) => ({
              parentLineId: row.out_parent_line_id,
              amountMinor: row.out_amount_minor,
              taxType: row.out_tax_type,
              taxName: row.out_tax_code,
              rateBps: row.out_tax_rate_bps,
            })),
          note: null,
        });
        const [row] = await tx.$queryRaw<{ id: string }[]>`
          select app.tr_gib_issue_document(
            ${input.folioId}::uuid, ${input.seriesId}::uuid, ${buyerName},
            ${buyerTaxId}, ${buyerTaxOffice}, ${ettn}::uuid,
            ${day(header.out_issue_date)}::date,
            ${header.out_subtotal_minor}::bigint, ${header.out_tax_minor}::bigint,
            ${template}, ${input.idempotencyKey}
          ) as id`;
        if (!row) throw new TurkeyPackRefusedError("not_permitted");
        return row.id;
      } catch (error: unknown) {
        throw refusal(error);
      }
    });
  }

  async function gibDocuments(
    userId: string,
    propertyId: string,
    limit = 50,
  ): Promise<GibDocumentRow[]> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const rows = await tx.trGibDocument.findMany({
        where: { propertyId },
        orderBy: [{ issuedAt: "desc" }, { id: "asc" }],
        take: limit,
        include: { events: { orderBy: { createdAt: "asc" } } },
      });
      return rows.map((row) => ({
        id: row.id,
        propertyId: row.propertyId,
        folioId: row.folioId,
        documentKind: row.documentKind as GibDocumentRow["documentKind"],
        documentNumber: row.documentNumber,
        ettn: row.ettn,
        buyerName: row.buyerName,
        buyerTaxId: row.buyerTaxId,
        currency: row.currency,
        subtotalMinor: Number(row.subtotalMinor),
        taxMinor: Number(row.taxMinor),
        totalMinor: Number(row.totalMinor),
        status: row.status as GibDocumentStatus,
        cancelReason: row.cancelReason,
        issuedAt: row.issuedAt.toISOString(),
        events: row.events.map((event) => ({
          eventKind: event.eventKind,
          reason: event.reason,
          externalReference: event.externalReference,
          createdAt: event.createdAt.toISOString(),
        })),
      }));
    });
  }

  /** The stored text, checked against the hash computed when it was stored. */
  async function gibDocumentXml(
    userId: string,
    documentId: string,
  ): Promise<{ fileName: string; xml: string }> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const row = await tx.trGibDocument.findUnique({
        where: { id: documentId },
        select: { ublTrXml: true, xmlSha256: true, documentNumber: true },
      });
      if (!row) throw new TurkeyPackRefusedError("not_permitted");
      if (sha256Hex(row.ublTrXml) !== row.xmlSha256) {
        throw new TurkeyPackRefusedError("payload_changed");
      }
      return { fileName: `${row.documentNumber}.xml`, xml: row.ublTrXml };
    });
  }

  async function recordGibSubmission(
    userId: string,
    documentId: string,
    outcome: { status: "submitted" | "accepted"; reference: string | null },
  ): Promise<void> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      try {
        await tx.$executeRaw`select app.tr_gib_record_submission(
          ${documentId}::uuid, ${outcome.status}, ${outcome.reference})`;
      } catch (error: unknown) {
        throw refusal(error);
      }
    });
  }

  /** Sends the document through the injected transport and records what came back. */
  async function submitGibDocument(
    userId: string,
    documentId: string,
  ): Promise<{ reference: string }> {
    const transport = deps.transport;
    if (!transport) throw new TurkeyPackRefusedError("transport_unavailable");
    const { xml } = await gibDocumentXml(userId, documentId);
    const key = await withOrganizationContext(
      deps.db,
      { userId },
      async (tx) => {
        const row = await tx.trGibDocument.findUnique({
          where: { id: documentId },
          select: { documentNumber: true, status: true },
        });
        if (!row) throw new TurkeyPackRefusedError("not_permitted");
        if (row.status !== "issued")
          throw new TurkeyPackRefusedError("bad_transition");
        return `gib:${row.documentNumber}`;
      },
    );
    const result = await transport.post({
      path: "/gib/documents",
      body: xml,
      idempotencyKey: key,
    });
    if (result.outcome !== "accepted") {
      throw new TurkeyPackRefusedError(
        result.outcome === "rejected"
          ? "transport_rejected"
          : "transport_unavailable",
      );
    }
    await recordGibSubmission(userId, documentId, {
      status: "submitted",
      reference: result.reference,
    });
    return { reference: result.reference };
  }

  async function cancelGibDocument(
    userId: string,
    documentId: string,
    reason: string,
  ): Promise<void> {
    if (reason.trim().length < 3) throw new TurkeyPackInputError("reason");
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      try {
        await tx.$executeRaw`select app.tr_gib_cancel_document(${documentId}::uuid, ${reason.trim()})`;
      } catch (error: unknown) {
        throw refusal(error);
      }
    });
  }

  return {
    gibSeries,
    configureGibSeries,
    invoicePreview,
    issueGibDocument,
    gibDocuments,
    gibDocumentXml,
    recordGibSubmission,
    submitGibDocument,
    cancelGibDocument,
  };
}
