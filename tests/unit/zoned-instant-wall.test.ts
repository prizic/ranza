/**
 * Hours a manager types are the hours on the Property's own clock (HP-DEF-02).
 */
import { describe, expect, it } from "vitest";
import {
  instantAt,
  wallClockOf,
} from "../../apps/operator-workspace/src/lib/zoned-instant";

describe("instantAt and wallClockOf", () => {
  it("reads a wall time on the Property's clock, not the server's", () => {
    expect(
      instantAt("2026-12-05", "09:00", "Europe/Istanbul")?.toISOString(),
    ).toBe("2026-12-05T06:00:00.000Z");
    expect(instantAt("2026-12-05", "09:00", "UTC")?.toISOString()).toBe(
      "2026-12-05T09:00:00.000Z",
    );
  });

  it("gives back the day and the minute it was made from", () => {
    const instant = instantAt("2026-12-05", "23:45", "Asia/Riyadh")!;
    expect(wallClockOf(instant, "Asia/Riyadh")).toEqual({
      day: "2026-12-05",
      time: "23:45",
    });
  });

  it("follows daylight saving where the zone has it", () => {
    expect(
      instantAt("2026-07-01", "12:00", "Europe/London")?.toISOString(),
    ).toBe("2026-07-01T11:00:00.000Z");
    expect(
      instantAt("2026-12-01", "12:00", "Europe/London")?.toISOString(),
    ).toBe("2026-12-01T12:00:00.000Z");
  });

  it.each([
    ["31 February", "2026-02-31", "09:00"],
    ["hour 24", "2026-12-05", "24:00"],
    ["a minute past 59", "2026-12-05", "09:60"],
    ["no time", "2026-12-05", ""],
    ["no day", "", "09:00"],
  ])("is null for %s", (_name, day, time) => {
    expect(instantAt(day, time, "UTC")).toBeNull();
  });
});
