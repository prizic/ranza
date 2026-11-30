import { withOrganizationContext } from "@ranza/db";
import { recordWithin } from "@ranza/platform-audit";
import type {
  DeductionRuleRecord,
  ReviseDeductionRuleInput,
} from "./contracts";
import type { DeductionCode, DeductionRule, TaxBracket } from "./deductions";
import { HrInputError, HrRefusedError } from "./errors";
import { isoDay, minorUnits } from "./input";
import type { HrDeps, HrTransaction } from "./ports";
import { refusal } from "./refusals";

/** The row of `hr_deduction_rules` as the generated client returns it. */
interface RuleRow {
  id: string;
  countryCode: string;
  currency: string;
  effectiveFrom: Date;
  effectiveTo: Date | null;
  code: string;
  label: string;
  ruleType: string;
  ratePpm: number | null;
  bracketsJson: unknown;
  flatMinor: bigint | null;
  ceilingMinor: bigint | null;
  base: string;
  reducesTaxableBase: boolean;
  isEmployerCost: boolean;
  isActive: boolean;
}

function bracketsOf(value: unknown): TaxBracket[] | null {
  if (!Array.isArray(value)) return null;
  return value.map((band: unknown) => {
    const { upToMinor, ratePpm } = band as {
      upToMinor?: number | null;
      ratePpm: number;
    };
    return { upToMinor: upToMinor ?? null, ratePpm };
  });
}

function toRule(row: RuleRow): DeductionRule {
  return {
    id: row.id,
    code: row.code as DeductionCode,
    label: row.label,
    ruleType: row.ruleType as DeductionRule["ruleType"],
    ratePpm: row.ratePpm,
    brackets: bracketsOf(row.bracketsJson),
    flatMinor: row.flatMinor === null ? null : minorUnits(row.flatMinor),
    ceilingMinor:
      row.ceilingMinor === null ? null : minorUnits(row.ceilingMinor),
    base: row.base as DeductionRule["base"],
    reducesTaxableBase: row.reducesTaxableBase,
    isEmployerCost: row.isEmployerCost,
  };
}

function toRecord(row: RuleRow): DeductionRuleRecord {
  return {
    id: row.id,
    countryCode: row.countryCode,
    currency: row.currency,
    effectiveFrom: isoDay(row.effectiveFrom),
    effectiveTo: row.effectiveTo ? isoDay(row.effectiveTo) : null,
    code: row.code as DeductionCode,
    label: row.label,
    ruleType: row.ruleType as DeductionRuleRecord["ruleType"],
    ratePpm: row.ratePpm,
    brackets: bracketsOf(row.bracketsJson),
    flatMinor: row.flatMinor === null ? null : minorUnits(row.flatMinor),
    ceilingMinor:
      row.ceilingMinor === null ? null : minorUnits(row.ceilingMinor),
    base: row.base as DeductionRuleRecord["base"],
    reducesTaxableBase: row.reducesTaxableBase,
    isEmployerCost: row.isEmployerCost,
    isActive: row.isActive,
  };
}

/**
 * The rules in force in an Organization on a day, in a currency: one per code.
 * The exclusion constraint of 20260916021500 is why there is never two.
 */
export async function rulesInForce(
  tx: HrTransaction,
  organizationId: string,
  currency: string,
  day: Date,
): Promise<DeductionRule[]> {
  const rows = await tx.hrDeductionRule.findMany({
    where: {
      organizationId,
      currency,
      isActive: true,
      effectiveFrom: { lte: day },
      OR: [{ effectiveTo: null }, { effectiveTo: { gte: day } }],
    },
    orderBy: [{ code: "asc" }],
  });
  return rows.map(toRule);
}

function validRate(value: number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (!Number.isInteger(value) || value < 0 || value > 1_000_000) {
    throw new HrInputError("rule");
  }
  return value;
}

function validBrackets(
  value:
    readonly { upToMinor: number | null; ratePpm: number }[] | null | undefined,
): TaxBracket[] | null {
  if (value === null || value === undefined) return null;
  if (value.length < 1 || value.length > 20) throw new HrInputError("rule");
  let floor = 0;
  value.forEach((band, index) => {
    validRate(band.ratePpm);
    const last = index === value.length - 1;
    if (last) {
      if (band.upToMinor !== null) throw new HrInputError("rule");
    } else if (
      band.upToMinor === null ||
      !Number.isSafeInteger(band.upToMinor) ||
      band.upToMinor <= floor
    ) {
      throw new HrInputError("rule");
    } else {
      floor = band.upToMinor;
    }
  });
  return value.map((band) => ({ ...band }));
}

