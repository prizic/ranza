/**
 * Who Today offers a clock to (HP-DEF-04): anybody at a Property that has
 * Human Resources and who cannot open the HR screen's clock tab. Whether they
 * are an employee is `app.hr_clock_in`'s to say when they press it
 * (HP-S1-32, proven in hr_payroll_production.test.sql).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const entitledProperties = vi.fn();
const holdsAt = vi.fn();
const myTimeClock = vi.fn();

vi.mock("../../apps/operator-workspace/node_modules/server-only", () => ({}));
vi.mock("server-only", () => ({}));
vi.mock("../../apps/operator-workspace/src/server/viewer", () => ({
  HR_CAPABILITY: { moduleKey: "human_resources" },
  entitledProperties: (...args: unknown[]) => entitledProperties(...args),
}));
vi.mock("../../apps/operator-workspace/src/server/screen-links", () => ({
  holdsAt: (...args: unknown[]) => holdsAt(...args),
}));
vi.mock("../../apps/operator-workspace/src/server/composition", () => ({
  getComposition: () => ({ hr: { myTimeClock } }),
}));

const { todaySelfClock } =
  await import("../../apps/operator-workspace/src/server/today-self-clock");

const PROPERTY = {
  organizationId: "a0000000-0000-4000-8000-000000000001",
  propertyId: "c0000000-0000-4000-8000-000000000001",
};
const USER = "d0000000-0000-4000-8000-000000000001";
const MINE = { open: null, recent: [] };

beforeEach(() => {
  entitledProperties.mockReset().mockResolvedValue([PROPERTY]);
  holdsAt.mockReset().mockResolvedValue(false);
  myTimeClock.mockReset().mockResolvedValue(MINE);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("the clock on Today", () => {
  it("HP-DEF-04: is offered to somebody with no hr.view at a Property that has HR", async () => {
    await expect(
      todaySelfClock(PROPERTY, "Europe/Istanbul", USER),
    ).resolves.toEqual({ mine: MINE, timeZone: "Europe/Istanbul" });
    expect(holdsAt).toHaveBeenCalledWith("hr.view", PROPERTY.propertyId);
    expect(myTimeClock).toHaveBeenCalledWith(USER, PROPERTY.organizationId);
  });

  it("HP-DEF-04: is not offered to somebody who holds hr.view, who has the full tab", async () => {
    holdsAt.mockResolvedValue(true);
    await expect(todaySelfClock(PROPERTY, "UTC", USER)).resolves.toBeNull();
    expect(myTimeClock).not.toHaveBeenCalled();
  });

  it("HP-DEF-04: is not offered at a Property without Human Resources, where clocking in would be refused", async () => {
    entitledProperties.mockResolvedValue([
      { ...PROPERTY, propertyId: "c0000000-0000-4000-8000-000000000002" },
    ]);
    await expect(todaySelfClock(PROPERTY, "UTC", USER)).resolves.toBeNull();
    expect(myTimeClock).not.toHaveBeenCalled();
  });

  it("HP-DEF-04: a failed read is recorded and Today goes on without the card", async () => {
    myTimeClock.mockRejectedValue(new Error("db down"));
    await expect(todaySelfClock(PROPERTY, "UTC", USER)).resolves.toBeNull();
    expect(console.error).toHaveBeenCalledWith(
      "today.self_clock_failed",
      expect.objectContaining({ propertyId: PROPERTY.propertyId }),
      expect.any(Error),
    );
  });
});
