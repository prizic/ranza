import { formatBasisPoints, formatMinor } from "./money";
import { escapeXml } from "./xml";

/** What the database writes in place of the number, under the series lock. */
export const DOCUMENT_NUMBER_PLACEHOLDER = "@@DOCUMENT_NUMBER@@";

export type GibDocumentKind = "e_arsiv" | "e_fatura";

export interface UblParty {
  readonly name: string;
  /** A VKN (ten digits) or a T.C. kimlik number (eleven). */
  readonly taxId: string | null;
  readonly taxOffice: string | null;
}

export interface UblChargeLine {
  readonly id: string;
  readonly description: string;
  readonly amountMinor: bigint;
}

export interface UblTaxLine {
  readonly parentLineId: string | null;
  readonly amountMinor: bigint;
  readonly taxType: string | null;
  readonly taxName: string | null;
  readonly rateBps: number | null;
}

export interface UblInvoiceInput {
  readonly kind: GibDocumentKind;
  readonly ettn: string;
  readonly issueDate: string;
  readonly issueTime: string;
  readonly currency: "TRY";
  readonly supplier: UblParty;
  readonly customer: UblParty;
  readonly charges: readonly UblChargeLine[];
  /** Discounts and credits as positive amounts taken off. */
  readonly allowancesMinor: bigint;
  readonly taxes: readonly UblTaxLine[];
  readonly note: string | null;
}

/**
 * The tax codes GIB's UBL-TR code list gives the two taxes a lodging bills:
 * KDV is 0015 and the accommodation tax is 0059. Recalled from the code list,
 * not checked against a copy of it (ADR 0083); anything else is `9999`, and the
 * person issuing sees the code before they issue.
 */
export function taxTypeCode(taxType: string | null): string {
  if (taxType === "vat") return "0015";
  if (taxType === "accommodation_tax") return "0059";
  return "9999";
}

const BUYER_UNKNOWN_TCKN = "11111111111";

function identifier(taxId: string | null, kind: GibDocumentKind): string {
  if (taxId !== null) return taxId;
  return kind === "e_arsiv" ? BUYER_UNKNOWN_TCKN : "";
}

function schemeOf(id: string): "VKN" | "TCKN" {
  return id.length === 10 ? "VKN" : "TCKN";
}

function party(tag: string, input: UblParty, kind: GibDocumentKind): string {
  const id = identifier(input.taxId, kind);
  return (
    `  <cac:${tag}>\n    <cac:Party>\n` +
    (id === ""
      ? ""
      : `      <cac:PartyIdentification><cbc:ID schemeID="${schemeOf(id)}">${escapeXml(id)}</cbc:ID></cac:PartyIdentification>\n`) +
    `      <cac:PartyName><cbc:Name>${escapeXml(input.name)}</cbc:Name></cac:PartyName>\n` +
    (input.taxOffice === null
      ? ""
      : `      <cac:PartyTaxScheme><cac:TaxScheme><cbc:Name>${escapeXml(input.taxOffice)}</cbc:Name></cac:TaxScheme></cac:PartyTaxScheme>\n`) +
    `    </cac:Party>\n  </cac:${tag}>\n`
  );
}

interface TaxGroup {
  readonly code: string;
  readonly name: string;
  readonly rateBps: number;
  taxableMinor: bigint;
  taxMinor: bigint;
}

function groupTaxes(
  charges: readonly UblChargeLine[],
  taxes: readonly UblTaxLine[],
): TaxGroup[] {
  const base = new Map(
    charges.map((charge) => [charge.id, charge.amountMinor]),
  );
  const groups = new Map<string, TaxGroup>();
  for (const tax of taxes) {
    const code = taxTypeCode(tax.taxType);
    const rateBps = tax.rateBps ?? 0;
    const key = `${code}:${rateBps}`;
    const group = groups.get(key) ?? {
      code,
      name: tax.taxName ?? code,
      rateBps,
      taxableMinor: 0n,
      taxMinor: 0n,
    };
    group.taxableMinor += tax.parentLineId
      ? (base.get(tax.parentLineId) ?? 0n)
      : 0n;
    group.taxMinor += tax.amountMinor;
    groups.set(key, group);
  }
  return [...groups.values()];
}

function taxSubtotal(group: TaxGroup, currency: string): string {
  return (
    `      <cac:TaxSubtotal>\n` +
    `        <cbc:TaxableAmount currencyID="${currency}">${formatMinor(group.taxableMinor)}</cbc:TaxableAmount>\n` +
    `        <cbc:TaxAmount currencyID="${currency}">${formatMinor(group.taxMinor)}</cbc:TaxAmount>\n` +
    `        <cbc:Percent>${formatBasisPoints(group.rateBps)}</cbc:Percent>\n` +
    `        <cac:TaxCategory><cac:TaxScheme><cbc:Name>${escapeXml(group.name)}</cbc:Name><cbc:TaxTypeCode>${group.code}</cbc:TaxTypeCode></cac:TaxScheme></cac:TaxCategory>\n` +
    `      </cac:TaxSubtotal>\n`
  );
}

