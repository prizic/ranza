import type { DeductionCode } from "./deductions";

export type ContractType =
  "full_time" | "part_time" | "seasonal" | "fixed_term";
/**
 * An employee is employed or is not. Being away is not a status: it is an
 * approved leave request covering a day, and a person on leave is paid and on
 * the rota like anyone else (HR-S1-31).
 */
export type EmploymentStatus = "active" | "terminated";
export type ShiftType = "morning" | "evening" | "day" | "off";
export type LeaveType =
  "annual" | "sick" | "unpaid" | "emergency" | "maternity";
export type LeaveStatus = "pending" | "approved" | "rejected";
/**
 * A run is opened as a draft and approved once. There is no `paid`: paying is
 * a movement of money this module does not make (HR-DEF-01).
 */
export type PayrollStatus = "draft" | "approved";
/**
 * A regular run is the month's. A reversal mirrors one approved run with every
 * amount negated; an adjustment pays a period again after its run was reversed
 * (ADR 0079).
 */
export type PayrollRunKind = "regular" | "reversal" | "adjustment";
export type PayoutStatus = "pending" | "paid" | "failed";
export type PaymentMethod = "bank_transfer" | "cash" | "check";

/**
 * Every amount is a whole number of minor units of a currency (ADR 0015); how
 * many make a major unit is read from Intl when it is shown.
 */
