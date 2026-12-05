/**
 * The server action behind the booking's Revise the plan (PP-S3-03): what
 * reaches the module and what each refusal becomes. What the database allows
 * is proved in `payment_plans.test.sql` (PP-S1-11) and the module's
 * integration suite.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const revisePaymentPlan = vi.fn();
const revalidatePath = vi.fn();

vi.mock("../../apps/operator-workspace/node_modules/server-only", () => ({}));
vi.mock("server-only", () => ({}));
vi.mock("../../apps/operator-workspace/node_modules/next/cache", () => ({
  revalidatePath: (...args: unknown[]) => revalidatePath(...args),
}));
vi.mock("../../apps/operator-workspace/src/server/viewer", () => ({
  requireViewer: async () => ({ userId: VIEWER }),
}));
vi.mock("../../apps/operator-workspace/src/server/composition", () => ({
  getComposition: () => ({ paymentPlans: { revisePaymentPlan } }),
}));

const VIEWER = "de000001-0000-4000-8000-000000000001";
const RESERVATION = "f1000000-0000-4000-8000-000000000001";

const { revisePaymentPlan: revise } =
  await import("../../apps/operator-workspace/src/server/payment-plan-actions");

function named(name: string, extra: Record<string, unknown> = {}) {
  return Object.assign(new Error(name), { name, ...extra });
}

const call = (reason = "Fee reduced") =>
  revise("en", RESERVATION, [3_000_000], ["2026-12-05"], reason);

beforeEach(() => {
  revisePaymentPlan.mockReset().mockResolvedValue({ revision: 2 });
  revalidatePath.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("revising a payment plan (PP-S3-03)", () => {
  it("hands the module the viewer, the schedule and the reason, and refreshes the screens that show it", async () => {
    await expect(call()).resolves.toBe("done");
    expect(revisePaymentPlan).toHaveBeenCalledWith(
      VIEWER,
      RESERVATION,
      [{ amountMinor: 3_000_000, dueOn: "2026-12-05" }],
      "Fee reduced",
    );
    expect(revalidatePath).toHaveBeenCalledWith("/en/reservations");
    expect(revalidatePath).toHaveBeenCalledWith("/en/finance");
  });

  it.each([
    ["a booking id that is not one", ["x", [1], ["2026-12-05"]]],
    ["more amounts than days", [RESERVATION, [1, 2], ["2026-12-05"]]],
    [
      "an amount that is not a whole number",
      [RESERVATION, [1.5], ["2026-12-05"]],
    ],
  ] as const)(
    "is refused for %s, and asks nothing of the module",
    async (_, [id, amounts, days]) => {
      await expect(
        revise("en", id, amounts as number[], days as string[], "Fee reduced"),
      ).resolves.toBe("refused");
      expect(revisePaymentPlan).not.toHaveBeenCalled();
    },
  );

  it.each([
    [named("PaymentPlanInputError", { field: "reason" }), "reasonInvalid"],
    [named("PaymentPlanInputError", { field: "amount" }), "invalid"],
    [named("InstalmentAfterTermError"), "afterTerm"],
    [named("PaymentPlanNotAllowedError"), "notAllowed"],
    [named("PaymentPlanRefusedError"), "refused"],
  ])("says %o as %s", async (error, outcome) => {
    revisePaymentPlan.mockRejectedValue(error);
    await expect(call()).resolves.toBe(outcome);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("records anything else, and says it failed", async () => {
    revisePaymentPlan.mockRejectedValue(named("Error", { code: "08006" }));
    await expect(call()).resolves.toBe("failed");
    expect(console.error).toHaveBeenCalledWith(
      "payment_plan.revise_failed",
      expect.objectContaining({ reservationId: RESERVATION }),
      expect.any(Error),
    );
  });
});
