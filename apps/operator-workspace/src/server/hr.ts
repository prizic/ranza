"use server";

import { revalidatePath } from "next/cache";
import { isSupportedLocale } from "@ranza/i18n";
import {
  HrInputError,
  HrRefusedError,
  type ContractType,
  type HrField,
  type HrRefusalReason,
  type BankExportSkip,
  type LeaveType,
  type PaymentMethod,
  type PayoutStatus,
  type ShiftType,
  statutoryCsv,
} from "@ranza/hr";
import { toMinorUnits } from "../lib/amount";
import { instantAt } from "../lib/zoned-instant";
import { getComposition } from "./composition";
import { currentViewer, entitledProperties, HR_CAPABILITY } from "./viewer";

/**
 * Working HR from the Workspace (RANZ-42).
 *
 * Every command goes through the composition root under the acting user's
 * context (ADR 0007), and the policies decide whether it lands (ADR 0012), so
 * nothing here checks a permission. An outcome carries no English: the
 * component chooses the copy from `status`, `reason` and `field`.
 */

export type HrOutcome =
  | { status: "done" }
  /** What the person typed that cannot be used. */
  | { status: "invalid"; field: HrField | "request" }
  | { status: "refused"; reason: HrRefusalReason }
  /** Something the module did not expect; it has been reported. */
  | { status: "error" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Matched by name as well, because a server bundle may hold two copies. */
function named(error: unknown, name: string): error is Error {
  return error instanceof Error && error.name === name;
}

/**
 * What a failed command becomes. A refusal or a bad input is an answer; any
 * other failure is a defect or an outage, so it is shown as a plain error and
 * recorded — the screen says "try again", and this is the only place anybody
 * learns it happened.
 */
function outcomeOf(
  command: string,
  context: Record<string, string>,
  error: unknown,
): HrOutcome {
  if (named(error, "HrInputError")) {
    return {
      status: "invalid",
      field: (error as Error & { field: HrField }).field,
    };
  }
  if (named(error, "HrRefusedError")) {
    return {
      status: "refused",
      reason: (error as Error & { reason: HrRefusalReason }).reason,
    };
  }
  console.error(`hr.${command}_failed`, context, error);
  return { status: "error" };
}

function revalidateHr(locale: string): void {
  revalidatePath(`/${locale}/hr`);
}

/**
 * The Organization a Property belongs to, among the Properties the viewer may
 * use HR at. Null for any other, which the command reports as a refusal.
 */
async function organizationOf(propertyId: string): Promise<string | null> {
  const entitled = await entitledProperties(HR_CAPABILITY);
  return (
    entitled.find((property) => property.propertyId === propertyId)
      ?.organizationId ?? null
  );
}

interface Scope {
  userId: string;
  organizationId: string;
}

type Failed = Exclude<HrOutcome, { status: "done" }>;

/**
 * Runs one command for the signed-in viewer, with the locale and the ids
 * checked first. A malformed post is "invalid", never a cast error surfacing as
 * a crash. A command that has something to hand back (a file) returns it.
 */
async function runWithData<T>(
  command: string,
  locale: string,
  propertyId: string,
  ids: readonly string[],
  work: (scope: Scope) => Promise<T>,
): Promise<Failed | { status: "done"; data: T }> {
  if (
    !isSupportedLocale(locale) ||
    !UUID.test(propertyId) ||
    !ids.every((id) => UUID.test(id))
  ) {
    return { status: "invalid", field: "request" };
  }
  const viewer = await currentViewer();
  if (!viewer) return { status: "refused", reason: "not_permitted" };
  const organizationId = await organizationOf(propertyId);
  if (!organizationId) return { status: "refused", reason: "not_permitted" };

  try {
    const data = await work({ userId: viewer.userId, organizationId });
    revalidateHr(locale);
    return { status: "done", data };
  } catch (error: unknown) {
    // A refusal usually means the page is older than the truth: a permission
    // taken away, a request somebody else decided. The next read shows what is
    // true now.
    const outcome = outcomeOf(
      command,
      { propertyId, userId: viewer.userId },
      error,
    );
    if (outcome.status !== "invalid") revalidateHr(locale);
    return outcome as Failed;
  }
}

async function run(
  command: string,
  locale: string,
  propertyId: string,
  ids: readonly string[],
  work: (scope: Scope) => Promise<void>,
): Promise<HrOutcome> {
  const outcome = await runWithData(command, locale, propertyId, ids, work);
  return outcome.status === "done" ? { status: "done" } : outcome;
}

/**
 * A day as the form posts it, or null for one that is not on the calendar.
 * `Date` rolls 31 February over into March rather than refusing it, so the
 * answer is read back and has to say what was typed.
 */
function calendarDate(value: string): Date | null {
  if (!DAY.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
    ? date
    : null;
}

/**
 * Whether a login may be linked to a new employee record: an active member of
 * this Organization. Read here and not taken from the form, because a post can
 * name any id (HR-S1-55). That the login is not already linked is the
 * database's to say, through a unique index, so two registrations at once end
 * in one record (HR-S1-51).
 */
async function isActiveMember(scope: Scope, loginId: string): Promise<boolean> {
  const roster = await getComposition().staff.readRoster(
    { userId: scope.userId },
    scope.organizationId,
  );
  return roster.some(
    (member) => member.userId === loginId && member.status === "active",
  );
}

export async function registerEmployeeAction(
  locale: string,
  propertyId: string,
  data: {
    /** The login this record is for, when it is registered from one. */
    userId?: string | undefined;
    firstName: string;
    lastName: string;
    email?: string | undefined;
    phone?: string | undefined;
    department: string;
    position: string;
    contractType?: ContractType | undefined;
    /** As the person typed it, in the Property's currency. */
    grossPay: string;
    iban?: string | undefined;
    /** `YYYY-MM-DD`; left out, it is today at the Property (HR-02). */
    hiredOn?: string | undefined;
  },
): Promise<HrOutcome> {
  const hiredOn = data.hiredOn ? calendarDate(data.hiredOn) : undefined;
  const loginIds = data.userId === undefined ? [] : [data.userId];
  return run(
    "register_employee",
    locale,
    propertyId,
    loginIds,
    async (scope) => {
      const comp = getComposition();
      if (
        data.userId !== undefined &&
        !(await isActiveMember(scope, data.userId))
      ) {
        throw new HrRefusedError("not_permitted");
      }
      // The currency is the Property's, read here and not taken from the form: a
      // caller that could name one could restate every amount it posted (ADR 0015).
      const workplace = await comp.hr.workplace(scope.userId, propertyId);
      if (!workplace) throw new HrRefusedError("not_permitted");
      const grossPayMinor = toMinorUnits(data.grossPay, workplace.currency);
      if (grossPayMinor === null) throw new HrInputError("grossPay");
      if (data.hiredOn && !hiredOn) throw new HrInputError("dates");

      await comp.hr.registerEmployee(scope.userId, {
        organizationId: scope.organizationId,
        propertyId,
        userId: data.userId,
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email,
        phone: data.phone,
        department: data.department,
        position: data.position,
        contractType: data.contractType,
        grossPayMinor,
        currency: workplace.currency,
        iban: data.iban,
        hiredOn: hiredOn ?? undefined,
      });
    },
  );
}

/**
 * Edits an employee's record. Pay is not here: it is changed from a month on by
 * `changeWageAction`, so an earlier month keeps what it paid (HR-03).
 */
export async function updateEmployeeAction(
  locale: string,
  propertyId: string,
  employeeId: string,
  data: {
    firstName: string;
    lastName: string;
    department: string;
    position: string;
    contractType: ContractType;
    phone?: string | undefined;
    email?: string | undefined;
    /** Left out to keep the IBAN on record. */
    iban?: string | undefined;
    hiredOn: string;
  },
): Promise<HrOutcome> {
  const hiredOn = calendarDate(data.hiredOn);
  return run(
    "update_employee",
    locale,
    propertyId,
    [employeeId],
    async (scope) => {
      if (!hiredOn) throw new HrInputError("dates");
      await getComposition().hr.updateEmployee(scope.userId, {
        organizationId: scope.organizationId,
        employeeId,
        firstName: data.firstName,
        lastName: data.lastName,
        department: data.department,
        position: data.position,
        contractType: data.contractType,
        phone: data.phone,
        email: data.email,
        iban: data.iban,
        hiredOn,
      });
    },
  );
}

/**
 * A new gross pay from a month on. The amount is typed in the currency the
 * employee is paid in, which is read here and never taken from the form
 * (ADR 0015).
 */
export async function changeWageAction(
  locale: string,
  propertyId: string,
  employeeId: string,
  data: { effectiveFrom: string; grossPay: string },
): Promise<HrOutcome> {
  return run("change_wage", locale, propertyId, [employeeId], async (scope) => {
    const comp = getComposition();
    const employees = await comp.hr.employees(
      scope.userId,
      scope.organizationId,
    );
    const employee = employees.find((candidate) => candidate.id === employeeId);
    if (!employee) throw new HrRefusedError("not_permitted");
    const grossPayMinor = toMinorUnits(data.grossPay, employee.currency);
    if (grossPayMinor === null) throw new HrInputError("grossPay");
    await comp.hr.changeWage(scope.userId, {
      organizationId: scope.organizationId,
      employeeId,
      effectiveFrom: data.effectiveFrom,
      grossPayMinor,
    });
  });
}

export async function terminateEmployeeAction(
  locale: string,
  propertyId: string,
  employeeId: string,
  terminatedOn: string,
): Promise<HrOutcome> {
  const day = calendarDate(terminatedOn);
  return run(
    "terminate_employee",
    locale,
    propertyId,
    [employeeId],
    async (scope) => {
      if (!day) throw new HrInputError("terminatedOn");
      await getComposition().hr.terminateEmployee(scope.userId, {
        organizationId: scope.organizationId,
        employeeId,
        terminatedOn: day,
      });
    },
  );
}

export async function assignShiftAction(
  locale: string,
  propertyId: string,
  data: { employeeId: string; date: string; shiftType: ShiftType },
): Promise<HrOutcome> {
  const day = calendarDate(data.date);
  return run(
    "assign_shift",
    locale,
    propertyId,
    [data.employeeId],
    async (scope) => {
      if (!day) throw new HrInputError("dates");
      await getComposition().hr.assignShift(scope.userId, {
        organizationId: scope.organizationId,
        propertyId,
        employeeId: data.employeeId,
        date: day,
        shiftType: data.shiftType,
      });
    },
  );
}

export async function submitLeaveRequestAction(
  locale: string,
  propertyId: string,
  data: {
    employeeId: string;
    leaveType: LeaveType;
    startsOn: string;
    endsOn: string;
    notes?: string | undefined;
  },
): Promise<HrOutcome> {
  const startsOn = calendarDate(data.startsOn);
  const endsOn = calendarDate(data.endsOn);
  return run(
    "submit_leave",
    locale,
    propertyId,
    [data.employeeId],
    async (scope) => {
      if (!startsOn || !endsOn) throw new HrInputError("dates");
      await getComposition().hr.submitLeaveRequest(scope.userId, {
        organizationId: scope.organizationId,
        employeeId: data.employeeId,
        leaveType: data.leaveType,
        startsOn,
        endsOn,
        notes: data.notes,
      });
    },
  );
}

export async function decideLeaveAction(
  locale: string,
  propertyId: string,
  leaveId: string,
  approved: boolean,
): Promise<HrOutcome> {
  return run("decide_leave", locale, propertyId, [leaveId], async (scope) => {
    await getComposition().hr.decideLeave(scope.userId, {
      organizationId: scope.organizationId,
      leaveId,
      approved,
    });
  });
}

/**
 * Approves a period for the whole Organization. Whether the viewer may is the
 * module's and the policies' to say — it takes reach to every Property, not
 * to the one this page was opened from (HR-S1-24) — so this does not narrow
 * it by the Property in the address.
 */
export async function approvePayrollAction(
  locale: string,
  propertyId: string,
  period: string,
  currency?: string,
): Promise<HrOutcome> {
  return run("approve_payroll", locale, propertyId, [], async (scope) => {
    await getComposition().hr.approvePayroll(scope.userId, {
      organizationId: scope.organizationId,
      period,
      currency,
    });
  });
}

/** Undoes an approved run by a mirror run, with the reason in the audit trail (ADR 0079). */
export async function reversePayrollAction(
  locale: string,
  propertyId: string,
  runId: string,
  reason: string,
): Promise<HrOutcome> {
  return run("reverse_payroll", locale, propertyId, [runId], async (scope) => {
    await getComposition().hr.reversePayroll(scope.userId, {
      organizationId: scope.organizationId,
      runId,
      reason,
    });
  });
}

/** Pays a period again after its run was reversed. */
export async function adjustPayrollAction(
  locale: string,
  propertyId: string,
  period: string,
  currency: string,
): Promise<HrOutcome> {
  return run("adjust_payroll", locale, propertyId, [], async (scope) => {
    await getComposition().hr.adjustPayroll(scope.userId, {
      organizationId: scope.organizationId,
      period,
      currency,
    });
  });
}

export interface PayoutsInput {
  payslipIds: readonly string[];
  status: PayoutStatus;
  paymentMethod: PaymentMethod;
  /** One per press of the button: a retry with it records nothing twice. */
  attemptKey: string;
  bankReference?: string | undefined;
  batchReference?: string | undefined;
  failureReason?: string | undefined;
}

/**
 * Records what happened to each payslip of a run. Each is its own attempt under
 * `<attemptKey>:<payslipId>`, so a half-finished batch that is pressed again
 * records the rest and none twice.
 */
export async function recordPayoutsAction(
  locale: string,
  propertyId: string,
  data: PayoutsInput,
): Promise<HrOutcome> {
  if (data.payslipIds.length === 0 || data.payslipIds.length > 500) {
    return { status: "invalid", field: "request" };
  }
  return run(
    "record_payouts",
    locale,
    propertyId,
    data.payslipIds,
    async (scope) => {
      for (const payslipId of data.payslipIds) {
        await getComposition().hr.recordPayout(scope.userId, {
          organizationId: scope.organizationId,
          payslipId,
          status: data.status,
          paymentMethod: data.paymentMethod,
          idempotencyKey: `${data.attemptKey}:${payslipId}`,
          bankReference: data.bankReference,
          batchReference: data.batchReference,
          failureReason: data.failureReason,
          paidAt: data.status === "paid" ? new Date() : null,
        });
      }
    },
  );
}

/** A file the browser saves: its name, its text and what was left out of it. */
export interface HrExportFile {
  filename: string;
  mimeType: string;
  content: string;
  /** Payslips in the file. */
  included: number;
  skipped: readonly { employeeName: string; reason: BankExportSkip }[];
}

export type HrExportOutcome =
  Failed | { status: "exported"; file: HrExportFile };

function exported(
  outcome: Failed | { status: "done"; data: HrExportFile },
): HrExportOutcome {
  return outcome.status === "done"
    ? { status: "exported", file: outcome.data }
    : outcome;
}

/** The transfers of an approved run, as the file a bank takes. */
export async function exportBankTransferAction(
  locale: string,
  propertyId: string,
  runId: string,
): Promise<HrExportOutcome> {
  return exported(
    await runWithData(
      "export_bank_transfer",
      locale,
      propertyId,
      [runId],
      async (scope): Promise<HrExportFile> => {
        const file = await getComposition().hr.bankTransferExport(
          scope.userId,
          scope.organizationId,
          runId,
        );
        return {
          filename: `payroll-${file.period}-${file.currency}-bank-transfer.csv`,
          mimeType: "text/csv;charset=utf-8",
          content: file.csv,
          included: file.included,
          skipped: file.skipped,
        };
      },
    ),
  );
}

/** What an approved run withheld, per person, for the filing. */
export async function exportStatutoryAction(
  locale: string,
  propertyId: string,
  runId: string,
  format: "csv" | "json",
): Promise<HrExportOutcome> {
  return exported(
    await runWithData(
      "export_statutory",
      locale,
      propertyId,
      [runId],
      async (scope): Promise<HrExportFile> => {
        const summary = await getComposition().hr.statutorySummary(
          scope.userId,
          scope.organizationId,
          runId,
        );
        const stem = `payroll-${summary.period}-${summary.currency}-statutory`;
        return format === "csv"
          ? {
              filename: `${stem}.csv`,
              mimeType: "text/csv;charset=utf-8",
              content: statutoryCsv(summary),
              included: summary.rows.length,
              skipped: [],
            }
          : {
              filename: `${stem}.json`,
              mimeType: "application/json;charset=utf-8",
              content: `${JSON.stringify(summary, null, 2)}\n`,
              included: summary.rows.length,
              skipped: [],
            };
      },
    ),
  );
}

export interface ReviseRuleInput {
  ruleId: string;
  /** `YYYY-MM-DD`. */
  effectiveFrom: string;
  ratePpm?: number | null | undefined;
  ceilingMinor?: number | null | undefined;
  flatMinor?: number | null | undefined;
  brackets?:
    readonly { upToMinor: number | null; ratePpm: number }[] | undefined;
}

/** Replaces a deduction rule from a day; the old one is closed, never rewritten. */
export async function reviseDeductionRuleAction(
  locale: string,
  propertyId: string,
  data: ReviseRuleInput,
): Promise<HrOutcome> {
  return run(
    "revise_deduction_rule",
    locale,
    propertyId,
    [data.ruleId],
    async (scope) => {
      await getComposition().hr.reviseDeductionRule(scope.userId, {
        organizationId: scope.organizationId,
        ...data,
      });
    },
  );
}

export async function clockInAction(
  locale: string,
  propertyId: string,
): Promise<HrOutcome> {
  return run("clock_in", locale, propertyId, [], async (scope) => {
    await getComposition().hr.clockIn(scope.userId, scope.organizationId);
  });
}

export async function clockOutAction(
  locale: string,
  propertyId: string,
  breakMinutes: number,
  note: string,
): Promise<HrOutcome> {
  return run("clock_out", locale, propertyId, [], async (scope) => {
    await getComposition().hr.clockOut(scope.userId, breakMinutes, note);
  });
}

export async function approveTimeEntryAction(
  locale: string,
  propertyId: string,
  entryId: string,
): Promise<HrOutcome> {
  return run(
    "approve_time_entry",
    locale,
    propertyId,
    [entryId],
    async (scope) => {
      await getComposition().hr.approveTimeEntry(
        scope.userId,
        scope.organizationId,
        entryId,
      );
    },
  );
}

/** The hours a manager types, as days and times on the Property's own clock. */
export interface TimeEntryForm {
  startDay: string;
  startTime: string;
  endDay: string;
  endTime: string;
  breakMinutes: number;
  note: string;
}

/**
 * The instants a form's days and times mean at this Property. They are read
 * on its clock, not the server's or the browser's, and one that is not a time
 * is `dates`, which is what the person typed wrong.
 */
async function hoursOf(
  scope: Scope,
  propertyId: string,
  form: TimeEntryForm,
): Promise<{ clockInAt: Date; clockOutAt: Date }> {
  const workplace = await getComposition().hr.workplace(
    scope.userId,
    propertyId,
  );
  if (!workplace) throw new HrRefusedError("not_permitted");
  const clockInAt = instantAt(
    form.startDay,
    form.startTime,
    workplace.timeZone,
  );
  const clockOutAt = instantAt(form.endDay, form.endTime, workplace.timeZone);
  if (!clockInAt || !clockOutAt) throw new HrInputError("dates");
  return { clockInAt, clockOutAt };
}

/** A manager records hours somebody did not clock (HP-DEF-02). */
export async function recordTimeEntryAction(
  locale: string,
  propertyId: string,
  employeeId: string,
  form: TimeEntryForm,
): Promise<HrOutcome> {
  return run(
    "record_time_entry",
    locale,
    propertyId,
    [employeeId],
    async (scope) => {
      const { clockInAt, clockOutAt } = await hoursOf(scope, propertyId, form);
      await getComposition().hr.recordTimeEntry(
        scope.userId,
        scope.organizationId,
        {
          employeeId,
          clockInAt,
          clockOutAt,
          breakMinutes: form.breakMinutes,
          note: form.note,
        },
      );
    },
  );
}

/**
 * A manager corrects when an entry ended, its break and its note. The start
 * day and time come back with the form only so the end can be read as a day
 * and a time on the same clock; the entry's start never changes (HP-S1-35).
 */
export async function correctTimeEntryAction(
  locale: string,
  propertyId: string,
  entryId: string,
  form: TimeEntryForm,
): Promise<HrOutcome> {
  return run(
    "correct_time_entry",
    locale,
    propertyId,
    [entryId],
    async (scope) => {
      const { clockOutAt } = await hoursOf(scope, propertyId, form);
      await getComposition().hr.correctTimeEntry(
        scope.userId,
        scope.organizationId,
        entryId,
        { clockOutAt, breakMinutes: form.breakMinutes, note: form.note },
      );
    },
  );
}
