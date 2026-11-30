/**
 * The deductions on a payslip, from an Organization's rules (ADR 0079).
 *
 * The rates are not here. They are rows an accountant edits (`hr_deduction_rules`),
 * read for the period being paid and handed to this function, which is pure:
 * the same gross and the same rules give the same payslip on any day, and a
 * payslip keeps the lines this returns so a rule edited later restates nothing.
 *
 * Everything is integer minor units (ADR 0015) held as BigInt while it is
 * calculated. A rate is parts per million and an amount is rounded half up
 * ONCE, per line, so a payslip's parts add up to it exactly:
 *
 *   amount = (base × ratePpm + 500,000) / 1,000,000
 *
 * Income tax is progressive over the YEAR, as it is where this was written
 * for: each month is taxed on the base it adds to what the year already held,
 * so a month is taxed at the bracket the year to date reaches. The tax on a
 * cumulative base is rounded once, and a month's tax is the difference of two
 * such figures, so the months of a year add up to the year's tax whatever the
 * order they were paid in.
 *
 * THE FIGURES THE SEED CARRIES ARE UNVERIFIED (HR-S1-28). This module has no
 * opinion about them.
 */

export type DeductionCode =
  | "SGK_EMPLOYEE"
  | "UNEMPLOYMENT_EMPLOYEE"
  | "INCOME_TAX_BRACKET"
  | "STAMP_TAX"
  | "SGK_EMPLOYER"
  | "UNEMPLOYMENT_EMPLOYER";

export type DeductionRuleType =
  "percentage_ppm" | "progressive_brackets" | "flat_minor";

/** What a rule's rate applies to: the earned gross, or the tax base. */
export type DeductionBase = "gross" | "taxable";

/** One band of a progressive table, in annual minor units; the last is open. */
export interface TaxBracket {
  readonly upToMinor: number | null;
  readonly ratePpm: number;
}

export interface DeductionRule {
  readonly id: string;
  readonly code: DeductionCode;
  readonly label: string;
  readonly ruleType: DeductionRuleType;
  readonly ratePpm: number | null;
  readonly brackets: readonly TaxBracket[] | null;
  readonly flatMinor: number | null;
  /** The most of the base the rule applies to, in minor units a month. */
  readonly ceilingMinor: number | null;
  readonly base: DeductionBase;
  /** The employee's contributions that come off the base income tax is charged on. */
  readonly reducesTaxableBase: boolean;
  readonly isEmployerCost: boolean;
}

/** What one rule took or added, and from what. Stored with the payslip. */
export interface DeductionLine {
  readonly ruleId: string;
  readonly code: DeductionCode;
  readonly label: string;
  readonly ruleType: DeductionRuleType;
  readonly isEmployerCost: boolean;
  /** What the rate was applied to, after any ceiling. */
  readonly baseMinor: number;
  readonly ratePpm: number | null;
  readonly amountMinor: number;
}

export interface Deductions {
  readonly lines: readonly DeductionLine[];
  /** Social security and unemployment, the employee's share. */
  readonly socialSecurityMinor: number;
  readonly incomeTaxMinor: number;
  readonly stampDutyMinor: number;
  /** What the employer pays on top; not taken from the net. */
  readonly employerCostMinor: number;
  /** What income tax was charged on this month. */
  readonly taxableBaseMinor: number;
  readonly netMinor: number;
}

export interface DeductionInput {
  /** The gross EARNED in the period: after proration and unpaid leave. */
  readonly grossMinor: number;
  readonly rules: readonly DeductionRule[];
  /** The tax base the year already held before this month; zero in January. */
  readonly taxBaseToDateMinor?: number;
}

const MILLION = 1_000_000n;
const HALF_MILLION = 500_000n;

