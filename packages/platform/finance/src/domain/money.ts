/**
 * Money in this module is an integer count of minor units and nothing else.
 *
 * It is summed as a `bigint` and only handed to a caller as a `number` when
 * that number is exact: a total beyond 2^53 - 1 is refused rather than rounded,
 * because a statement that is off by a minor unit in its last digit is worse
 * than one that says it cannot be shown.
 */

const MAX = BigInt(Number.MAX_SAFE_INTEGER);
const MIN = BigInt(Number.MIN_SAFE_INTEGER);

/** A database integer, however the driver delivered it, as an exact number. */
export function toMinor(value: bigint | number | string): number {
  const exact = typeof value === "bigint" ? value : BigInt(value);
  if (exact > MAX || exact < MIN) {
    throw new RangeError(
      `${exact} minor units is too large to be shown exactly`,
    );
  }
  return Number(exact);
}

/** Adds without ever leaving integers. */
export function sumMinor(values: readonly bigint[]): bigint {
  return values.reduce((total, value) => total + value, 0n);
}
