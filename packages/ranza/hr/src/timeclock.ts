import { randomUUID } from "node:crypto";
import { withOrganizationContext } from "@ranza/db";
import { recordWithin } from "@ranza/platform-audit";
import type { MyTimeClock, TimeEntryRecord } from "./contracts";
import { HrInputError, HrRefusedError } from "./errors";
import type { HrDeps } from "./ports";
import { refusal } from "./refusals";

interface EntryRow {
  id: string;
  propertyId: string;
  employeeId: string;
  clockInAt: Date;
  clockOutAt: Date | null;
  breakMinutes: number;
  source: string;
  approvedAt: Date | null;
  note: string | null;
  userId: string | null;
  /** Null for the person's own clock when they may not read the directory. */
  employee: { firstName: string; lastName: string } | null;
}

function toEntry(row: EntryRow, viewerId: string): TimeEntryRecord {
  const worked =
    row.clockOutAt === null
      ? null
      : Math.max(
          0,
          Math.floor(
            (row.clockOutAt.getTime() - row.clockInAt.getTime()) / 60_000,
          ) - row.breakMinutes,
        );
  return {
    id: row.id,
    propertyId: row.propertyId,
    employeeId: row.employeeId,
    employeeName: row.employee
      ? `${row.employee.firstName} ${row.employee.lastName}`.trim()
      : "",
    clockInAt: row.clockInAt,
    clockOutAt: row.clockOutAt,
    breakMinutes: row.breakMinutes,
    source: row.source === "manager" ? "manager" : "self",
    approvedAt: row.approvedAt,
    note: row.note,
    isOwn: row.userId === viewerId,
    workedMinutes: worked,
  };
}

const NOTE_MAX = 500;

/** What a manager enters or corrects: when it ended, the break, and why. */
export interface TimeEntryHours {
  readonly clockOutAt: Date;
  readonly breakMinutes: number;
  readonly note?: string | null | undefined;
}

/** Hours a manager records for somebody who did not clock them. */
export interface RecordedHours extends TimeEntryHours {
  readonly employeeId: string;
  readonly clockInAt: Date;
}

function validDate(value: Date): boolean {
  return value instanceof Date && !Number.isNaN(value.getTime());
}

/**
 * The shape a form can get wrong, said before the database is asked: the entry
 * ends after it began and not in the future, and the break fits inside it. The
 * span and break checks the table holds remain behind these.
 */
function assertHours(
  clockInAt: Date,
  hours: TimeEntryHours,
  now: Date,
): string | null {
  if (!validDate(clockInAt) || !validDate(hours.clockOutAt)) {
    throw new HrInputError("dates");
  }
  if (
    hours.clockOutAt.getTime() <= clockInAt.getTime() ||
    hours.clockOutAt.getTime() > now.getTime()
  ) {
    throw new HrInputError("dates");
  }
  if (!Number.isInteger(hours.breakMinutes) || hours.breakMinutes < 0) {
    throw new HrInputError("breakMinutes");
  }
  const spanMinutes = Math.floor(
    (hours.clockOutAt.getTime() - clockInAt.getTime()) / 60_000,
  );
  if (hours.breakMinutes > spanMinutes) {
    throw new HrRefusedError("clock_break_too_long");
  }
  const note = hours.note?.trim() ?? "";
  if ([...note].length > NOTE_MAX) throw new HrInputError("reason");
  return note === "" ? null : note;
}

const WITH_EMPLOYEE = {
  employee: { select: { firstName: true, lastName: true } },
} as const;