export interface EmployeeRecord {
  readonly id: string;
  readonly organizationId: string;
  readonly propertyId: string | null;
  readonly userId: string | null;
  readonly firstName: string;
  readonly lastName: string;
  readonly fullName: string;
  readonly email: string | null;
  readonly phone: string | null;
  readonly department: string;
  readonly position: string;
  readonly contractType: ContractType;
  readonly hiredOn: Date;
  /** The wage in force this month: the newest dated change, else the first. */
  readonly grossPayMinor: number;
  /** Every dated change, oldest first, so a raise still to come is visible. */
  readonly wageChanges: readonly WageChange[];
  readonly currency: string;
  readonly status: EmploymentStatus;
  readonly terminatedOn: Date | null;
  readonly bankName: string | null;
  /** Masked on the server. The whole number is never returned (HR-S1-30). */
  readonly ibanMasked: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** A wage that takes effect from the first day of a month (HR-03). */
export interface WageChange {
  /** `YYYY-MM`. */
  readonly effectiveFrom: string;
  readonly grossPayMinor: number;
}

export interface ShiftRecord {
  readonly id: string;
  readonly organizationId: string;
  readonly propertyId: string;
  readonly employeeId: string;
  readonly employeeName?: string;
  readonly date: Date;
  readonly shiftType: ShiftType;
  readonly startTime: string;
  readonly endTime: string;
  readonly notes: string | null;
}

export interface LeaveRequestRecord {
  readonly id: string;
  readonly organizationId: string;
  readonly employeeId: string;
  readonly employeeName: string;
  readonly employeeDepartment: string;
  readonly employeePosition: string;
  /** A terminated employee's request cannot be decided. */
  readonly employeeTerminated: boolean;
  readonly leaveType: LeaveType;
  readonly startsOn: Date;
  readonly endsOn: Date;
  readonly status: LeaveStatus;
  readonly notes: string | null;
  readonly clash: boolean;
}

/** One line of a payslip's breakdown, as it was computed (ADR 0079). */
export interface PayslipLine {
  readonly ruleId: string;
  readonly code: DeductionCode;
  readonly label: string;
  readonly isEmployerCost: boolean;
  readonly baseMinor: number;
  readonly ratePpm: number | null;
  readonly amountMinor: number;
}

/** The latest state of paying one payslip; null when nobody has tried. */
export interface PayslipPayout {
  readonly status: PayoutStatus;
  readonly paymentMethod: PaymentMethod;
  readonly bankReference: string | null;
  readonly paidAt: Date | null;
  readonly failureReason: string | null;
}

export interface PayslipRecord {
  readonly id: string;
  readonly employeeId: string;
  readonly employeeName: string;
  readonly department: string;
  readonly position: string;
  /** The gross EARNED in the period, after proration and unpaid leave. */
  readonly grossPayMinor: number;
  readonly socialSecurityDeductionMinor: number;
  readonly taxDeductionMinor: number;
  readonly stampDutyMinor: number;
  readonly netPayMinor: number;
  readonly ibanMasked: string | null;
  /** The wage for a whole month; null on a payslip from before proration. */
  readonly fullGrossMinor: number | null;
  readonly calendarDays: number | null;
  readonly employedDays: number | null;
  readonly unpaidLeaveDays: number | null;
  readonly prorationDeductionMinor: number;
  readonly unpaidLeaveDeductionMinor: number;
  readonly employerCostMinor: number;
  /** Empty on a payslip from before deductions were rules. */
  readonly lines: readonly PayslipLine[];
  readonly isReversal: boolean;
  /** Null when the reader may not read payouts, or nobody has tried. */
  readonly payout: PayslipPayout | null;
}

/** Why a period that is still a draft cannot be approved as it stands. */
export type PayrollBlocker =
  | "no_employees"
  /** The Organization has no deduction rule for this currency on the period's last day. */
  | "no_deduction_rules"
  /** The period is still running: a run is locked once approved (HR-S1-45). */
  | "period_not_ended";

/** One currency of a period, as the screen's selector lists it. */
export interface PayrollCurrencyState {
  readonly currency: string;
  readonly status: PayrollStatus;
  readonly employeeCount: number;
}

/** A reversal or an adjustment of the period's run in one currency. */
export interface PayrollCorrection {
  readonly id: string;
  readonly kind: Exclude<PayrollRunKind, "regular">;
  readonly status: PayrollStatus;
  readonly totalGrossMinor: number;
  readonly totalNetMinor: number;
  readonly approvedAt: Date | null;
  /** Why it was reversed; null on an adjustment. */
  readonly reason: string | null;
  /** The run it reverses or revises. */
  readonly sourceRunId: string;
}

export interface PayrollPeriodSummary {
  readonly period: string;
  readonly status: PayrollStatus;
  /** Null only for a draft nobody can be paid in: no employees in the period. */
  readonly currency: string | null;
  /** The id of the approved run; null for a draft. */
  readonly runId: string | null;
  /** A regular run, or the reversal or adjustment that is being read. */
  readonly kind: PayrollRunKind;
  readonly totalGrossMinor: number;
  readonly totalNetMinor: number;
  /** What the employer pays on top of the gross. */
  readonly totalEmployerCostMinor: number;
  readonly approvedAt: Date | null;
  readonly payslips: readonly PayslipRecord[];
  readonly blocker: PayrollBlocker | null;
  /** Every currency the period has employees or a run in. */
  readonly currencies: readonly PayrollCurrencyState[];
  /** Reversals and adjustments of this currency's run, oldest first. */
  readonly corrections: readonly PayrollCorrection[];
  /** Whether this run has been reversed, and so is not paid. */
  readonly reversed: boolean;
  /** Time entries of the period nobody has approved yet. */
  readonly unapprovedTimeEntries: number;
}

export interface RegisterEmployeeInput {
  readonly organizationId: string;
  readonly propertyId?: string | null | undefined;
  readonly userId?: string | null | undefined;
  readonly firstName: string;
  readonly lastName: string;
  readonly email?: string | null | undefined;
  readonly phone?: string | null | undefined;
  readonly department: string;
  readonly position: string;
  readonly contractType?: ContractType | undefined;
  readonly hiredOn?: Date | undefined;
  readonly grossPayMinor: number;
  readonly currency: string;
  readonly bankName?: string | null | undefined;
  readonly iban?: string | null | undefined;
}

/** What editing an employee's record changes. Pay is not here: it is dated. */
export interface UpdateEmployeeInput {
  readonly organizationId: string;
  readonly employeeId: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly department: string;
  readonly position: string;
  readonly contractType: ContractType;
  readonly phone?: string | null | undefined;
  readonly email?: string | null | undefined;
  /** Left out to keep the one on record; a new one replaces it. */
  readonly iban?: string | null | undefined;
  readonly hiredOn: Date;
}

export interface ChangeWageInput {
  readonly organizationId: string;
  readonly employeeId: string;
  /** `YYYY-MM`: the month the new pay starts. */
  readonly effectiveFrom: string;
  readonly grossPayMinor: number;
}

export interface TerminateEmployeeInput {
  readonly organizationId: string;
  readonly employeeId: string;
  /** The last day of employment; not before the day they were hired. */
  readonly terminatedOn: Date;
}

export interface AssignShiftInput {
  readonly organizationId: string;
  readonly propertyId: string;
  readonly employeeId: string;
  readonly date: Date;
  readonly shiftType: ShiftType;
  readonly startTime?: string | undefined;
  readonly endTime?: string | undefined;
  readonly notes?: string | null | undefined;
}

export interface SubmitLeaveRequestInput {
  readonly organizationId: string;
  readonly employeeId: string;
  readonly leaveType: LeaveType;
  readonly startsOn: Date;
  readonly endsOn: Date;
  readonly notes?: string | null | undefined;
}

export interface DecideLeaveInput {
  readonly organizationId: string;
  readonly leaveId: string;
  readonly approved: boolean;
}

export interface ApprovePayrollInput {
  readonly organizationId: string;
  /** `YYYY-MM`. */
  readonly period: string;
  /**
   * The currency of the run. Left out, it is the only one the period has;
   * a period with employees in several names the one it means.
   */
  readonly currency?: string | undefined;
}

export interface ReversePayrollInput {
  readonly organizationId: string;
  readonly runId: string;
  /** Why, in the words of the person reversing it; three to 500 characters. */
  readonly reason: string;
}

/** Pays a period again, after its run was reversed. */
export interface AdjustPayrollInput {
  readonly organizationId: string;
  readonly period: string;
  readonly currency: string;
}

export interface DeductionRuleRecord {
  readonly id: string;
  readonly countryCode: string;
  readonly currency: string;
  readonly effectiveFrom: string;
  readonly effectiveTo: string | null;
  readonly code: DeductionCode;
  readonly label: string;
  readonly ruleType: "percentage_ppm" | "progressive_brackets" | "flat_minor";
  readonly ratePpm: number | null;
  readonly brackets:
    readonly { upToMinor: number | null; ratePpm: number }[] | null;
  readonly flatMinor: number | null;
  readonly ceilingMinor: number | null;
  readonly base: "gross" | "taxable";
  readonly reducesTaxableBase: boolean;
  readonly isEmployerCost: boolean;
  readonly isActive: boolean;
}

/** A rule as it is revised: a new rate from a date, closing the one in force. */
export interface ReviseDeductionRuleInput {
  readonly organizationId: string;
  /** The rule being replaced. */
  readonly ruleId: string;
  /** `YYYY-MM-DD`: the first day the new figures apply. */
  readonly effectiveFrom: string;
  readonly ratePpm?: number | null | undefined;
  readonly brackets?:
    readonly { upToMinor: number | null; ratePpm: number }[] | null | undefined;
  readonly flatMinor?: number | null | undefined;
  readonly ceilingMinor?: number | null | undefined;
  readonly label?: string | undefined;
}

export interface RecordPayoutInput {
  readonly organizationId: string;
  readonly payslipId: string;
  readonly status: PayoutStatus;
  readonly paymentMethod: PaymentMethod;
  /** One per attempt: retrying with it is the same attempt. */
  readonly idempotencyKey: string;
  readonly bankReference?: string | null | undefined;
  readonly paidAt?: Date | null | undefined;
  readonly failureReason?: string | null | undefined;
  readonly batchReference?: string | null | undefined;
}

export interface TimeEntryRecord {
  readonly id: string;
  readonly propertyId: string;
  readonly employeeId: string;
  readonly employeeName: string;
  readonly clockInAt: Date;
  readonly clockOutAt: Date | null;
  readonly breakMinutes: number;
  readonly source: "self" | "manager";
  readonly approvedAt: Date | null;
  readonly note: string | null;
  /** Whether the reader is the person whose hours these are. */
  readonly isOwn: boolean;
  /** Worked minutes less the break; null while the entry is open. */
  readonly workedMinutes: number | null;
}

/** The acting person's own clock: whether it is running, and what it recorded lately. */
export interface MyTimeClock {
  readonly open: TimeEntryRecord | null;
  readonly recent: readonly TimeEntryRecord[];
}

/** One approved payroll run as a file: gross, deductions and net per person. */
export interface StatutorySummary {
  readonly organizationId: string;
  readonly runId: string;
  readonly period: string;
  readonly currency: string;
  readonly runKind: PayrollRunKind;
  readonly rows: readonly StatutorySummaryRow[];
  readonly totals: StatutorySummaryTotals;
}

export interface StatutorySummaryTotals {
  readonly grossMinor: number;
  readonly socialSecurityEmployeeMinor: number;
  readonly unemploymentEmployeeMinor: number;
  readonly incomeTaxMinor: number;
  readonly stampTaxMinor: number;
  readonly netMinor: number;
  readonly socialSecurityEmployerMinor: number;
  readonly unemploymentEmployerMinor: number;
  readonly employerCostMinor: number;
}

export interface StatutorySummaryRow extends StatutorySummaryTotals {
  readonly employeeName: string;
  readonly department: string;
  readonly position: string;
}

export const HR_CAPABILITY = {
  moduleKey: "human_resources",
  capabilityKey: "staff_administration",
} as const;
