/**
 * The go-live checklist and the Portal invitation of what an import made, through
 * the modules and against a real database (IMP-DEF-03, IMP-DEF-04, ADR 0072).
 *
 * The pgTAP suite proves the trigger that refuses an early go-live. This proves
 * what stands in front of it: what the system detects for itself, what a
 * person must sign, who may write either, and that the people an import made
 * are reached through the desk's own invitation, with those who have no address
 * counted and not dropped.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  billingFixtureIds,
  checkInGuest,
  removeBilling,
  seedBilling,
} from "./billing-fixture";
import { latestRecord } from "./audit-record";
import { createPrismaClient } from "../../packages/db/src";
import {
  createCoreModule,
  ONBOARDING_STEPS,
  OnboardingRefusedError,
  type OnboardingStepKey,
} from "../../packages/ranza/core/src";
import { createImportsModule } from "../../packages/ranza/imports/src";
import { createReservationsModule } from "../../packages/ranza/reservations/src";
import { createStaysModule } from "../../packages/ranza/stays/src";
import { forgetStayHistory } from "./stay-history";

const fixture = billingFixtureIds("d9", 6);
const { managerId, deskId, organizationId, propertyId } = fixture;

const prisma = createPrismaClient(process.env.DATABASE_URL!);
const owner = createPrismaClient(process.env.DIRECT_URL!);
const core = createCoreModule({ db: prisma });
const imports = createImportsModule({ db: prisma });
const stays = createStaysModule({ db: prisma });
const reservations = createReservationsModule({ db: prisma });

const save = (
  userId: string,
  stepKey: OnboardingStepKey,
  status: "not_started" | "in_progress" | "blocked" | "completed",
  blockerNote: string | null = null,
) =>
  core.saveOnboardingStep(userId, {
    propertyId,
    stepKey,
    status,
    ownerUserId: userId,
    blockerNote,
    evidenceNote: null,
  });

async function reasonOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error: unknown) {
    if (error instanceof OnboardingRefusedError) return error.reason;
    throw error;
  }
  throw new Error("expected the call to be refused");
}

beforeAll(async () => {
  await seedBilling(owner, fixture, "onboarding");
  await owner.$executeRawUnsafe(
    `insert into public.property_capabilities
       (property_id, organization_id, capability_key, enabled)
     values ($1,$2,'portal_stay_overview',true)
     on conflict (property_id, capability_key) do nothing`,
    propertyId,
    organizationId,
  );
});

afterAll(async () => {
  await forgetStayHistory(owner, [organizationId, fixture.otherOrganizationId]);
  await removeBilling(
    owner,
    [organizationId, fixture.otherOrganizationId],
    [managerId, deskId, fixture.outsiderId],
  );
  await owner.$disconnect();
  await prisma.$disconnect();
});

describe("the go-live checklist", () => {
  it("lists every step, says what the system sees, and leaves the rest to a person", async () => {
    const checklist = await core.onboardingChecklist(managerId, propertyId);
    expect(checklist?.steps.map((step) => step.stepKey)).toEqual([
      ...ONBOARDING_STEPS,
    ]);
    const byKey = Object.fromEntries(
      checklist!.steps.map((step) => [step.stepKey, step]),
    );
    // The fixture has rooms and nothing else.
    expect(byKey.units_configured?.detected).toBe(true);
    expect(byKey.rates_and_taxes?.detected).toBe(false);
    // Only a person can say the cut-off suits the house.
    expect(byKey.business_day_cutoff?.detected).toBeNull();
    expect(byKey.go_live_approved?.status).toBe("not_started");
    expect(checklist?.mayManage).toBe(true);
  });

  it("is written by configuration.manage and read by a front desk", async () => {
    expect(
      (await core.onboardingChecklist(deskId, propertyId))?.mayManage,
    ).toBe(false);
    expect(await reasonOf(save(deskId, "branding", "completed"))).toBe(
      "not_allowed",
    );
    expect(
      await core.onboardingChecklist(fixture.outsiderId, propertyId),
    ).toBeNull();
  });

  it("says what blocks a blocked step, and records who saved it", async () => {
    expect(
      await reasonOf(save(managerId, "integrations_tested", "blocked")),
    ).toBe("invalid");
    await save(
      managerId,
      "integrations_tested",
      "blocked",
      "Waiting for the bank",
    );
    const step = (
      await core.onboardingChecklist(managerId, propertyId)
    )?.steps.find((candidate) => candidate.stepKey === "integrations_tested");
    expect(step?.status).toBe("blocked");
    expect(step?.blockerNote).toBe("Waiting for the bank");
    const recorded = await latestRecord(
      owner,
      "onboarding.step_saved",
      propertyId,
    );
    expect(recorded?.locationId).toBe(propertyId);
  });

  it("approves go-live only after every other step is signed off", async () => {
    expect(
      await reasonOf(save(managerId, "go_live_approved", "completed")),
    ).toBe("prerequisites");
    for (const step of ONBOARDING_STEPS.filter(
      (key) => key !== "go_live_approved",
    )) {
      await save(managerId, step, "completed");
    }
    await save(managerId, "go_live_approved", "completed");
    const approved = (
      await core.onboardingChecklist(managerId, propertyId)
    )?.steps.find((candidate) => candidate.stepKey === "go_live_approved");
    expect(approved?.status).toBe("completed");
    // Stamped from the request: the signer is the manager, not whoever was named.
    expect(approved?.completedByName).toContain("onboarding-manager");
  });
});

describe("inviting the people an import made", () => {
  it("TX-S13-02: makes one link each and counts those with no address", async () => {
    const withAddress = await checkInGuest(
      owner,
      reservations,
      fixture,
      fixture.unitIds[0]!,
      "Has Address",
    );
    const withoutAddress = await checkInGuest(
      owner,
      reservations,
      fixture,
      fixture.unitIds[1]!,
      "No Address",
    );
    await owner.$executeRawUnsafe(
      `update public.guests set email = 'has-address@example.test'
        where id = (select guest_id from public.reservations where id = $1::uuid)`,
      withAddress.reservationId,
    );

    const importId = await imports.stageImport(managerId, {
      propertyId,
      kind: "people",
      fileName: "residents.csv",
      rows: [1, 2].map((rowNumber) => ({
        rowNumber,
        state: "ready" as const,
        cells: {},
        problems: [],
      })),
    });
    await imports.startImport(managerId, importId);
    await imports.settleRow(managerId, importId, 1, {
      state: "imported",
      resultId: withAddress.reservationId,
    });
    await imports.settleRow(managerId, importId, 2, {
      state: "imported",
      resultId: withoutAddress.reservationId,
    });

    const reachable = await imports.residentsToInvite(managerId, importId);
    expect(reachable.reservationIds).toEqual([withAddress.reservationId]);
    expect(reachable.withoutEmail).toBe(1);

    const issued = await stays.invite(managerId, withAddress.reservationId);
    expect(issued.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(
      (await stays.overview(managerId, withAddress.reservationId))?.standing,
    ).toBe("waiting");
  });

  it("is offered only for an import of people, to its uploader", async () => {
    const rooms = await imports.stageImport(managerId, {
      propertyId,
      kind: "rooms",
      fileName: "rooms.csv",
      rows: [
        { rowNumber: 1, state: "ready" as const, cells: {}, problems: [] },
      ],
    });
    await expect(
      imports.residentsToInvite(managerId, rooms),
    ).rejects.toBeInstanceOf(Error);
  });
});
