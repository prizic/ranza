import { withOrganizationContext } from "@ranza/db";
import { recordWithin } from "@ranza/platform-audit";
import type { CoreDeps } from "./ports";

/**
 * The guided onboarding checklist (IMP-DEF-03, blueprint 19.2, ADR 0072).
 *
 * Two halves, kept apart on purpose. What the system can see for itself (rooms
 * exist, rates exist, a tax rule exists, an import finished) is computed in the
 * query that reads the page and stored nowhere, so it cannot go stale. What
 * only a person can attest (the day cut-off suits this house, the integrations
 * were tried) is a row: who owns the step, where it stands, what blocks it,
 * and who signed it off and when. The last step is earned: the database refuses
 * to approve go-live while another step is open.
 */

export const ONBOARDING_STEPS = [
  "org_identity",
  "units_configured",
  "staff_and_roles",
  "branding",
  "rates_and_taxes",
  "business_day_cutoff",
  "data_imported",
  "integrations_tested",
  "go_live_approved",
] as const;
export type OnboardingStepKey = (typeof ONBOARDING_STEPS)[number];

export const ONBOARDING_STATUSES = [
  "not_started",
  "in_progress",
  "blocked",
  "completed",
] as const;
export type OnboardingStatus = (typeof ONBOARDING_STATUSES)[number];

export interface OnboardingStep {
  stepKey: OnboardingStepKey;
  /**
   * What the system sees: true when the thing the step is about exists, false
   * when it does not, null for a step only a person can judge.
   */
  detected: boolean | null;
  status: OnboardingStatus;
  ownerUserId: string | null;
  ownerName: string | null;
  blockerNote: string | null;
  evidenceNote: string | null;
  completedAt: Date | null;
  completedByName: string | null;
}

export interface OnboardingChecklist {
  propertyId: string;
  steps: readonly OnboardingStep[];
  mayManage: boolean;
}

/** Said by the database when go-live is approved with another step open. */
const GO_LIVE_PREREQUISITES = "RZT09";
const INSUFFICIENT_PRIVILEGE = "42501";

export class OnboardingRefusedError extends Error {
  constructor(
    readonly reason: "prerequisites" | "not_allowed" | "invalid",
    options?: ErrorOptions,
  ) {
    super(`the onboarding step was refused: ${reason}`, options);
    this.name = "OnboardingRefusedError";
  }
}

function raised(error: unknown, code: string): boolean {
  if (typeof error !== "object" || error === null) return false;
  const { meta, message } = error as {
    meta?: { driverAdapterError?: { cause?: { code?: unknown } } };
    message?: unknown;
  };
  return (
    meta?.driverAdapterError?.cause?.code === code ||
    (typeof message === "string" && message.includes(code))
  );
}

interface Row {
  stepKey: OnboardingStepKey;
  detected: boolean | null;
  status: OnboardingStatus | null;
  ownerUserId: string | null;
  ownerName: string | null;
  blockerNote: string | null;
  evidenceNote: string | null;
  completedAt: Date | null;
  completedByName: string | null;
  mayManage: boolean;
}

