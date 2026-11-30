/**
 * What the database will split a typed amount into, shown before it is posted.
 *
 * The same rule as `app.tax_split()`, in integers: half-up on basis points,
 * with an exclusive rate adding to the amount and an inclusive one finding the
 * tax inside it. This is a preview. The posted split is the database's, and
 * the two are held together by a test that feeds both the same cases (ADR 0072).
 */
export interface TaxSplit {
  netMinor: number;
  taxMinor: number;
  totalMinor: number;
}

export function previewTax(
  amountMinor: number,
  rateBps: number,
  inclusive: boolean,
): TaxSplit {
  if (inclusive) {
    const divisor = 10000 + rateBps;
    const taxMinor = Math.floor(
      (2 * amountMinor * rateBps + divisor) / (2 * divisor),
    );
    return {
      netMinor: amountMinor - taxMinor,
      taxMinor,
      totalMinor: amountMinor,
    };
  }
  const taxMinor = Math.floor((2 * amountMinor * rateBps + 10000) / 20000);
  return {
    netMinor: amountMinor,
    taxMinor,
    totalMinor: amountMinor + taxMinor,
  };
}
