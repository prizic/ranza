/**
 * The six Turkish deduction rules the seed (migration 20260916021500) puts in an
 * Organization, as the engine receives them. The figures are unverified
 * (HP-DEF-01); tests use them because they are what a new Organization has.
 */
import type { DeductionRule } from "../../packages/ranza/hr/src/deductions";

export const BRACKETS = [
  { upToMinor: 19_000_000, ratePpm: 150_000 },
  { upToMinor: 40_000_000, ratePpm: 200_000 },
  { upToMinor: 150_000_000, ratePpm: 270_000 },
  { upToMinor: 530_000_000, ratePpm: 350_000 },
  { upToMinor: null, ratePpm: 400_000 },
];

export function rule(
  code: DeductionRule["code"],
  extra: Partial<DeductionRule>,
): DeductionRule {
  return {
    id: `rule-${code}`,
    code,
    label: code,
    ruleType: "percentage_ppm",
    ratePpm: null,
    brackets: null,
    flatMinor: null,
    ceilingMinor: null,
    base: "gross",
    reducesTaxableBase: false,
    isEmployerCost: false,
    ...extra,
  };
}

export const TURKEY: DeductionRule[] = [
  rule("SGK_EMPLOYEE", {
    ratePpm: 140_000,
    reducesTaxableBase: true,
    ceilingMinor: 24_772_500,
  }),
  rule("UNEMPLOYMENT_EMPLOYEE", {
    ratePpm: 10_000,
    reducesTaxableBase: true,
    ceilingMinor: 24_772_500,
  }),
  rule("INCOME_TAX_BRACKET", {
    ruleType: "progressive_brackets",
    brackets: BRACKETS,
    base: "taxable",
  }),
  rule("STAMP_TAX", { ratePpm: 7_590 }),
  rule("SGK_EMPLOYER", {
    ratePpm: 207_500,
    isEmployerCost: true,
    ceilingMinor: 24_772_500,
  }),
  rule("UNEMPLOYMENT_EMPLOYER", {
    ratePpm: 20_000,
    isEmployerCost: true,
    ceilingMinor: 24_772_500,
  }),
];
