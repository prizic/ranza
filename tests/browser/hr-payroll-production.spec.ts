import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { messages } from "../../apps/operator-workspace/src/messages";
import {
  aStaffMemberHolding,
  OWNER_EMAIL,
  PASSWORD,
  signIn,
  testProperty,
} from "./front-desk";
import { ensureRulesBefore2026 } from "./hr-rules";
import { psql } from "./local-database";

/**
 * Payroll in production, through the screens a payroll officer uses (ADR 0079,
 * HP-S1-*).
 *
 * The pgTAP suite proves the database, the integration suite the module and
 * the unit suites the words and the arithmetic. This proves what none of them
 * can see: that the tabs exist and open, that a period in two currencies is
 * two runs the person moves between, that a payslip says how it was earned,
 * that the bank file and the statutory summary arrive as files a person can
 * open, that the bank file carries the whole IBAN while the page never does,
 * that reversing insists on a reason and paying again follows it, that a rule
 * is revised from a day, and that somebody with no HR permission but a login
 * clocks in while the Owner approves the hours.
 *
 * Each run brings its own people and a month of its own, because a run, a
 * payout and a time entry are history that is never deleted. The people are
 * employed for part of that one month only, so no other spec's payroll ever
 * lists them.
 */

const hr = messages.en.hr;
const production = messages.en.hrProduction;
const IBAN = "TR33 0006 1005 1978 6457 8413 26";
const IBAN_COMPACT = "TR330006100519786457841326";

function organizationOf(propertyId: string): string {
  return psql(
    `select organization_id from public.properties where id = '${propertyId}'`,
  );
}

/**
 * A month of 31 days nobody has used, long before the rules begin: proration
 * counts calendar days, so the arithmetic below needs the month to be one.
 */
function aLongMonth(): string {
  const months = ["01", "03", "05", "07", "08", "10", "12"];
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const year = 1860 + Math.floor(Math.random() * 40);
    const month = months[Math.floor(Math.random() * months.length)]!;
    const period = `${year}-${month}`;
    if (
      psql(
        `select count(*) from public.hr_payroll_runs where period = '${period}'`,
      ) === "0"
    ) {
      return period;
    }
  }
  throw new Error("no unused 31-day month in forty years");
}

/** An employee in the month only: hired on `from`, gone after `to`. */
function aPersonInTheMonth(
  propertyId: string,
  period: string,
  options: {
    firstDay: string;
    lastDay: string;
    grossPayMinor: number;
    currency: string;
    iban?: string;
    userId?: string;
  },
): string {
  const name = `Month${randomUUID().slice(0, 6)}`;
  psql(
    `insert into public.hr_employees
       (organization_id, property_id, user_id, first_name, last_name, department,
        position, hired_on, terminated_on, status, gross_pay_minor, currency, iban)
     select organization_id, '${propertyId}',
            ${options.userId ? `'${options.userId}'` : "null"},
            '${name}', 'Tester', 'Front desk', 'Agent',
            '${period}-${options.firstDay}', '${period}-${options.lastDay}',
            'terminated', ${options.grossPayMinor}, '${options.currency}',
            ${options.iban ? `'${options.iban.replaceAll(" ", "")}'` : "null"}
       from public.properties where id = '${propertyId}'`,
  );
  return name;
}

async function downloadedText(
  page: Page,
  press: () => Promise<void>,
): Promise<{ name: string; text: string }> {
  const download = page.waitForEvent("download");
  await press();
  const file = await download;
  const location = await file.path();
  return {
    name: file.suggestedFilename(),
    text: readFileSync(location, "utf8"),
  };
}

