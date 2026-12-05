/**
 * A manager enters and corrects hours (HP-DEF-02).
 *
 * What the commands decide before the database is asked: the shape of the
 * hours, whose entry it is and that it is a manager's. That the policies admit
 * only a manager of the Property, and refuse a change to approved hours, is
 * proven in tests/database/hr_payroll_production.test.sql (HP-S1-35, HP-S1-36).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

/** What reached the audit table, read off the statement's own values. */
const recorded = vi.hoisted(() => ({
  events: [] as {
    action: string;
    actorId: string;
    subjectId: string;
    context: Record<string, unknown>;
  }[],
}));
const tx = vi.hoisted(() => ({
  hrEmployee: { findFirst: vi.fn() },
  hrTimeEntry: {
    findFirst: vi.fn(),
    createMany: vi.fn(),
    updateMany: vi.fn(),
  },
}));

const { createTimeClock } =
  await import("../../packages/ranza/hr/src/timeclock");
const { HrInputError, HrRefusedError } =
  await import("../../packages/ranza/hr/src");

const db = {
  $transaction: (work: (client: unknown) => Promise<unknown>) =>
    work({
      ...tx,
      $executeRawUnsafe: vi.fn(),
      $queryRaw: async (_sql: unknown, ...values: string[]) => {
        recorded.events.push({
          actorId: values[2]!,
          action: values[3]!,
          subjectId: values[5]!,
          context: JSON.parse(values[7]!),
        });
        return [{ id: "audit" }];
      },
    }),
};
const clock = createTimeClock({ db } as never);
const ORG = "a0000000-0000-4000-8000-000000000001";
const EMPLOYEE = "b0000000-0000-4000-8000-000000000001";
const PROPERTY = "c0000000-0000-4000-8000-000000000001";
const MANAGER = "d0000000-0000-4000-8000-000000000001";
const LOGIN = "d0000000-0000-4000-8000-000000000002";

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000);
const hours = (overrides: Record<string, unknown> = {}) => ({
  employeeId: EMPLOYEE,
  clockInAt: hoursAgo(9),
  clockOutAt: hoursAgo(1),
  breakMinutes: 30,
  note: "  forgot to clock  ",
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  recorded.events.length = 0;
  tx.hrEmployee.findFirst.mockResolvedValue({
    propertyId: PROPERTY,
    userId: LOGIN,
    status: "active",
  });
  tx.hrTimeEntry.createMany.mockResolvedValue({ count: 1 });
  tx.hrTimeEntry.updateMany.mockResolvedValue({ count: 1 });
});

