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

  return {
    myTimeClock,
    clockIn,
    clockOut,
    timeEntries,
    approveTimeEntry,
  };
}
