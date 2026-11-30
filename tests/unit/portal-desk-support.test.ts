import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * What the desk's Portal commands lean on: the instant a notice ends, and how a
 * failure becomes an answer (RANZ-97, PS-S6). The commands themselves are
 * proved against the database in `tests/integration`.
 */

const error = vi.fn();
vi.mock("../../apps/operator-workspace/src/server/telemetry", () => ({
  telemetry: () => ({ logger: { error } }),
}));

const { endOfDayIn } =
  await import("../../apps/operator-workspace/src/lib/zoned-instant");
const { deskOutcomeOf } =
  await import("../../apps/operator-workspace/src/server/desk-outcome");

function failure(name: string, extra: Record<string, unknown> = {}) {
  return Object.assign(new Error(`${name} quotes the row: hunter2`), {
    name,
    ...extra,
  });
}

beforeEach(() => error.mockReset());

describe("when a notice that runs until a day ends", () => {
  it("PS-S6-30: is the end of that day on the Property's own clock, not the server's", () => {
    // Istanbul is UTC+3 all year, so its 14th ends at 20:59:59 UTC.
    expect(endOfDayIn("2026-11-14", "Europe/Istanbul")?.toISOString()).toBe(
      "2026-11-14T20:59:59.000Z",
    );
    expect(endOfDayIn("2026-11-14", "Asia/Tokyo")?.toISOString()).toBe(
      "2026-11-14T14:59:59.000Z",
    );
  });

  it("PS-S6-31: follows a zone's daylight saving, so the same day ends an hour later in summer", () => {
    expect(endOfDayIn("2026-01-15", "America/New_York")?.toISOString()).toBe(
      "2026-01-16T04:59:59.000Z",
    );
    expect(endOfDayIn("2026-07-15", "America/New_York")?.toISOString()).toBe(
      "2026-07-16T03:59:59.000Z",
    );
  });

  it("PS-S6-32: is not a date for anything that is not a day", () => {
    for (const typed of [
      "",
      "tomorrow",
      "2026-02-30",
      "2026-13-01",
      "14/11/2026",
    ]) {
      expect(endOfDayIn(typed, "Europe/Istanbul"), typed).toBeNull();
    }
  });
});

describe("what a failed desk command becomes", () => {
  it("PS-S6-33: says why when a module refused on purpose, and records nothing", () => {
    expect(deskOutcomeOf(failure("ServiceRequestRefusedError"), "x")).toEqual({
      status: "refused",
    });
    expect(deskOutcomeOf(failure("AttendanceRefusedError"), "x")).toEqual({
      status: "refused",
    });
    expect(
      deskOutcomeOf(
        failure("EscalationRefusedError", { reason: "needs_room" }),
        "x",
      ),
    ).toEqual({ status: "needsRoom" });
    expect(
      deskOutcomeOf(
        failure("EscalationRefusedError", { reason: "closed" }),
        "x",
      ),
    ).toEqual({ status: "unavailable" });
    expect(deskOutcomeOf(failure("PartRefusedError"), "x")).toEqual({
      status: "partRefused",
    });
    expect(error).not.toHaveBeenCalled();
  });

  it("PS-S6-34: names the field a notice refused, so the form can point at it", () => {
    expect(
      deskOutcomeOf(failure("PortalNoticeInputError", { field: "title" }), "x"),
    ).toEqual({ status: "invalid", field: "title" });
  });

  it("PS-S6-35: tells a duplicate vendor from other bad input", () => {
    const duplicate = new Error("that vendor is already listed");
    duplicate.name = "MaintenanceInputError";
    expect(deskOutcomeOf(duplicate, "x")).toEqual({ status: "duplicate" });
    expect(deskOutcomeOf(failure("MaintenanceInputError"), "x")).toEqual({
      status: "invalid",
    });
  });

  it("PS-S6-36: records an unplanned failure by kind and code, never by its message", () => {
    const driver = failure("PrismaClientKnownRequestError", { code: "23514" });
    expect(deskOutcomeOf(driver, "portal_info.save")).toEqual({
      status: "failed",
    });
    expect(error).toHaveBeenCalledTimes(1);
    const [, fields] = error.mock.calls[0] ?? [];
    expect(fields).toEqual({
      operation: "portal_info.save",
      meta: { errorName: "PrismaClientKnownRequestError", code: "23514" },
    });
    expect(JSON.stringify(fields)).not.toContain("hunter2");
  });
});
