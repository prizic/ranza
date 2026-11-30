import { psql } from "./local-database";

/**
 * The Turkish deduction rules every Organization is seeded with begin on
 * 2026-01-01 (ADR 0079), and these specs approve and read months long gone,
 * so that nobody else's run can be in them. A month with no rule in force is
 * not calculated, so an Organization is given one set of rules for all the
 * time before: a copy of the seeded ones, made once and left in place. Another
 * currency gets the same figures, which a spec that pays in it needs and no
 * accountant would call tax law.
 */
export function ensureRulesBefore2026(
  organizationId: string,
  currency = "TRY",
): void {
  psql(
    `insert into public.hr_deduction_rules
       (organization_id, country_code, currency, effective_from, effective_to,
        code, label, rule_type, rate_ppm, brackets_json, flat_minor,
        ceiling_minor, base, reduces_taxable_base, is_employer_cost)
     select organization_id, country_code, '${currency}', date '1800-01-01',
            date '2025-12-31', code, label, rule_type, rate_ppm, brackets_json,
            flat_minor, ceiling_minor, base, reduces_taxable_base,
            is_employer_cost
       from public.hr_deduction_rules as seeded
      where seeded.organization_id = '${organizationId}'
        and seeded.currency = 'TRY' and seeded.effective_from = date '2026-01-01'
        and not exists (
          select 1 from public.hr_deduction_rules as earlier
           where earlier.organization_id = seeded.organization_id
             and earlier.currency = '${currency}'
             and earlier.code = seeded.code
             and earlier.effective_from = date '1800-01-01')`,
  );
}
