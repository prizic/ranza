/**
 * An amount in minor units written as a decimal, by integer arithmetic only: a
 * float would round, and a fiscal document is the one place that must not.
 */
export function formatMinor(minor: bigint | number, exponent = 2): string {
  const value = BigInt(minor);
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  if (exponent === 0) return `${negative ? "-" : ""}${absolute}`;
  const scale = 10n ** BigInt(exponent);
  const whole = absolute / scale;
  const fraction = (absolute % scale).toString().padStart(exponent, "0");
  return `${negative ? "-" : ""}${whole}.${fraction}`;
}

/** Basis points as a percentage: 1000 is `10.00`. */
export function formatBasisPoints(bps: number): string {
  return formatMinor(bps, 2);
}