test("HP-S1-80: an Owner pays a month in two currencies, exports it, reverses it with a reason and pays it again", async ({
  page,
}) => {
  const propertyId = testProperty();
  const organization = organizationOf(propertyId);
  const period = aLongMonth();
  ensureRulesBefore2026(organization);
  ensureRulesBefore2026(organization, "EUR");

  // Hired on the 16th and on unpaid leave for two days: 16 of 31 days, less 2.
  const lira = aPersonInTheMonth(propertyId, period, {
    firstDay: "16",
    lastDay: "31",
    grossPayMinor: 3_100_000,
    currency: "TRY",
    iban: IBAN,
  });
  const euro = aPersonInTheMonth(propertyId, period, {
    firstDay: "01",
    lastDay: "28",
    grossPayMinor: 250_000,
    currency: "EUR",
  });
  psql(
    `insert into public.hr_leave_requests
       (organization_id, employee_id, leave_type, starts_on, ends_on, status)
     select organization_id, id, 'unpaid', '${period}-20', '${period}-21', 'approved'
       from public.hr_employees where first_name = '${lira}'`,
  );

  await signIn(page, OWNER_EMAIL);
  await page.goto(
    `/en/hr?property=${propertyId}&tab=payroll&period=${period}&currency=TRY`,
  );

  // Two currencies in the month: two runs, and the person moves between them.
  const selector = page.getByTestId("currency-selector");
  await expect(selector.getByRole("link", { name: "EUR" })).toBeVisible();
  await expect(selector.locator('[aria-current="true"]')).toHaveText("TRY");

  // Approving lira asks first, and the checkbox is about the rules.
  await page.getByRole("button", { name: hr.payroll.approve }).click();
  const confirm = page.getByRole("dialog");
  await expect(confirm).toContainText("have not been verified");
  await confirm
    .getByRole("checkbox", { name: /checked the deduction rules/ })
    .check();
  await confirm.getByRole("button", { name: hr.payroll.confirm }).click();
  await expect(
    page.getByText(hr.payroll.approved, { exact: true }),
  ).toBeVisible();

  // The payslip says how the gross was earned, to the minor unit.
  const row = page.getByRole("row", { name: new RegExp(`${lira} Tester`) });
  await row.getByRole("button", { name: hr.payroll.payslip }).click();
  const drawer = page.getByRole("dialog");
  await expect(drawer).toContainText(production.payroll.earnedTitle);
  await expect(drawer).toContainText("TRY 31,000.00");
  await expect(drawer).toContainText("−TRY 15,000.00");
  await expect(drawer).toContainText("−TRY 2,000.00");
  await expect(drawer).toContainText("TRY 14,000.00");
  await expect(drawer).toContainText("TRY 10,008.74");
  await expect(drawer).toContainText("TR•• •••• •••• 1326");
  expect(await page.content()).not.toContain(IBAN_COMPACT);
  await page.keyboard.press("Escape");

  // The bank file: the whole IBAN is in the file and nowhere on the page.
  const bank = await downloadedText(page, () =>
    page
      .getByRole("button", { name: production.payroll.actions.bankFile })
      .click(),
  );
  expect(bank.name).toMatch(/\.csv$/);
  expect(bank.text).toContain(IBAN_COMPACT);
  expect(bank.text).toContain("10008.74");
  await expect(page.getByTestId("export-notice")).toBeVisible();
  expect(await page.content()).not.toContain(IBAN_COMPACT);

  // The statutory summary lists the person with what was withheld.
  const statutory = await downloadedText(page, () =>
    page
      .getByRole("button", { name: production.payroll.actions.statutoryCsv })
      .click(),
  );
  expect(statutory.text).toContain(`${lira} Tester`);
  expect(statutory.text).toContain("14000.00");
  expect(statutory.text).toContain("10008.74");

  // Payouts are recorded, once, and then the run says so.
  await page
    .getByRole("button", { name: production.payroll.actions.payouts })
    .click();
  const payouts = page.getByRole("dialog");
  await payouts.locator('button[type="submit"]').click();
  await expect(payouts).toBeHidden();
  await expect(
    page.getByRole("row", { name: new RegExp(`${lira} Tester`) }),
  ).toContainText(production.payroll.payoutStatus.paid);
  expect(
    psql(
      `select count(*) from public.hr_payroll_payouts as payout
         join public.hr_payslips as slip on slip.id = payout.payslip_id
         join public.hr_employees as employee on employee.id = slip.employee_id
        where employee.first_name = '${lira}' and payout.status = 'paid'`,
    ),
  ).toBe("1");

  // Reversing: a reason is required, and money already recorded as paid is
  // not recalled by it.
  await page
    .getByRole("button", { name: production.payroll.actions.reverse })
    .click();
  const reversing = page.getByRole("dialog");
  await expect(reversing).toContainText("does not recall that money");
  const submit = reversing.locator('button[type="submit"]');
  await expect(submit).toBeDisabled();
  await reversing
    .getByLabel(production.payroll.reverseDialog.reasonLabel)
    .fill("Unpaid leave was entered twice");
  await submit.click();
  await expect(page.getByText(production.payroll.reversed)).toBeVisible();
  await expect(page.getByTestId("payroll-corrections")).toContainText(
    "Unpaid leave was entered twice",
  );
  await expect(
    page.getByRole("button", { name: production.payroll.actions.payouts }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: production.payroll.actions.reverse }),
  ).toHaveCount(0);

  // Paying again writes the adjustment, which replaces the reversed run.
  await page
    .getByRole("button", { name: production.payroll.actions.adjust })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: production.payroll.adjustDialog.confirm })
    .click();
  await expect(page.getByTestId("payroll-corrections")).toContainText(
    "replacing the reversed run",
  );
  expect(
    psql(
      `select string_agg(run_kind, ',' order by run_kind) from public.hr_payroll_runs
        where organization_id = '${organization}' and period = '${period}' and currency = 'TRY'`,
    ),
  ).toBe("adjustment,regular,reversal");

  // The euro run is its own, and sums euros only.
  await selector.getByRole("link", { name: "EUR" }).click();
  await expect(
    page.getByRole("row", { name: new RegExp(`${euro} Tester`) }),
  ).toBeVisible();
  await page.getByRole("button", { name: hr.payroll.approve }).click();
  await page
    .getByRole("dialog")
    .getByRole("checkbox", { name: /checked the deduction rules/ })
    .check();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: hr.payroll.confirm })
    .click();
  await expect(
    page.getByText(hr.payroll.approved, { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/€2,258\.06/).first()).toBeVisible();
  expect(
    psql(
      `select total_gross_minor from public.hr_payroll_runs
        where organization_id = '${organization}' and period = '${period}'
          and currency = 'EUR' and run_kind = 'regular'`,
    ),
  ).toBe("225806");
});