function validOptionalMinor(value: number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new HrInputError("rule");
  }
  return value;
}

/** Deduction rules: read them, and revise them from a date. */
export function createRules(deps: HrDeps) {
  /**
   * Every rule of the Organization, those in force first. Empty for somebody
   * who may not read payroll: the rules are the whole Organization's.
   */
  async function deductionRules(
    userId: string,
    organizationId: string,
  ): Promise<readonly DeductionRuleRecord[]> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const rows = await tx.hrDeductionRule.findMany({
        where: { organizationId },
        orderBy: [
          { currency: "asc" },
          { code: "asc" },
          { effectiveFrom: "desc" },
        ],
      });
      return rows.map(toRecord);
    });
  }

  /**
   * Replaces a rule from a day: the rule in force is closed the day before and
   * a new one begins, with whatever the caller changed and everything else as
   * it was. The old row is never rewritten, so what a past month paid can
   * always be read back (and each payslip carries its own copy besides).
   */
  async function reviseDeductionRule(
    userId: string,
    input: ReviseDeductionRuleInput,
  ): Promise<void> {
    const effectiveFrom = new Date(`${input.effectiveFrom}T00:00:00Z`);
    if (
      Number.isNaN(effectiveFrom.getTime()) ||
      isoDay(effectiveFrom) !== input.effectiveFrom
    ) {
      throw new HrInputError("dates");
    }
    const ratePpm = validRate(input.ratePpm);
    const brackets = validBrackets(input.brackets);
    const flatMinor = validOptionalMinor(input.flatMinor);
    const ceilingMinor = validOptionalMinor(input.ceilingMinor);
    const label = input.label?.trim();
    if (label !== undefined && (label.length < 1 || label.length > 120)) {
      throw new HrInputError("rule");
    }

    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      await tx.$executeRaw`
        select pg_advisory_xact_lock(
          hashtextextended(${`hr_deduction_rules:${input.organizationId}`}, 0))
      `;
      const current = await tx.hrDeductionRule.findFirst({
        where: {
          id: input.ruleId,
          organizationId: input.organizationId,
          isActive: true,
        },
      });
      if (!current) throw new HrRefusedError("rule_not_found");
      if (effectiveFrom <= current.effectiveFrom) {
        throw new HrInputError("dates");
      }
      if (current.effectiveTo !== null && effectiveFrom > current.effectiveTo) {
        throw new HrInputError("dates");
      }

      const dayBefore = new Date(effectiveFrom.getTime() - 86_400_000);
      try {
        const closed = await tx.hrDeductionRule.updateMany({
          where: { id: current.id, organizationId: input.organizationId },
          data: { effectiveTo: dayBefore, updatedAt: new Date() },
        });
        if (closed.count !== 1) throw new HrRefusedError("not_permitted");

        const carried = current.ruleType;
        await tx.hrDeductionRule.create({
          data: {
            organizationId: current.organizationId,
            countryCode: current.countryCode,
            currency: current.currency,
            effectiveFrom,
            effectiveTo: current.effectiveTo,
            code: current.code,
            label: label ?? current.label,
            ruleType: carried,
            ratePpm:
              carried === "percentage_ppm"
                ? (ratePpm ?? current.ratePpm)
                : null,
            ...(carried === "progressive_brackets"
              ? {
                  bracketsJson: (
                    brackets ??
                    bracketsOf(current.bracketsJson) ??
                    []
                  ).map((band) => ({
                    upToMinor: band.upToMinor,
                    ratePpm: band.ratePpm,
                  })),
                }
              : {}),
            flatMinor:
              carried === "flat_minor"
                ? (flatMinor ?? minorUnitsOrNull(current.flatMinor))
                : null,
            ceilingMinor:
              input.ceilingMinor === undefined
                ? current.ceilingMinor
                : ceilingMinor,
            base: current.base,
            reducesTaxableBase: current.reducesTaxableBase,
            isEmployerCost: current.isEmployerCost,
            createdBy: userId,
          },
        });

        await recordWithin(tx, {
          organizationId: input.organizationId,
          actorId: userId,
          action: "deduction_rule.revised",
          subjectType: "deduction_rule",
          subjectId: current.id,
          context: {
            code: current.code,
            currency: current.currency,
            effectiveFrom: input.effectiveFrom,
          },
        });
      } catch (error: unknown) {
        throw refusal(error);
      }
    });
  }

  return { deductionRules, reviseDeductionRule };
}

function minorUnitsOrNull(value: bigint | null): number | null {
  return value === null ? null : minorUnits(value);
}
