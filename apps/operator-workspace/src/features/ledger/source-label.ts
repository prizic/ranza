import { useTranslations } from "next-intl";

/** The kinds of entry the books name, so a filter and a row read the same. */
const KNOWN = [
  "manual_adjustment",
  "journal_reversal",
  "payroll_run",
  "ar_invoice",
  "ar_allocation",
  "ar_invoice_void",
  "ap_bill",
  "ap_allocation",
  "ap_bill_void",
] as const;

/** What an entry came from, in the viewer's words; an unknown source reads as it was written. */
export function useSourceLabel(): (sourceType: string) => string {
  const t = useTranslations("ledger");
  return (sourceType) =>
    sourceType === "folio_line"
      ? t("sourceFolioLine")
      : (KNOWN as readonly string[]).includes(sourceType)
        ? t(`sources.${sourceType as (typeof KNOWN)[number]}`)
        : sourceType;
}