export function createOnboarding(deps: CoreDeps) {
  async function onboardingChecklist(
    userId: string,
    propertyId: string,
  ): Promise<OnboardingChecklist | null> {
    const rows = await withOrganizationContext(
      deps.db,
      { userId },
      (tx) =>
        tx.$queryRaw<Row[]>`
        with property as (
          select p.id, p.organization_id
            from public.properties as p
           where p.id = ${propertyId}::uuid
             and p.id in (select app.accessible_property_ids())
        ),
        steps (step_key, position) as (
          select * from unnest(${[...ONBOARDING_STEPS]}::text[])
            with ordinality
        ),
        seen as (
          select
            exists (select 1 from public.accommodation_units as u
                     where u.property_id = ${propertyId}::uuid)
              as units,
            (select count(*) from public.organization_memberships as m
              where m.organization_id = (select organization_id from property)
                and m.status = 'active') > 1
              as staff,
            exists (select 1 from public.organization_brands as b
                     where b.organization_id = (select organization_id from property))
              as branding,
            exists (select 1 from public.property_rates as r
                     where r.property_id = ${propertyId}::uuid)
              and exists (select 1 from public.property_tax_rules as x
                           where x.property_id = ${propertyId}::uuid
                             and x.is_active)
              as rates,
            exists (select 1 from public.imports as i
                     where i.property_id = ${propertyId}::uuid
                       and i.status = 'finished' and i.imported_count > 0)
              as imported
        )
        select steps.step_key as "stepKey",
               case steps.step_key
                 when 'units_configured' then seen.units
                 when 'staff_and_roles' then seen.staff
                 when 'branding' then seen.branding
                 when 'rates_and_taxes' then seen.rates
                 when 'data_imported' then seen.imported
               end as "detected",
               item.status as "status",
               item.owner_user_id as "ownerUserId",
               owner.email as "ownerName",
               item.blocker_note as "blockerNote",
               item.evidence_note as "evidenceNote",
               item.completed_at as "completedAt",
               signer.email as "completedByName",
               app.has_organization_permission(
                 (select organization_id from property), 'configuration.manage')
                 as "mayManage"
          from property
          cross join steps
          cross join seen
          left join public.onboarding_checklist_items as item
            on item.property_id = property.id and item.step_key = steps.step_key
          left join public.users as owner on owner.id = item.owner_user_id
          left join public.users as signer on signer.id = item.completed_by
         order by steps.position
      `,
    );
    const first = rows[0];
    if (!first) return null;
    return {
      propertyId,
      mayManage: first.mayManage,
      steps: rows.map((row) => ({
        stepKey: row.stepKey,
        detected: row.detected,
        status: row.status ?? "not_started",
        ownerUserId: row.ownerUserId,
        ownerName: row.ownerName,
        blockerNote: row.blockerNote,
        evidenceNote: row.evidenceNote,
        completedAt: row.completedAt,
        completedByName: row.completedByName,
      })),
    };
  }

  async function saveOnboardingStep(
    userId: string,
    input: {
      propertyId: string;
      stepKey: OnboardingStepKey;
      status: OnboardingStatus;
      ownerUserId: string | null;
      blockerNote: string | null;
      evidenceNote: string | null;
    },
  ): Promise<void> {
    if (
      !ONBOARDING_STEPS.includes(input.stepKey) ||
      !ONBOARDING_STATUSES.includes(input.status)
    ) {
      throw new OnboardingRefusedError("invalid");
    }
    try {
      await withOrganizationContext(deps.db, { userId }, async (tx) => {
        const [saved] = await tx.$queryRaw<{ organizationId: string }[]>`
          insert into public.onboarding_checklist_items
            (organization_id, property_id, step_key, owner_user_id, status,
             blocker_note, evidence_note)
          select property.organization_id, property.id, ${input.stepKey},
                 ${input.ownerUserId}::uuid, ${input.status},
                 ${input.status === "blocked" ? input.blockerNote : null},
                 ${input.evidenceNote}
            from public.properties as property
           where property.id = ${input.propertyId}::uuid
          on conflict (property_id, step_key) do update
             set owner_user_id = excluded.owner_user_id,
                 status = excluded.status,
                 blocker_note = excluded.blocker_note,
                 evidence_note = excluded.evidence_note
          returning organization_id as "organizationId"
        `;
        if (!saved) throw new OnboardingRefusedError("not_allowed");
        await recordWithin(tx, {
          organizationId: saved.organizationId,
          locationId: input.propertyId,
          actorId: userId,
          action: "onboarding.step_saved",
          subjectType: "onboarding_step",
          subjectId: input.propertyId,
          context: { stepKey: input.stepKey, status: input.status },
        });
      });
    } catch (error: unknown) {
      if (error instanceof OnboardingRefusedError) throw error;
      if (raised(error, GO_LIVE_PREREQUISITES)) {
        throw new OnboardingRefusedError("prerequisites", { cause: error });
      }
      if (raised(error, INSUFFICIENT_PRIVILEGE)) {
        throw new OnboardingRefusedError("not_allowed", { cause: error });
      }
      // A check constraint is a note that is blank or missing where it must not be.
      if (raised(error, "23514")) {
        throw new OnboardingRefusedError("invalid", { cause: error });
      }
      throw error;
    }
  }

  return { onboardingChecklist, saveOnboardingStep };
}