describe("recording hours for somebody who did not clock", () => {
  it("HP-DEF-02: writes a closed entry marked as a manager's, naming the employee's own login", async () => {
    const id = await clock.recordTimeEntry(MANAGER, ORG, hours());

    const [{ data }] = tx.hrTimeEntry.createMany.mock.calls[0]!;
    expect(data).toHaveLength(1);
    expect(data[0]).toMatchObject({
      id,
      organizationId: ORG,
      propertyId: PROPERTY,
      employeeId: EMPLOYEE,
      userId: LOGIN,
      source: "manager",
      recordedBy: MANAGER,
      breakMinutes: 30,
      note: "forgot to clock",
    });
    expect(recorded.events).toEqual([
      expect.objectContaining({
        action: "time_entry.recorded",
        actorId: MANAGER,
        subjectId: id,
        context: { employeeId: EMPLOYEE, workedMinutes: 450 },
      }),
    ]);
  });

  it.each([
    ["ends before it began", { clockOutAt: hoursAgo(10) }],
    ["ends when it began", { clockOutAt: hoursAgo(9) }],
    ["ends in the future", { clockOutAt: new Date(Date.now() + 3_600_000) }],
    ["is not a date", { clockOutAt: new Date("nonsense") }],
  ])(
    "HP-DEF-02: hours that %s are refused as dates, before any write",
    async (_name, override) => {
      await expect(
        clock.recordTimeEntry(MANAGER, ORG, hours(override)),
      ).rejects.toMatchObject({ field: "dates" });
      expect(tx.hrTimeEntry.createMany).not.toHaveBeenCalled();
    },
  );

  it("HP-DEF-02: a break longer than the time worked is refused", async () => {
    await expect(
      clock.recordTimeEntry(MANAGER, ORG, hours({ breakMinutes: 9 * 60 })),
    ).rejects.toMatchObject({ reason: "clock_break_too_long" });
    expect(tx.hrTimeEntry.createMany).not.toHaveBeenCalled();
  });

  it("HP-DEF-02: a negative or fractional break is an input error", async () => {
    for (const breakMinutes of [-1, 1.5]) {
      await expect(
        clock.recordTimeEntry(MANAGER, ORG, hours({ breakMinutes })),
      ).rejects.toBeInstanceOf(HrInputError);
    }
  });

  it("HP-DEF-02: an employee the manager cannot read is refused, not guessed at", async () => {
    tx.hrEmployee.findFirst.mockResolvedValue(null);
    await expect(
      clock.recordTimeEntry(MANAGER, ORG, hours()),
    ).rejects.toMatchObject({ reason: "not_permitted" });
    expect(tx.hrTimeEntry.createMany).not.toHaveBeenCalled();
  });

  it("HP-DEF-02: an employee with no Property has nowhere to be clocked", async () => {
    tx.hrEmployee.findFirst.mockResolvedValue({
      propertyId: null,
      userId: LOGIN,
      status: "active",
    });
    await expect(
      clock.recordTimeEntry(MANAGER, ORG, hours()),
    ).rejects.toMatchObject({ reason: "clock_no_property" });
  });

  it("HP-DEF-02: the database refusing the write becomes a refusal, not a raw error", async () => {
    tx.hrTimeEntry.createMany.mockRejectedValue(
      Object.assign(new Error("denied"), { code: "42501" }),
    );
    await expect(
      clock.recordTimeEntry(MANAGER, ORG, hours()),
    ).rejects.toBeInstanceOf(HrRefusedError);
  });
});

describe("correcting hours that are not approved", () => {
  const ENTRY = "f0000000-0000-4000-8000-000000000001";
  const correction = (overrides: Record<string, unknown> = {}) => ({
    clockOutAt: hoursAgo(1),
    breakMinutes: 15,
    note: "",
    ...overrides,
  });

  beforeEach(() => {
    tx.hrTimeEntry.findFirst.mockResolvedValue({
      clockInAt: hoursAgo(9),
      approvedAt: null,
      propertyId: PROPERTY,
    });
  });

  it("HP-DEF-02: moves the end, the break and the note, and never the start", async () => {
    await clock.correctTimeEntry(MANAGER, ORG, ENTRY, correction());

    const [{ where, data }] = tx.hrTimeEntry.updateMany.mock.calls[0]!;
    expect(where).toEqual({
      id: ENTRY,
      organizationId: ORG,
      approvedAt: null,
    });
    expect(data).not.toHaveProperty("clockInAt");
    expect(data).toMatchObject({ breakMinutes: 15, note: null });
    expect(recorded.events).toEqual([
      expect.objectContaining({
        action: "time_entry.corrected",
        subjectId: ENTRY,
      }),
    ]);
  });

  it("HP-DEF-02: approved hours are not corrected, whatever the page said", async () => {
    tx.hrTimeEntry.findFirst.mockResolvedValue({
      clockInAt: hoursAgo(9),
      approvedAt: new Date(),
      propertyId: PROPERTY,
    });
    await expect(
      clock.correctTimeEntry(MANAGER, ORG, ENTRY, correction()),
    ).rejects.toMatchObject({ reason: "not_permitted" });
    expect(tx.hrTimeEntry.updateMany).not.toHaveBeenCalled();
  });

  it("HP-DEF-02: an entry approved between the read and the write is refused, not overwritten", async () => {
    tx.hrTimeEntry.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      clock.correctTimeEntry(MANAGER, ORG, ENTRY, correction()),
    ).rejects.toMatchObject({ reason: "not_permitted" });
    expect(recorded.events).toEqual([]);
  });

  it("HP-DEF-02: an end before the entry's own start is a dates error", async () => {
    await expect(
      clock.correctTimeEntry(
        MANAGER,
        ORG,
        ENTRY,
        correction({ clockOutAt: hoursAgo(10) }),
      ),
    ).rejects.toMatchObject({ field: "dates" });
  });
});