function wholeNonNegative(value: number, name: string): bigint {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${name} must be a non-negative whole number`);
  }
  return BigInt(value);
}

/** `amount × ratePpm / 1,000,000`, rounded half up, in whole minor units. */
function portion(amount: bigint, ratePpm: bigint): bigint {
  return (amount * ratePpm + HALF_MILLION) / MILLION;
}

function atMost(amount: bigint, ceiling: number | null): bigint {
  if (ceiling === null) return amount;
  const limit = BigInt(ceiling);
  return amount < limit ? amount : limit;
}

/**
 * The tax on a whole year's base `x`: each bracket's slice of it at the
 * bracket's rate, summed exactly and rounded half up once.
 */
export function progressiveTax(
  baseMinor: bigint,
  brackets: readonly TaxBracket[],
): bigint {
  let lower = 0n;
  let scaled = 0n;
  for (const bracket of brackets) {
    if (baseMinor <= lower) break;
    const upper = bracket.upToMinor === null ? null : BigInt(bracket.upToMinor);
    const top = upper === null || baseMinor < upper ? baseMinor : upper;
    scaled += (top - lower) * BigInt(bracket.ratePpm);
    if (upper === null) break;
    lower = upper;
  }
  return (scaled + HALF_MILLION) / MILLION;
}

function lineFor(
  rule: DeductionRule,
  baseMinor: bigint,
  amountMinor: bigint,
): DeductionLine {
  return {
    ruleId: rule.id,
    code: rule.code,
    label: rule.label,
    ruleType: rule.ruleType,
    isEmployerCost: rule.isEmployerCost,
    baseMinor: Number(baseMinor),
    ratePpm: rule.ruleType === "percentage_ppm" ? rule.ratePpm : null,
    amountMinor: Number(amountMinor),
  };
}

/**
 * What is taken from one gross, what the employer adds, and what is left.
 * Throws a RangeError for a gross or a rule that cannot be calculated, which
 * the caller reports: a payslip is never guessed.
 */
export function computeDeductions(input: DeductionInput): Deductions {
  const gross = wholeNonNegative(input.grossMinor, "gross pay");
  const toDate = wholeNonNegative(
    input.taxBaseToDateMinor ?? 0,
    "the tax base to date",
  );

  const codes = new Set<string>();
  for (const rule of input.rules) {
    if (codes.has(rule.code)) {
      throw new RangeError(`two rules apply for ${rule.code}`);
    }
    codes.add(rule.code);
  }

  // The contributions that reduce the tax base go first, because income tax is
  // charged on what is left of the gross after them.
  const ordered = [...input.rules].sort(
    (a, b) =>
      Number(b.reducesTaxableBase) - Number(a.reducesTaxableBase) ||
      a.code.localeCompare(b.code),
  );

  const lines: DeductionLine[] = [];
  let reducing = 0n;
  let taxable = gross;
  let taxableKnown = false;

  for (const rule of ordered) {
    if (rule.base === "taxable" && !taxableKnown) {
      taxable = gross > reducing ? gross - reducing : 0n;
      taxableKnown = true;
    }
    const subject = rule.base === "taxable" ? taxable : gross;
    const base = atMost(subject, rule.ceilingMinor);

    let amount: bigint;
    switch (rule.ruleType) {
      case "percentage_ppm": {
        if (rule.ratePpm === null) {
          throw new RangeError(`${rule.code} has no rate`);
        }
        amount = portion(base, wholeNonNegative(rule.ratePpm, "a rate"));
        break;
      }
      case "flat_minor": {
        amount =
          gross === 0n
            ? 0n
            : wholeNonNegative(rule.flatMinor ?? 0, "a flat amount");
        break;
      }
      case "progressive_brackets": {
        if (!rule.brackets || rule.brackets.length === 0) {
          throw new RangeError(`${rule.code} has no brackets`);
        }
        amount =
          progressiveTax(toDate + base, rule.brackets) -
          progressiveTax(toDate, rule.brackets);
        break;
      }
    }

    if (rule.reducesTaxableBase && !rule.isEmployerCost) reducing += amount;
    lines.push(lineFor(rule, base, amount));
  }

  const sumOf = (codeList: readonly DeductionCode[]): number =>
    lines
      .filter((line) => codeList.includes(line.code))
      .reduce((total, line) => total + line.amountMinor, 0);

  const socialSecurityMinor = sumOf(["SGK_EMPLOYEE", "UNEMPLOYMENT_EMPLOYEE"]);
  const incomeTaxMinor = sumOf(["INCOME_TAX_BRACKET"]);
  const stampDutyMinor = sumOf(["STAMP_TAX"]);
  const employerCostMinor = sumOf(["SGK_EMPLOYER", "UNEMPLOYMENT_EMPLOYER"]);
  const netMinor =
    input.grossMinor - socialSecurityMinor - incomeTaxMinor - stampDutyMinor;
  if (netMinor < 0) {
    throw new RangeError("the deductions are more than the gross pay");
  }

  return {
    lines,
    socialSecurityMinor,
    incomeTaxMinor,
    stampDutyMinor,
    employerCostMinor,
    taxableBaseMinor: Number(taxableKnown ? taxable : gross - reducing),
    netMinor,
  };
}