/** Hours worked: a person's own clock, and a manager's view of everyone's. */
export function createTimeClock(deps: HrDeps) {
  /**
   * The acting person's clock. The employee record is found through the login
   * it is linked to, because the directory itself takes `hr.view` that a
   * receptionist does not hold.
   */
  async function myTimeClock(
    userId: string,
    organizationId: string,
  ): Promise<MyTimeClock> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const rows = await tx.hrTimeEntry.findMany({
        where: { organizationId, userId },
        include: WITH_EMPLOYEE,
        orderBy: [{ clockInAt: "desc" }, { id: "desc" }],
        take: 15,
      });
      const entries = rows.map((row) => toEntry(row, userId));
      return {
        open: entries.find((entry) => entry.clockOutAt === null) ?? null,
        recent: entries.filter((entry) => entry.clockOutAt !== null),
      };
    });
  }

  async function clockIn(
    userId: string,
    organizationId: string,
  ): Promise<string> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      try {
        const [row] = await tx.$queryRaw<{ id: string }[]>`
          select app.hr_clock_in(${organizationId}::uuid) as id
        `;
        if (!row) throw new HrRefusedError("clock_no_employee");
        return row.id;
      } catch (error: unknown) {
        const refused = refusal(error);
        // The database answers a login with no employee record the way it
        // answers any other refusal, so as not to say who is employed. Here it
        // is the person's own login, and the screen has a better sentence.
        if (
          refused instanceof HrRefusedError &&
          refused.reason === "not_permitted"
        ) {
          throw new HrRefusedError("clock_no_employee", { cause: error });
        }
        throw refused;
      }
    });
  }

  async function clockOut(
    userId: string,
    breakMinutes = 0,
    note?: string | null,
  ): Promise<string> {
    if (!Number.isInteger(breakMinutes) || breakMinutes < 0) {
      throw new HrInputError("breakMinutes");
    }
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      try {
        const [row] = await tx.$queryRaw<{ id: string }[]>`
          select app.hr_clock_out(${breakMinutes}::int, ${note?.trim() || null}) as id
        `;
        if (!row) throw new HrRefusedError("clock_not_in");
        return row.id;
      } catch (error: unknown) {
        throw refusal(error);
      }
    });
  }

  /**
   * Entries of a Property between two days, for a manager: the unapproved
   * first, because they are what the table is for.
   */
  async function timeEntries(
    userId: string,
    organizationId: string,
    propertyId: string,
    range: { from: Date; to: Date },
  ): Promise<readonly TimeEntryRecord[]> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const rows = await tx.hrTimeEntry.findMany({
        where: {
          organizationId,
          propertyId,
          clockInAt: { gte: range.from, lt: range.to },
        },
        include: WITH_EMPLOYEE,
        orderBy: [{ clockInAt: "desc" }, { id: "desc" }],
        take: 200,
      });
      return rows
        .map((row) => toEntry(row, userId))
        .sort(
          (a, b) =>
            Number(a.approvedAt !== null) - Number(b.approvedAt !== null),
        );
    });
  }

  /** A manager approves a closed entry that is not their own. */
  async function approveTimeEntry(
    userId: string,
    organizationId: string,
    entryId: string,
  ): Promise<void> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const entry = await tx.hrTimeEntry.findFirst({
        where: { id: entryId, organizationId },
        select: { userId: true, clockOutAt: true, approvedAt: true },
      });
      if (!entry) throw new HrRefusedError("not_permitted");
      if (entry.approvedAt !== null) return;
      if (entry.clockOutAt === null) throw new HrRefusedError("clock_not_in");
      if (entry.userId === userId)
        throw new HrRefusedError("time_entry_own_hours");
      try {
        const updated = await tx.hrTimeEntry.updateMany({
          where: { id: entryId, organizationId, approvedAt: null },
          data: {
            approvedBy: userId,
            approvedAt: new Date(),
            updatedAt: new Date(),
          },
        });
        if (updated.count !== 1) throw new HrRefusedError("not_permitted");
        await recordWithin(tx, {
          organizationId,
          actorId: userId,
          action: "time_entry.approved",
          subjectType: "time_entry",
          subjectId: entryId,
          context: {},
        });
      } catch (error: unknown) {
        throw refusal(error);
      }
    });
  }

  /**
   * A manager records hours somebody did not clock (HP-DEF-02): a closed
   * entry, marked as a manager's and naming them, for an employee they may
   * manage. It carries the employee's own login when they have one, so the
   * person sees it among their hours and cannot approve it themselves.
   */
  async function recordTimeEntry(
    userId: string,
    organizationId: string,
    hours: RecordedHours,
  ): Promise<string> {
    const note = assertHours(hours.clockInAt, hours, new Date());
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const employee = await tx.hrEmployee.findFirst({
        where: { id: hours.employeeId, organizationId },
        select: { propertyId: true, userId: true, status: true },
      });
      if (!employee) throw new HrRefusedError("not_permitted");
      if (employee.status !== "active") {
        throw new HrRefusedError("employee_terminated");
      }
      if (employee.propertyId === null) {
        throw new HrRefusedError("clock_no_property");
      }
      const id = randomUUID();
      try {
        await tx.hrTimeEntry.createMany({
          data: [
            {
              id,
              organizationId,
              propertyId: employee.propertyId,
              employeeId: hours.employeeId,
              userId: employee.userId,
              clockInAt: hours.clockInAt,
              clockOutAt: hours.clockOutAt,
              breakMinutes: hours.breakMinutes,
              source: "manager",
              recordedBy: userId,
              note,
            },
          ],
        });
        await recordWithin(tx, {
          organizationId,
          locationId: employee.propertyId,
          actorId: userId,
          action: "time_entry.recorded",
          subjectType: "time_entry",
          subjectId: id,
          context: {
            employeeId: hours.employeeId,
            workedMinutes:
              Math.floor(
                (hours.clockOutAt.getTime() - hours.clockInAt.getTime()) /
                  60_000,
              ) - hours.breakMinutes,
          },
        });
      } catch (error: unknown) {
        throw refusal(error);
      }
      return id;
    });
  }

  /**
   * A manager corrects an entry that is not approved yet: when it ended, the
   * break and the note, never when it began (HP-S1-35). An entry still open
   * is closed this way, for the person who forgot to clock out.
   */
  async function correctTimeEntry(
    userId: string,
    organizationId: string,
    entryId: string,
    hours: TimeEntryHours,
  ): Promise<void> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const entry = await tx.hrTimeEntry.findFirst({
        where: { id: entryId, organizationId },
        select: { clockInAt: true, approvedAt: true, propertyId: true },
      });
      if (!entry || entry.approvedAt !== null) {
        throw new HrRefusedError("not_permitted");
      }
      const note = assertHours(entry.clockInAt, hours, new Date());
      try {
        const updated = await tx.hrTimeEntry.updateMany({
          where: { id: entryId, organizationId, approvedAt: null },
          data: {
            clockOutAt: hours.clockOutAt,
            breakMinutes: hours.breakMinutes,
            note,
            updatedAt: new Date(),
          },
        });
        if (updated.count !== 1) throw new HrRefusedError("not_permitted");
        await recordWithin(tx, {
          organizationId,
          locationId: entry.propertyId,
          actorId: userId,
          action: "time_entry.corrected",
          subjectType: "time_entry",
          subjectId: entryId,
          context: {
            workedMinutes:
              Math.floor(
                (hours.clockOutAt.getTime() - entry.clockInAt.getTime()) /
                  60_000,
              ) - hours.breakMinutes,
          },
        });
      } catch (error: unknown) {
        throw refusal(error);
      }
    });
  }

  return {
    myTimeClock,
    clockIn,
    clockOut,
    timeEntries,
    approveTimeEntry,
    recordTimeEntry,
    correctTimeEntry,
  };
}
