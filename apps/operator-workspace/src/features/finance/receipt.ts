import type { FolioLine } from "@ranza/folios";

/**
 * What a receipt prints from a Folio's lines (ADR 0072).
 *
 * A line that was reversed, and the reversal that cancelled it, are both left
 * out: a receipt states what the Guest was charged and paid, not the clerk's
 * corrections, which stay on the Folio and in its history. Every figure is a
 * sum of the lines kept, so the printed total cannot disagree with them, and
 * the balance is the Folio's own.
 */
export interface ReceiptTotals {
  chargesMinor: number;
  taxMinor: number;
  discountsMinor: number;
  paidMinor: number;
  refundedMinor: number;
}

export function receiptLines(lines: readonly FolioLine[]): FolioLine[] {
  return lines
    .filter((line) => line.lineType !== "reversal" && !line.reversed)
    .sort((a, b) => a.postedAt.getTime() - b.postedAt.getTime());
}

export function receiptTotals(lines: readonly FolioLine[]): ReceiptTotals {
  const totals: ReceiptTotals = {
    chargesMinor: 0,
    taxMinor: 0,
    discountsMinor: 0,
    paidMinor: 0,
    refundedMinor: 0,
  };
  for (const line of receiptLines(lines)) {
    switch (line.lineType) {
      case "charge":
      case "transfer_in":
      case "transfer_out":
        totals.chargesMinor += line.amountMinor;
        break;
      case "tax":
        totals.taxMinor += line.amountMinor;
        break;
      case "discount":
      case "credit":
        totals.discountsMinor += line.amountMinor;
        break;
      case "payment":
        totals.paidMinor += -line.amountMinor;
        break;
      case "refund":
        totals.refundedMinor += line.amountMinor;
        break;
      case "reversal":
        break;
    }
  }
  return totals;
}
