import { maskIdentityNumber } from "./identity";
import { escapeXml, sha256Hex } from "./xml";

export type KbsEventKind = "check_in" | "check_out" | "room_change";
export type KbsDocumentType = "tc_kimlik" | "passport" | "foreign_id";
export type KbsFacilityType = "hotel" | "dormitory" | "hostel" | "apart";

/** What one report says, read from the Stay at the moment it is built. */
export interface KbsReport {
  readonly facilityCode: string;
  readonly facilityType: KbsFacilityType;
  readonly eventKind: KbsEventKind;
  readonly stayId: string;
  readonly fullName: string;
  readonly dateOfBirth: string | null;
  readonly nationality: string | null;
  readonly documentType: KbsDocumentType;
  readonly documentNumber: string;
  readonly unitName: string;
  readonly startsOn: string;
  readonly endsOn: string;
}

export interface KbsPayload {
  /** The report as it is sent, the whole identity number in it. */
  readonly xml: string;
  /** The same report with the number masked: what the ledger keeps. */
  readonly maskedXml: string;
  /** The hash of the report as sent, which the ledger keeps in place of the number. */
  readonly sha256: string;
}

function render(report: KbsReport, documentNumber: string): string {
  const line = (tag: string, value: string | null): string =>
    value === null ? "" : `  <${tag}>${escapeXml(value)}</${tag}>\n`;
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<KbsBildirim surum="1" olay="${report.eventKind}">\n` +
    line("TesisKodu", report.facilityCode) +
    line("TesisTuru", report.facilityType) +
    line("KonaklamaNo", report.stayId) +
    line("AdSoyad", report.fullName) +
    line("DogumTarihi", report.dateOfBirth) +
    line("Uyruk", report.nationality) +
    line("KimlikTuru", report.documentType) +
    line("KimlikNo", documentNumber) +
    line("OdaNo", report.unitName) +
    line("GirisTarihi", report.startsOn) +
    line("CikisTarihi", report.endsOn) +
    `</KbsBildirim>\n`
  );
}

/**
 * The report for one Stay, deterministic: the same Stay read twice is the same
 * bytes, so a download can be checked against the hash the ledger recorded.
 *
 * The element names are Ranza's own and have not been checked against the
 * Jandarma/Emniyet KBS contract (ADR 0083): the pack builds, hashes, exports and
 * records a report, and a Property sends it by whatever its facility is
 * enrolled to use.
 */
export function buildKbsPayload(report: KbsReport): KbsPayload {
  const xml = render(report, report.documentNumber);
  return {
    xml,
    maskedXml: render(report, maskIdentityNumber(report.documentNumber)),
    sha256: sha256Hex(xml),
  };
}