/**
 * A UBL-TR 1.2 invoice for a Folio, in integer minor units throughout: no float
 * is formed anywhere between the Folio's lines and the text (ADR 0083).
 *
 * The number is the placeholder. It exists only once the series is locked, so
 * the database writes it into the text and hashes what it stored, and what
 * leaves this function is a template and not yet a document.
 *
 * The document mirrors the Folio: charges, the tax posted on them, and a
 * document-level allowance for what was discounted. The Folio posts no tax on a
 * discount, so none is claimed back here, which is a limit the ADR names.
 */
export function buildUblInvoice(input: UblInvoiceInput): string {
  const currency = input.currency;
  const chargesMinor = input.charges.reduce(
    (sum, c) => sum + c.amountMinor,
    0n,
  );
  const taxMinor = input.taxes.reduce((sum, t) => sum + t.amountMinor, 0n);
  const excluding = chargesMinor - input.allowancesMinor;
  const groups = groupTaxes(input.charges, input.taxes);
  const profile = input.kind === "e_arsiv" ? "EARSIVFATURA" : "TEMELFATURA";

  const lines = input.charges
    .map((charge, index) => {
      const own = input.taxes.filter((t) => t.parentLineId === charge.id);
      const ownTax = own.reduce((sum, t) => sum + t.amountMinor, 0n);
      const ownGroups = groupTaxes([charge], own);
      return (
        `  <cac:InvoiceLine>\n` +
        `    <cbc:ID>${index + 1}</cbc:ID>\n` +
        `    <cbc:InvoicedQuantity unitCode="C62">1</cbc:InvoicedQuantity>\n` +
        `    <cbc:LineExtensionAmount currencyID="${currency}">${formatMinor(charge.amountMinor)}</cbc:LineExtensionAmount>\n` +
        `    <cac:TaxTotal>\n      <cbc:TaxAmount currencyID="${currency}">${formatMinor(ownTax)}</cbc:TaxAmount>\n` +
        ownGroups.map((g) => taxSubtotal(g, currency)).join("") +
        `    </cac:TaxTotal>\n` +
        `    <cac:Item><cbc:Name>${escapeXml(charge.description)}</cbc:Name></cac:Item>\n` +
        `    <cac:Price><cbc:PriceAmount currencyID="${currency}">${formatMinor(charge.amountMinor)}</cbc:PriceAmount></cac:Price>\n` +
        `  </cac:InvoiceLine>\n`
      );
    })
    .join("");

  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">\n` +
    `  <cbc:UBLVersionID>2.1</cbc:UBLVersionID>\n` +
    `  <cbc:CustomizationID>TR1.2</cbc:CustomizationID>\n` +
    `  <cbc:ProfileID>${profile}</cbc:ProfileID>\n` +
    `  <cbc:ID>${DOCUMENT_NUMBER_PLACEHOLDER}</cbc:ID>\n` +
    `  <cbc:CopyIndicator>false</cbc:CopyIndicator>\n` +
    `  <cbc:UUID>${input.ettn}</cbc:UUID>\n` +
    `  <cbc:IssueDate>${input.issueDate}</cbc:IssueDate>\n` +
    `  <cbc:IssueTime>${input.issueTime}</cbc:IssueTime>\n` +
    `  <cbc:InvoiceTypeCode>SATIS</cbc:InvoiceTypeCode>\n` +
    (input.note === null
      ? ""
      : `  <cbc:Note>${escapeXml(input.note)}</cbc:Note>\n`) +
    `  <cbc:DocumentCurrencyCode>${currency}</cbc:DocumentCurrencyCode>\n` +
    `  <cbc:LineCountNumeric>${input.charges.length}</cbc:LineCountNumeric>\n` +
    party("AccountingSupplierParty", input.supplier, "e_fatura") +
    party("AccountingCustomerParty", input.customer, input.kind) +
    (input.allowancesMinor > 0n
      ? `  <cac:AllowanceCharge>\n    <cbc:ChargeIndicator>false</cbc:ChargeIndicator>\n    <cbc:Amount currencyID="${currency}">${formatMinor(input.allowancesMinor)}</cbc:Amount>\n  </cac:AllowanceCharge>\n`
      : "") +
    `  <cac:TaxTotal>\n    <cbc:TaxAmount currencyID="${currency}">${formatMinor(taxMinor)}</cbc:TaxAmount>\n` +
    groups.map((g) => taxSubtotal(g, currency)).join("") +
    `  </cac:TaxTotal>\n` +
    `  <cac:LegalMonetaryTotal>\n` +
    `    <cbc:LineExtensionAmount currencyID="${currency}">${formatMinor(chargesMinor)}</cbc:LineExtensionAmount>\n` +
    `    <cbc:TaxExclusiveAmount currencyID="${currency}">${formatMinor(excluding)}</cbc:TaxExclusiveAmount>\n` +
    `    <cbc:TaxInclusiveAmount currencyID="${currency}">${formatMinor(excluding + taxMinor)}</cbc:TaxInclusiveAmount>\n` +
    `    <cbc:AllowanceTotalAmount currencyID="${currency}">${formatMinor(input.allowancesMinor)}</cbc:AllowanceTotalAmount>\n` +
    `    <cbc:PayableAmount currencyID="${currency}">${formatMinor(excluding + taxMinor)}</cbc:PayableAmount>\n` +
    `  </cac:LegalMonetaryTotal>\n` +
    lines +
    `</Invoice>\n`
  );
}