test("HP-S1-81: an Owner revises a deduction rule from a day, and the rule it replaces is kept", async ({
  page,
}) => {
  const propertyId = testProperty();
  const organization = organizationOf(propertyId);
  // The day after the newest the rule has begun on, so that a second run of
  // this spec revises the revision, which is what a person does next.
  const day = psql(
    `select to_char(max(effective_from) + interval '1 year', 'YYYY-MM-DD')
       from public.hr_deduction_rules
      where organization_id = '${organization}' and currency = 'TRY'
        and code = 'STAMP_TAX' and is_active`,
  );

  await signIn(page, OWNER_EMAIL);
  await page.goto(`/en/hr?property=${propertyId}&tab=rules`);
  const rules = page.getByTestId("deduction-rules");
  await expect(rules).toContainText(production.rules.codes.STAMP_TAX);
  await expect(rules).toContainText(production.rules.codes.INCOME_TAX_BRACKET);
  await expect(page.getByRole("note").first()).toContainText(
    "without an accountant",
  );

  await page
    .getByRole("button", {
      name: `${production.rules.edit}: ${production.rules.codes.STAMP_TAX}`,
    })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(production.rules.dialog.effectiveFrom).fill(day);
  await dialog.getByLabel(production.rules.dialog.rate).fill("0.8");
  await dialog.locator('button[type="submit"]').click();
  await expect(dialog).toBeHidden();

  expect(
    psql(
      `select rate_ppm || ':' || effective_from from public.hr_deduction_rules
        where organization_id = '${organization}' and currency = 'TRY'
          and code = 'STAMP_TAX' and effective_to is null and is_active`,
    ),
  ).toBe(`8000:${day}`);
  expect(
    psql(
      `select count(*) from public.hr_deduction_rules
        where organization_id = '${organization}' and currency = 'TRY'
          and code = 'STAMP_TAX' and effective_to is not null`,
    ),
  ).not.toBe("0");
  await expect(rules).toContainText("0.8%");
});

