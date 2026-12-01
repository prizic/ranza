/**
 * The order's figures, in exact integers, the way the database computes them.
 *
 * The database is the authority: these exist so a screen can show what an order
 * will come to before it is saved, and so a test can hold the two to the same
 * answer. BigInt throughout, because a quantity times a price times a rate in
 * basis points leaves the range a double holds exactly.
 */

export interface TaxInput {
  chargedMinor: bigint;
  rateBps: number;
  inclusive: boolean;
}

/** The tax inside or on top of one charged amount, half up. A free line has none. */
export function lineTax({
  chargedMinor,
  rateBps,
  inclusive,
}: TaxInput): bigint {
  if (chargedMinor <= 0n || rateBps === 0) return 0n;
  const rate = BigInt(rateBps);
  return inclusive
    ? (2n * chargedMinor * rate + (10000n + rate)) / (2n * (10000n + rate))
    : (2n * chargedMinor * rate + 10000n) / 20000n;
}

/** One portion's price plus its modifiers, times the portions. */
export function lineTotal(
  unitPriceMinor: bigint,
  modifiersDeltaMinor: bigint,
  quantity: number,
): bigint {
  return (unitPriceMinor + modifiersDeltaMinor) * BigInt(quantity);
}

/**
 * Shares a discount across lines in proportion to what each costs, in whole
 * minor units that add up to the discount exactly: each line takes the floor of
 * its share and the leftover units go one each to the largest fractions, ties
 * by position.
 */
export function allocateDiscount(
  lineTotalsMinor: readonly bigint[],
  discountMinor: bigint,
): bigint[] {
  const total = lineTotalsMinor.reduce((sum, line) => sum + line, 0n);
  if (total <= 0n || discountMinor <= 0n) return lineTotalsMinor.map(() => 0n);
  const floors = lineTotalsMinor.map((line) => (discountMinor * line) / total);
  const remainders = lineTotalsMinor.map(
    (line) => (discountMinor * line) % total,
  );
  let leftover = discountMinor - floors.reduce((sum, share) => sum + share, 0n);
  const order = lineTotalsMinor
    .map((_, index) => index)
    .sort((a, b) => {
      const byRemainder = (remainders[b] ?? 0n) - (remainders[a] ?? 0n);
      return byRemainder > 0n ? 1 : byRemainder < 0n ? -1 : a - b;
    });
  const shares = [...floors];
  for (const index of order) {
    if (leftover <= 0n) break;
    shares[index] = (shares[index] ?? 0n) + 1n;
    leftover -= 1n;
  }
  return shares;
}

export interface PricedLine {
  totalMinor: bigint;
  discountMinor: bigint;
  rateBps: number;
  inclusive: boolean;
}

export interface OrderFigures {
  subtotalMinor: bigint;
  discountMinor: bigint;
  taxMinor: bigint;
  totalMinor: bigint;
}

/** An order from its live lines: only tax added on top raises what is owed. */
export function orderFigures(lines: readonly PricedLine[]): OrderFigures {
  let subtotal = 0n;
  let discount = 0n;
  let tax = 0n;
  let added = 0n;
  for (const line of lines) {
    const lineTaxMinor = lineTax({
      chargedMinor: line.totalMinor - line.discountMinor,
      rateBps: line.rateBps,
      inclusive: line.inclusive,
    });
    subtotal += line.totalMinor;
    discount += line.discountMinor;
    tax += lineTaxMinor;
    if (!line.inclusive) added += lineTaxMinor;
  }
  return {
    subtotalMinor: subtotal,
    discountMinor: discount,
    taxMinor: tax,
    totalMinor: subtotal - discount + added,
  };
}
