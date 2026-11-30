/**
 * What the Tasks screen offers, held to what the module accepts.
 *
 * The screen restates the module's lists because a client component cannot
 * import them (the adapter's module opens a database client). A list that
 * drifted would offer a department the module refuses, or lack one it allows,
 * and only a person pressing the button would learn of it. This also holds the
 * screen's own rules: what a URL may ask for, which buttons a state offers, and
 * the shift a note written at an hour most likely ends.
 */
import { describe, expect, it } from "vitest";
import {
  DEPARTMENTS as MODULE_DEPARTMENTS,
  PRIORITIES as MODULE_PRIORITIES,
  SHIFT_LABELS,
  STATUSES as MODULE_STATUSES,
} from "../../packages/platform/tasks/src";
import {
  DEPARTMENTS,
  NO_FILTERS,
  PRIORITIES,
  SHIFTS,
  STATUSES,
  actionsFor,
  boardFilterOf,
  filtersFrom,
  hasFilters,
  shiftAt,
} from "../../apps/operator-workspace/src/features/tasks/model";

const SOMEBODY = "5d3b8d0e-6c1a-4f3e-9d33-2f4e6c1a7b90";

describe("the lists the screen restates", () => {
  it("are the module's, in its order", () => {
    expect([...DEPARTMENTS]).toEqual([...MODULE_DEPARTMENTS]);
    expect([...PRIORITIES]).toEqual([...MODULE_PRIORITIES]);
    expect([...STATUSES]).toEqual([...MODULE_STATUSES]);
    expect([...SHIFTS]).toEqual([...SHIFT_LABELS]);
  });
});

describe("the filters an address names", () => {
  it("TK-S1-22: are none, and the working statuses, when it names nothing", () => {
    expect(filtersFrom({})).toEqual(NO_FILTERS);
    expect(hasFilters(NO_FILTERS)).toBe(false);
  });

  it("TK-S1-22: read every value the screen offers", () => {
    expect(
      filtersFrom({
        department: "maintenance",
        status: "blocked",
        priority: "urgent",
        assignee: "me",
        overdue: "1",
      }),
    ).toEqual({
      department: "maintenance",
      status: "blocked",
      priority: "urgent",
      assignee: "me",
      overdue: true,
    });
  });

  it("TK-S1-22: treat a value somebody typed that the screen does not offer as no filter", () => {
    expect(
      filtersFrom({
        department: "laundry",
        status: "finished",
        priority: "whenever",
        assignee: "everybody",
        overdue: "yes",
      }),
    ).toEqual(NO_FILTERS);
  });

  it("TK-S1-22: take the first of a value given twice", () => {
    expect(filtersFrom({ department: ["finance", "general"] }).department).toBe(
      "finance",
    );
  });

  it("TK-S1-22: ask the module for the working statuses by default, and for every status on request", () => {
    expect(boardFilterOf(NO_FILTERS, SOMEBODY).statuses).toEqual([
      "open",
      "in_progress",
      "blocked",
    ]);
    expect(
      boardFilterOf({ ...NO_FILTERS, status: "all" }, SOMEBODY).statuses,
    ).toBeUndefined();
    expect(
      boardFilterOf({ ...NO_FILTERS, status: "done" }, SOMEBODY).statuses,
    ).toEqual(["done"]);
  });

  it("TK-S1-22: read me as the viewer, and a person as themselves", () => {
    expect(
      boardFilterOf({ ...NO_FILTERS, assignee: "me" }, SOMEBODY).assigneeUserId,
    ).toBe(SOMEBODY);
    expect(
      boardFilterOf({ ...NO_FILTERS, assignee: SOMEBODY }, "x").assigneeUserId,
    ).toBe(SOMEBODY);
    expect(boardFilterOf(NO_FILTERS, SOMEBODY).assigneeUserId).toBeUndefined();
  });

  it("TK-S1-22: say there is a filter once any one differs from the default", () => {
    expect(hasFilters({ ...NO_FILTERS, overdue: true })).toBe(true);
    expect(hasFilters({ ...NO_FILTERS, status: "all" })).toBe(true);
    expect(hasFilters({ ...NO_FILTERS, department: "finance" })).toBe(true);
  });
});

describe("the buttons a state offers", () => {
  it("TK-S1-15: are exactly the lines the workflow draws", () => {
    const to = (status: (typeof STATUSES)[number]) =>
      actionsFor(status).map((action) => action.to);
    expect(to("open")).toEqual(["in_progress", "done", "blocked", "cancelled"]);
    expect(to("in_progress")).toEqual(["done", "blocked", "cancelled"]);
    expect(to("blocked")).toEqual(["in_progress", "cancelled"]);
    expect(to("done")).toEqual(["open"]);
    expect(to("cancelled")).toEqual(["open"]);
  });

  it("TK-S1-13 and TK-S1-14: ask why for blocking and cancelling and nothing else", () => {
    const asking = STATUSES.flatMap((status) => actionsFor(status))
      .filter((action) => action.needsReason)
      .map((action) => action.to);
    expect(new Set(asking)).toEqual(new Set(["blocked", "cancelled"]));
  });
});

describe("the shift a note is most likely ending", () => {
  it("TK-S1-36: is the night shift in the small hours and late evening, the morning at midday, the afternoon after it", () => {
    expect(shiftAt(0)).toBe("night");
    expect(shiftAt(5)).toBe("night");
    expect(shiftAt(6)).toBe("morning");
    expect(shiftAt(13)).toBe("morning");
    expect(shiftAt(14)).toBe("afternoon");
    expect(shiftAt(21)).toBe("afternoon");
    expect(shiftAt(22)).toBe("night");
    expect(shiftAt(23)).toBe("night");
  });
});
