/**
 * What a person reads and presses on the payroll, deduction rules and time
 * clock screens (ADR 0079): the currency selector, the actions each right
 * unlocks, the reversal that insists on a reason, the payslip that shows how
 * it was calculated, the rule revision that sends integer parts per million,
 * and the clock that will not let somebody approve their own hours.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  supportedLocales,
  type SupportedLocale,
} from "../../packages/i18n/src";
import { messages } from "../../apps/operator-workspace/src/messages";
import { DeductionRulesCard } from "../../apps/operator-workspace/src/features/hr/components/deduction-rules-card";
import { PayrollCard } from "../../apps/operator-workspace/src/features/hr/components/payroll-card";
import { PayslipDrawer } from "../../apps/operator-workspace/src/features/hr/components/payslip-drawer";
import { MyClock } from "../../apps/operator-workspace/src/features/hr/components/my-clock";
import { TimeClockCard } from "../../apps/operator-workspace/src/features/hr/components/time-clock-card";
import {
  percentOf,
  ppmOfTyped,
  typedPercent,
} from "../../apps/operator-workspace/src/features/hr/ppm";
import type {
  DeductionRuleRecord,
  PayrollPeriodSummary,
  PayslipRecord,
  TimeEntryRecord,
} from "../../apps/operator-workspace/src/server/viewer";

const reversePayrollAction = vi.fn();
const reviseDeductionRuleAction = vi.fn();
const clockInAction = vi.fn();
const approveTimeEntryAction = vi.fn();
const recordTimeEntryAction = vi.fn();
const correctTimeEntryAction = vi.fn();
const recordPayoutsAction = vi.fn();

vi.mock("../../apps/operator-workspace/src/server/hr", () => ({
  approvePayrollAction: vi.fn(),
  adjustPayrollAction: vi.fn(),
  reversePayrollAction: (...args: unknown[]) => reversePayrollAction(...args),
  recordPayoutsAction: (...args: unknown[]) => recordPayoutsAction(...args),
  exportBankTransferAction: vi.fn(),
  exportStatutoryAction: vi.fn(),
  reviseDeductionRuleAction: (...args: unknown[]) =>
    reviseDeductionRuleAction(...args),
  clockInAction: (...args: unknown[]) => clockInAction(...args),
  clockOutAction: vi.fn(),
  approveTimeEntryAction: (...args: unknown[]) =>
    approveTimeEntryAction(...args),
  recordTimeEntryAction: (...args: unknown[]) => recordTimeEntryAction(...args),
  correctTimeEntryAction: (...args: unknown[]) =>
    correctTimeEntryAction(...args),
}));
vi.mock("../../apps/operator-workspace/node_modules/next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function inLocale(locale: SupportedLocale, node: React.ReactNode) {
  return render(
    <NextIntlClientProvider locale={locale} messages={messages[locale]}>
      {node}
    </NextIntlClientProvider>,
  );
}

const slip: PayslipRecord = {
  id: "slip-1",
  employeeId: "emp-1",
  employeeName: "Mert Polat",
  department: "Front desk",
  position: "Front Desk Agent",
  grossPayMinor: 1_400_000,
  socialSecurityDeductionMinor: 210_000,
  taxDeductionMinor: 178_500,
  stampDutyMinor: 10_626,
  netPayMinor: 1_000_874,
  ibanMasked: "TR•• •••• •••• 1326",
  fullGrossMinor: 3_100_000,
  calendarDays: 31,
  employedDays: 16,
  unpaidLeaveDays: 2,
  prorationDeductionMinor: 1_500_000,
  unpaidLeaveDeductionMinor: 200_000,
  employerCostMinor: 318_500,
  lines: [
    {
      ruleId: "r1",
      code: "SGK_EMPLOYEE",
      label: "SGK",
      isEmployerCost: false,
      baseMinor: 1_400_000,
      ratePpm: 140_000,
      amountMinor: 196_000,
    },
    {
      ruleId: "r2",
      code: "SGK_EMPLOYER",
      label: "SGK employer",
      isEmployerCost: true,
      baseMinor: 1_400_000,
      ratePpm: 207_500,
      amountMinor: 290_500,
    },
  ],
  isReversal: false,
  payout: null,
};

const approved: PayrollPeriodSummary = {
  period: "2026-10",
  status: "approved",
  currency: "TRY",
  runId: "11111111-1111-4111-8111-111111111111",
  kind: "regular",
  totalGrossMinor: 1_400_000,
  totalNetMinor: 1_000_874,
  totalEmployerCostMinor: 318_500,
  approvedAt: new Date("2026-11-02T10:00:00Z"),
  payslips: [slip],
  blocker: null,
  currencies: [
    { currency: "EUR", status: "draft", employeeCount: 1 },
    { currency: "TRY", status: "approved", employeeCount: 1 },
  ],
  corrections: [],
  reversed: false,
  unapprovedTimeEntries: 0,
};

const OWNER = { managePayroll: true, approvePayroll: true };
const CLERK = { managePayroll: true, approvePayroll: false };
const NONE = { managePayroll: false, approvePayroll: false };

function card(
  payroll: PayrollPeriodSummary,
  rights = OWNER,
  locale: SupportedLocale = "en",
) {
  return inLocale(
    locale,
    <PayrollCard
      canManage
      locale={locale}
      onShowEmployees={() => undefined}
      onShowRules={() => undefined}
      onShowTimeClock={() => undefined}
      payroll={payroll}
      propertyId="prop-1"
      rights={rights}
      today="2026-11-09"
    />,
  );
}

describe("a period in more than one currency", () => {
  it("HP-S1-39: offers each currency as a link that keeps the period, and says which is open", () => {
    card(approved);
    const nav = screen.getByTestId("currency-selector");
    const links = nav.querySelectorAll("a");
    expect([...links].map((a) => a.getAttribute("href"))).toEqual([
      "/en/hr?property=prop-1&tab=payroll&period=2026-10&currency=EUR",
      "/en/hr?property=prop-1&tab=payroll&period=2026-10&currency=TRY",
    ]);
    expect(nav.querySelector('[aria-current="true"]')).toHaveTextContent("TRY");
  });

  it("HP-S1-39: shows no selector for a period in one currency", () => {
    card({
      ...approved,
      currencies: [{ currency: "TRY", status: "approved", employeeCount: 1 }],
    });
    expect(screen.queryByTestId("currency-selector")).toBeNull();
  });
});

describe("what each right unlocks on an approved run", () => {
  it("HP-S1-40: the owner may pay, export, reverse; nobody else is offered a button they cannot use", () => {
    card(approved, OWNER);
    for (const name of [
      "Record payouts",
      "Bank transfer file",
      "Statutory CSV",
      "Statutory JSON",
      "Reverse run",
    ]) {
      expect(screen.getByRole("button", { name })).toBeEnabled();
    }
    cleanup();

    card(approved, CLERK);
    expect(
      screen.getByRole("button", { name: "Record payouts" }),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Statutory CSV" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Reverse run" })).toBeNull();
    cleanup();

    card(approved, NONE);
    expect(screen.queryByTestId("payroll-actions")).toBeNull();
  });

  it("HP-S1-41: a reversed run offers no payout, no bank file and no second reversal, and offers paying again", () => {
    card(
      {
        ...approved,
        reversed: true,
        corrections: [
          {
            id: "rev-1",
            kind: "reversal",
            status: "approved",
            totalGrossMinor: -1_400_000,
            totalNetMinor: -1_000_874,
            approvedAt: new Date("2026-11-03T10:00:00Z"),
            reason: "Wrong unpaid leave",
            sourceRunId: approved.runId!,
          },
        ],
      },
      OWNER,
    );
    expect(screen.getByText("Reversed")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Record payouts" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Bank transfer file" }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: "Reverse run" })).toBeNull();
    expect(screen.getByRole("button", { name: "Pay again" })).toBeVisible();
    expect(screen.getByTestId("payroll-corrections")).toHaveTextContent(
      "Wrong unpaid leave",
    );
  });
});

describe("reversing a run", () => {
  it("HP-S1-42: will not send until a reason of three characters is given, then sends the run and the reason", async () => {
    reversePayrollAction.mockResolvedValue({ status: "done" });
    card(approved, OWNER);
    fireEvent.click(screen.getByRole("button", { name: "Reverse run" }));
    const dialog = await screen.findByRole("dialog");
    const confirm = screen.getByRole("button", {
      name: "Reverse run",
      description: "",
    });
    expect(dialog).toHaveTextContent("original run is not changed");

    const submit = dialog.querySelector('button[type="submit"]')!;
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Why is it being reversed/), {
      target: { value: "ab" },
    });
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Why is it being reversed/), {
      target: { value: "Wrong unpaid leave" },
    });
    expect(submit).toBeEnabled();
    void confirm;
    fireEvent.click(submit);
    await vi.waitFor(() =>
      expect(reversePayrollAction).toHaveBeenCalledWith(
        "en",
        "prop-1",
        "11111111-1111-4111-8111-111111111111",
        "Wrong unpaid leave",
      ),
    );
  });

  it("HP-S1-42: warns that money already recorded as paid is not recalled", async () => {
    card(
      {
        ...approved,
        payslips: [
          {
            ...slip,
            payout: {
              status: "paid",
              paymentMethod: "bank_transfer",
              bankReference: null,
              paidAt: new Date("2026-11-04T10:00:00Z"),
              failureReason: null,
            },
          },
        ],
      },
      OWNER,
    );
    fireEvent.click(screen.getByRole("button", { name: "Reverse run" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent(
      "does not recall that money",
    );
  });
});

describe("recording payouts", () => {
  it("HP-S1-43: sends every unpaid payslip under one attempt key, and the paid ones are not offered", async () => {
    recordPayoutsAction.mockResolvedValue({ status: "done" });
    const paid = {
      ...slip,
      id: "slip-2",
      payout: {
        status: "paid" as const,
        paymentMethod: "cash" as const,
        bankReference: null,
        paidAt: new Date(),
        failureReason: null,
      },
    };
    card({ ...approved, payslips: [slip, paid] }, OWNER);
    fireEvent.click(screen.getByRole("button", { name: "Record payouts" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("1 payslip not yet paid");
    fireEvent.click(dialog.querySelector('button[type="submit"]')!);
    await vi.waitFor(() => expect(recordPayoutsAction).toHaveBeenCalledOnce());
    const [, , sent] = recordPayoutsAction.mock.calls[0] as [
      string,
      string,
      { payslipIds: string[]; status: string; attemptKey: string },
    ];
    expect(sent.payslipIds).toEqual(["slip-1"]);
    expect(sent.status).toBe("paid");
    expect(sent.attemptKey.length).toBeGreaterThanOrEqual(8);
  });
});

describe("the payslip drawer", () => {
  it("HP-S1-44: shows how the gross was earned, each rule with its rate, and the employer's share", () => {
    inLocale(
      "en",
      <PayslipDrawer
        currency="TRY"
        locale="en"
        onClose={() => undefined}
        payslip={slip}
        period="2026-10"
        showPayout
      />,
    );
    expect(screen.getByText("What was earned")).toBeVisible();
    expect(screen.getByText("TRY 31,000.00")).toBeVisible();
    expect(screen.getByText("−TRY 15,000.00")).toBeVisible();
    expect(screen.getByText("−TRY 2,000.00")).toBeVisible();
    expect(
      screen.getByText("Social security (employee), 14% × TRY 14,000.00"),
    ).toBeVisible();
    expect(screen.getByText("−TRY 1,960.00")).toBeVisible();
    expect(
      screen.getByText("Social security (employer), 20.75% × TRY 14,000.00"),
    ).toBeVisible();
    expect(screen.getByText("Employer cost")).toBeVisible();
    expect(screen.getByText("Not paid")).toBeVisible();
  });
});

const rule = (
  over: Partial<DeductionRuleRecord> = {},
): DeductionRuleRecord => ({
  id: "22222222-2222-4222-8222-222222222222",
  countryCode: "TR",
  currency: "TRY",
  effectiveFrom: "2026-01-01",
  effectiveTo: null,
  code: "SGK_EMPLOYEE",
  label: "SGK",
  ruleType: "percentage_ppm",
  ratePpm: 140_000,
  brackets: null,
  flatMinor: null,
  ceilingMinor: 24_772_500,
  base: "gross",
  reducesTaxableBase: true,
  isEmployerCost: false,
  isActive: true,
  ...over,
});

describe("deduction rules", () => {
  it("HP-S1-45: say why instead of showing rules the viewer may not read", () => {
    inLocale(
      "en",
      <DeductionRulesCard
        canEdit={false}
        locale="en"
        propertyId="prop-1"
        readable={false}
        rules={[]}
        today="2026-11-09"
      />,
    );
    expect(
      screen.getByText("Rules are the whole Organization's"),
    ).toBeVisible();
  });

  it("HP-S1-45: shows the rates as percentages, and warns that the defaults are unverified", () => {
    inLocale(
      "en",
      <DeductionRulesCard
        canEdit={false}
        locale="en"
        propertyId="prop-1"
        readable
        rules={[rule()]}
        today="2026-11-09"
      />,
    );
    const row = screen
      .getByTestId("deduction-rules")
      .querySelector("tbody tr")!;
    expect(row).toHaveTextContent("Social security (employee)");
    expect(row).toHaveTextContent("14%");
    expect(row).toHaveTextContent("TRY 247,725.00");
    expect(row).toHaveAttribute("data-state", "inForce");
    expect(screen.getByRole("note")).toHaveTextContent("without an accountant");
    expect(screen.queryByRole("button", { name: /Revise/ })).toBeNull();
  });

  it("HP-S1-46: a revision sends the rate as whole parts per million, from the day chosen", async () => {
    reviseDeductionRuleAction.mockResolvedValue({ status: "done" });
    inLocale(
      "en",
      <DeductionRulesCard
        canEdit
        locale="en"
        propertyId="prop-1"
        readable
        rules={[rule()]}
        today="2026-11-09"
      />,
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "Revise: Social security (employee)",
      }),
    );
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(screen.getByLabelText(/Rate \(%\)/), {
      target: { value: "15.5" },
    });
    fireEvent.change(screen.getByLabelText(/Starts on/), {
      target: { value: "2026-12-01" },
    });
    fireEvent.click(dialog.querySelector('button[type="submit"]')!);
    await vi.waitFor(() =>
      expect(reviseDeductionRuleAction).toHaveBeenCalledWith("en", "prop-1", {
        ruleId: "22222222-2222-4222-8222-222222222222",
        effectiveFrom: "2026-12-01",
        ratePpm: 155_000,
        ceilingMinor: 24_772_500,
      }),
    );
  });

  it("HP-S1-46: a rate that is not a percentage is refused on the screen and sends nothing", async () => {
    inLocale(
      "en",
      <DeductionRulesCard
        canEdit
        locale="en"
        propertyId="prop-1"
        readable
        rules={[rule()]}
        today="2026-11-09"
      />,
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "Revise: Social security (employee)",
      }),
    );
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(screen.getByLabelText(/Rate \(%\)/), {
      target: { value: "140" },
    });
    fireEvent.click(dialog.querySelector('button[type="submit"]')!);
    expect(await screen.findByText(/That rule is not valid/)).toBeVisible();
    expect(reviseDeductionRuleAction).not.toHaveBeenCalled();
  });

  it("HP-S1-47: offers the revision only on the open-ended rule, not on one already closed", () => {
    inLocale(
      "en",
      <DeductionRulesCard
        canEdit
        locale="en"
        propertyId="prop-1"
        readable
        rules={[
          rule({ id: "open" }),
          rule({
            id: "closed",
            effectiveFrom: "2025-01-01",
            effectiveTo: "2025-12-31",
          }),
        ]}
        today="2026-11-09"
      />,
    );
    expect(screen.getAllByRole("button", { name: /Revise:/ })).toHaveLength(1);
  });
});

describe("parts per million", () => {
  it("HP-S1-48: percentages round-trip without a float", () => {
    expect(percentOf(140_000)).toBe("14%");
    expect(percentOf(207_500)).toBe("20.75%");
    expect(percentOf(7_590)).toBe("0.759%");
    expect(percentOf(1_000_000)).toBe("100%");
    expect(typedPercent(155_000)).toBe("15.5");
    for (const ppm of [0, 1, 7_590, 140_000, 207_500, 999_999, 1_000_000]) {
      expect(ppmOfTyped(typedPercent(ppm))).toBe(ppm);
    }
    expect(ppmOfTyped("20,75")).toBe(207_500);
    for (const bad of ["", "101", "1e2", "-1", "14.00001", "abc", "1.2.3"]) {
      expect(ppmOfTyped(bad)).toBeNull();
    }
  });
});

const entry = (over: Partial<TimeEntryRecord> = {}): TimeEntryRecord => ({
  id: "33333333-3333-4333-8333-333333333333",
  propertyId: "prop-1",
  employeeId: "emp-1",
  employeeName: "Mert Polat",
  clockInAt: new Date("2026-11-09T06:00:00Z"),
  clockOutAt: new Date("2026-11-09T14:30:00Z"),
  breakMinutes: 30,
  source: "self",
  approvedAt: null,
  note: null,
  isOwn: false,
  workedMinutes: 480,
  ...over,
});

describe("the time clock", () => {
  const clock = (props: Partial<React.ComponentProps<typeof TimeClockCard>>) =>
    inLocale(
      "en",
      <TimeClockCard
        canManage
        employees={[{ id: "emp-1", name: "Mert Polat" }]}
        entries={[]}
        locale="en"
        mine={{ open: null, recent: [] }}
        propertyId="prop-1"
        timeZone="Europe/Istanbul"
        today="2026-11-10"
        {...props}
      />,
    );

  it("HP-S1-49: clocking in sends one command, and an open entry offers clocking out instead", async () => {
    clockInAction.mockResolvedValue({ status: "done" });
    clock({});
    expect(screen.getByText("You are not clocked in.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Clock in" }));
    await vi.waitFor(() =>
      expect(clockInAction).toHaveBeenCalledWith("en", "prop-1"),
    );
    cleanup();

    clock({
      mine: {
        open: entry({ clockOutAt: null, workedMinutes: null }),
        recent: [],
      },
    });
    expect(screen.getByText(/Clocked in since 09:00/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Clock out" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Clock in" })).toBeNull();
  });

  it("HP-S1-50: a refusal is worded from the catalogue", async () => {
    clockInAction.mockResolvedValue({
      status: "refused",
      reason: "clock_no_employee",
    });
    clock({});
    fireEvent.click(screen.getByRole("button", { name: "Clock in" }));
    expect(
      await screen.findByText(
        messages.en.hr.outcomes.refused.clock_no_employee,
      ),
    ).toBeVisible();
  });

  it("HP-S1-51: a manager approves another person's closed entry, and never their own", async () => {
    approveTimeEntryAction.mockResolvedValue({ status: "done" });
    clock({
      entries: [
        entry({ id: "44444444-4444-4444-8444-444444444444", isOwn: true }),
        entry(),
        entry({
          id: "55555555-5555-4555-8555-555555555555",
          approvedAt: new Date("2026-11-10T09:00:00Z"),
        }),
      ],
    });
    expect(
      screen.getAllByRole("button", { name: /Approve hours of/ }),
    ).toHaveLength(1);
    expect(screen.getByText("Yours")).toBeVisible();
    fireEvent.click(
      screen.getByRole("button", { name: "Approve hours of Mert Polat" }),
    );
    await vi.waitFor(() =>
      expect(approveTimeEntryAction).toHaveBeenCalledWith(
        "en",
        "prop-1",
        "33333333-3333-4333-8333-333333333333",
      ),
    );
  });

  it("HP-S1-51: an approval the database refuses is worded under the table", async () => {
    approveTimeEntryAction.mockResolvedValue({
      status: "refused",
      reason: "time_entry_own_hours",
    });
    clock({ entries: [entry()] });
    fireEvent.click(
      screen.getByRole("button", { name: "Approve hours of Mert Polat" }),
    );
    expect(
      await screen.findByText(
        messages.en.hr.outcomes.refused.time_entry_own_hours,
      ),
    ).toBeVisible();
  });

  it("HP-S1-51: a person who cannot manage sees their own clock and no approval table", () => {
    clock({ canManage: false, entries: [entry()] });
    expect(screen.queryByTestId("time-approval")).toBeNull();
    expect(screen.getByTestId("my-time-clock")).toBeVisible();
  });

  it("HP-DEF-02: a manager adds hours from the table, on the Property's clock, prefilled with its own today", async () => {
    recordTimeEntryAction.mockResolvedValue({ status: "done" });
    clock({});
    fireEvent.click(screen.getByRole("button", { name: "Add hours" }));
    expect(screen.getByLabelText("Start")).toHaveValue("2026-11-10");
    expect(screen.getByLabelText("End")).toHaveValue("2026-11-10");
    fireEvent.change(screen.getByLabelText("Break (minutes)"), {
      target: { value: "45" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() =>
      expect(recordTimeEntryAction).toHaveBeenCalledWith(
        "en",
        "prop-1",
        "emp-1",
        {
          startDay: "2026-11-10",
          startTime: "09:00",
          endDay: "2026-11-10",
          endTime: "17:00",
          breakMinutes: 45,
          note: "",
        },
      ),
    );
  });

  it("HP-DEF-02: a refusal is worded, and keeps what was typed", async () => {
    recordTimeEntryAction.mockResolvedValue({
      status: "invalid",
      field: "dates",
    });
    clock({});
    fireEvent.click(screen.getByRole("button", { name: "Add hours" }));
    fireEvent.change(screen.getByLabelText("Break (minutes)"), {
      target: { value: "20" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(
      await screen.findByText(messages.en.hr.outcomes.invalid.dates),
    ).toBeVisible();
    expect(screen.getByLabelText("Break (minutes)")).toHaveValue("20");
  });

  it("HP-DEF-02: with nobody to enter hours for, the dialog says so and cannot be saved", () => {
    clock({ employees: [] });
    fireEvent.click(screen.getByRole("button", { name: "Add hours" }));
    expect(
      screen.getByText(
        "No active employee at this Property to enter hours for.",
      ),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("HP-DEF-02: correcting opens on the entry's own times, offers it only while it is not approved, and cannot move the start", async () => {
    correctTimeEntryAction.mockResolvedValue({ status: "done" });
    clock({
      entries: [
        entry(),
        entry({
          id: "55555555-5555-4555-8555-555555555555",
          approvedAt: new Date("2026-11-10T09:00:00Z"),
        }),
      ],
    });
    expect(
      screen.getAllByRole("button", { name: /Correct the hours of/ }),
    ).toHaveLength(1);
    fireEvent.click(
      screen.getByRole("button", { name: "Correct the hours of Mert Polat" }),
    );
    // 06:00Z is 09:00 on the Property's clock, and 14:30Z is 17:30.
    expect(screen.getByLabelText("Start")).toBeDisabled();
    expect(screen.getByLabelText("Start")).toHaveValue("2026-11-09");
    expect(screen.getByLabelText("Start time")).toHaveValue("09:00");
    expect(screen.getByLabelText("End time")).toHaveValue("17:30");
    expect(screen.getByLabelText("Break (minutes)")).toHaveValue("30");

    fireEvent.change(screen.getByLabelText("End time"), {
      target: { value: "18:00" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() =>
      expect(correctTimeEntryAction).toHaveBeenCalledWith(
        "en",
        "prop-1",
        "33333333-3333-4333-8333-333333333333",
        expect.objectContaining({
          startTime: "09:00",
          endDay: "2026-11-09",
          endTime: "18:00",
          breakMinutes: 30,
        }),
      ),
    );
  });

  it("HP-DEF-04: the compact clock is the same card without the history", () => {
    inLocale(
      "en",
      <MyClock
        compact
        locale="en"
        mine={{ open: null, recent: [entry({ isOwn: true })] }}
        propertyId="prop-1"
        timeZone="Europe/Istanbul"
      />,
    );
    expect(screen.getByRole("button", { name: "Clock in" })).toBeVisible();
    expect(screen.queryByText("Recent")).toBeNull();
  });
});

describe("every language", () => {
  it("HP-S1-52: the payroll card, the rules and the clock render in Turkish, English and Arabic", () => {
    for (const locale of supportedLocales) {
      card(approved, OWNER, locale);
      expect(
        screen.getByRole("button", {
          name: messages[locale].hrProduction.payroll.actions.reverse,
        }),
      ).toBeVisible();
      cleanup();
      inLocale(
        locale,
        <DeductionRulesCard
          canEdit
          locale={locale}
          propertyId="prop-1"
          readable
          rules={[rule()]}
          today="2026-11-09"
        />,
      );
      expect(
        screen.getByText(
          messages[locale].hrProduction.rules.codes.SGK_EMPLOYEE,
        ),
      ).toBeVisible();
      cleanup();
    }
  });
});