test("HP-S1-82: a person with a login and no HR permission clocks in and out, and the Owner approves the hours", async ({
  page,
  request,
  baseURL,
}) => {
  const propertyId = testProperty();
  const worker = await aStaffMemberHolding(request, baseURL!, propertyId, [
    "hr.view",
  ]);
  const name = `Clock${randomUUID().slice(0, 6)}`;
  psql(
    `insert into public.hr_employees
       (organization_id, property_id, user_id, first_name, last_name, department,
        position, hired_on, gross_pay_minor, currency)
     select organization_id, '${propertyId}', '${worker.userId}', '${name}',
            'Tester', 'Front desk', 'Agent', '1800-01-01', 1000000, 'TRY'
       from public.properties where id = '${propertyId}'`,
  );

  await signIn(page, worker.email);
  await page.goto(`/en/hr?property=${propertyId}&tab=timeclock`);
  await expect(page.getByText(production.timeClock.notClocked)).toBeVisible();
  await page
    .getByRole("button", { name: production.timeClock.clockIn })
    .click();
  await expect(page.getByText(/Clocked in since/)).toBeVisible();
  await page
    .getByRole("button", { name: production.timeClock.clockOut })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: production.timeClock.confirmOut })
    .click();
  await expect(page.getByText(production.timeClock.notClocked)).toBeVisible();
  expect(
    psql(
      `select count(*) from public.hr_time_entries as entry
         join public.hr_employees as employee on employee.id = entry.employee_id
        where employee.first_name = '${name}' and entry.clock_out_at is not null
          and entry.approved_at is null`,
    ),
  ).toBe("1");

  // The Owner sees the entry waiting and approves it.
  const owner = await page.context().browser()!.newContext();
  const ownerPage = await owner.newPage();
  await ownerPage.goto(`${baseURL}/en/sign-in`);
  await ownerPage.getByLabel("Email").fill(OWNER_EMAIL);
  await ownerPage.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await ownerPage.getByRole("button", { name: "Sign in" }).click();
  await expect(ownerPage).toHaveURL(/\/en\/today/);
  await ownerPage.goto(`${baseURL}/en/hr?property=${propertyId}&tab=timeclock`);
  await ownerPage
    .getByRole("button", {
      name: production.timeClock.approveFor.replace("{name}", `${name} Tester`),
    })
    .click();
  await expect
    .poll(() =>
      psql(
        `select count(*) from public.hr_time_entries as entry
           join public.hr_employees as employee on employee.id = entry.employee_id
          where employee.first_name = '${name}' and entry.approved_at is not null`,
      ),
    )
    .toBe("1");
  await owner.close();
});

test("HP-S1-83: the Owner, who has no employee record, is told so on the clock, and Turkish and Arabic open the new tabs", async ({
  page,
}) => {
  const propertyId = testProperty();
  await signIn(page, OWNER_EMAIL);

  await page.goto(`/en/hr?property=${propertyId}&tab=timeclock`);
  await page
    .getByRole("button", { name: production.timeClock.clockIn })
    .click();
  await expect(
    page.getByText(messages.en.hr.outcomes.refused.clock_no_employee),
  ).toBeVisible();

  for (const locale of ["tr", "ar"] as const) {
    const copy = messages[locale].hrProduction;
    await page.goto(`/${locale}/hr?property=${propertyId}&tab=rules`);
    await expect(page.locator("html")).toHaveAttribute(
      "dir",
      locale === "ar" ? "rtl" : "ltr",
    );
    await expect(page.getByTestId("deduction-rules")).toContainText(
      copy.rules.codes.STAMP_TAX,
    );
    await page.goto(`/${locale}/hr?property=${propertyId}&tab=timeclock`);
    await expect(
      page.getByRole("button", { name: copy.timeClock.clockIn }),
    ).toBeVisible();
  }
});
