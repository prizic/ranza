-- A deduction rule goes with its Organization (ADR 0079, HP-S1-01).
--
-- 20260916021500 gave `hr_deduction_rules` the foreign key every other HR table
-- has, `on delete restrict`, and seeds six rules into every Organization that is
-- made. Restrict is right for a table of history: a payslip, a payout and a time
-- entry must stop an Organization being deleted. A rule is configuration that was
-- put there without anybody asking, and a payslip keeps its own copy of the lines
-- it was calculated from, so no history depends on the row. With restrict, every
-- Organization that has ever existed holds six rows that forbid its own removal,
-- and every suite that clears up the Organization it made failed on its teardown.
--
-- 20260916021500 is not edited: it has been applied to a database, and
-- `prisma migrate deploy` does not re-run one.

alter table public.hr_deduction_rules
  drop constraint hr_deduction_rules_organization_id_fkey;

alter table public.hr_deduction_rules
  add constraint hr_deduction_rules_organization_id_fkey
    foreign key (organization_id)
    references public.organizations (id) on delete cascade;
