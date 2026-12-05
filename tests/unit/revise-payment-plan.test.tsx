/**
 * Revising a booking's payment plan from the booking, and the notice a changed
 * departure gives about it (PP-S3-03, PP-S3-04, PP-DEF-03).
 *
 * What may be revised, by whom and while the booking lives is the database's
 * (`payment_plans.test.sql`, PP-S1-11); these are the rows only the screen
 * keeps: that Finance is offered the revise and the front desk is not, that the
 * dialog opens on exactly the instalments the database will replace with the
 * charged ones fixed above, that a reason is required, that what is sent is
 * what was shown, and that every refusal is said.
 */
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { messages } from "../../apps/operator-workspace/src/messages";
import {
  supportedLocales,
  type SupportedLocale,
} from "../../packages/i18n/src";
import type {
  InstalmentStanding,
  PaymentPlan,
} from "../../packages/ranza/payment-plans/src";
import type { DeparturePreview } from "../../packages/ranza/reservations/src";

const addPaymentPlan = vi.fn();
const revisePaymentPlan = vi.fn();
vi.mock(
  "../../apps/operator-workspace/src/server/payment-plan-actions",
  () => ({
    addPaymentPlan: (...args: unknown[]) => addPaymentPlan(...args),
    revisePaymentPlan: (...args: unknown[]) => revisePaymentPlan(...args),
  }),
);
vi.mock("../../apps/operator-workspace/src/server/front-office", () => ({
  changeDeparture: vi.fn(),
}));
vi.mock("../../apps/operator-workspace/node_modules/next/link", () => ({
  default: ({
    children,
    href,
  }: {
    children: React.ReactNode;
    href: string;
  }) => <a href={href}>{children}</a>,
}));

const { PaymentPlanSection } =
  await import("../../apps/operator-workspace/src/features/front-office/components/payment-plan-section");
const { ChangeDepartureDialog } =
  await import("../../apps/operator-workspace/src/features/front-office/components/change-departure-dialog");

const RESERVATION = "f1000000-0000-4000-8000-000000000001";
const PROPERTY = "f1000000-0000-4000-8000-000000000002";
const UNIT = "f1000000-0000-4000-8000-000000000003";

beforeAll(() => {
  class Observer {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver = Observer as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView = () => {};
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  addPaymentPlan.mockReset();
  revisePaymentPlan.mockReset();
});

function instalment(
  number: number,
  overrides: Partial<InstalmentStanding> = {},
): InstalmentStanding {
  return {
    instalmentId: `f1000001-0000-4000-8000-00000000000${number}`,
    number,
    dueOn: new Date(Date.UTC(2026, 9 + number, 5)).toISOString().slice(0, 10),
    amountMinor: 4_275_000,
    currency: "TRY",
    posted: false,
    paidMinor: 0,
    outstandingMinor: 4_275_000,
    state: "upcoming",
    ...overrides,
  };
}

function plan(instalments: InstalmentStanding[]): PaymentPlan {
  const total = instalments.reduce((sum, i) => sum + i.amountMinor, 0);
  return {
    planId: "f1000002-0000-4000-8000-000000000001",
    reservationId: RESERVATION,
    propertyId: PROPERTY,
    currency: "TRY",
    revision: 1,
    instalments,
    totalMinor: total,
    paidMinor: 0,
    outstandingMinor: total,
  };
}

/** One charged, two not: what a plan looks like a month in. */
const MIXED = plan([
  instalment(1, { posted: true, state: "overdue" }),
  instalment(2),
  instalment(3),
]);

function reads(view: {
  plan: PaymentPlan | null;
  mayRevise: boolean;
}): ReturnType<typeof vi.fn> {
  const fetch = vi.fn(async () =>
    Response.json({
      view: { ...view, offer: { currency: "TRY" }, nightlyRateMinor: null },
    }),
  );
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

function show(
  options: { locale?: SupportedLocale; status?: string } = {},
): void {
  const locale = options.locale ?? "en";
  render(
    <NextIntlClientProvider locale={locale} messages={messages[locale]}>
      <PaymentPlanSection
        endsOn="2027-03-01"
        locale={locale}
        propertyId={PROPERTY}
        reservationId={RESERVATION}
        startsOn="2026-09-01"
        status={options.status ?? "checked_in"}
        today="2026-10-05"
        unitId={UNIT}
      />
    </NextIntlClientProvider>,
  );
}

async function openRevise() {
  fireEvent.click(
    await screen.findByRole("button", { name: "Revise the plan" }),
  );
  return screen.getByRole("dialog");
}

describe("who is offered the revise (PP-S3-04)", () => {
  it("offers Finance a revise on a booking that is still running", async () => {
    reads({ plan: MIXED, mayRevise: true });
    show();
    expect(
      await screen.findByRole("button", { name: "Revise the plan" }),
    ).toBeTruthy();
  });

  it("offers the front desk the schedule and no revise it would be refused", async () => {
    reads({ plan: MIXED, mayRevise: false });
    show();
    await screen.findByText("Payment plan");
    expect(
      screen.queryByRole("button", { name: "Revise the plan" }),
    ).toBeNull();
  });

  it("offers nobody a revise on a booking that has ended", async () => {
    reads({ plan: MIXED, mayRevise: true });
    show({ status: "checked_out" });
    await screen.findByText("Payment plan");
    expect(
      screen.queryByRole("button", { name: "Revise the plan" }),
    ).toBeNull();
  });
});

describe("revising from the booking (PP-S3-03)", () => {
  it("opens on what is not charged, with what is charged fixed above", async () => {
    reads({ plan: MIXED, mayRevise: true });
    show();
    const dialog = await openRevise();

    const charged = within(dialog).getByText("Charged to the Folio");
    expect(charged).toBeTruthy();
    expect(within(dialog).getAllByLabelText(/· Amount$/)).toHaveLength(2);
    expect(within(dialog).getAllByLabelText(/· Amount$/)[0]).toHaveValue(
      "42750",
    );
    expect(within(dialog).getAllByLabelText(/· Due/)[0]).toHaveValue(
      MIXED.instalments[1]!.dueOn,
    );
  });

  it("will not save without a reason, whatever the rows say", async () => {
    reads({ plan: MIXED, mayRevise: true });
    show();
    const dialog = await openRevise();
    const save = within(dialog).getByRole("button", {
      name: "Save the revision",
    });
    expect(save).toBeDisabled();
    fireEvent.change(
      within(dialog).getByLabelText("Why is the plan changing?"),
      {
        target: { value: "ab" },
      },
    );
    expect(save).toBeDisabled();
    fireEvent.change(
      within(dialog).getByLabelText("Why is the plan changing?"),
      {
        target: { value: "Fee reduced" },
      },
    );
    expect(save).toBeEnabled();
  });

  it("sends the rows as edited with the reason, then reads the plan again", async () => {
    const fetch = reads({ plan: MIXED, mayRevise: true });
    revisePaymentPlan.mockResolvedValue("done");
    show();
    const dialog = await openRevise();

    const amounts = within(dialog).getAllByLabelText(/· Amount$/);
    fireEvent.change(amounts[0]!, { target: { value: "30000" } });
    fireEvent.change(
      within(dialog).getByLabelText("Why is the plan changing?"),
      {
        target: { value: "Fee reduced" },
      },
    );
    expect(within(dialog).getByText(/^New total .* \(was .*\)$/)).toBeTruthy();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Save the revision" }),
    );

    await waitFor(() =>
      expect(revisePaymentPlan).toHaveBeenCalledWith(
        "en",
        RESERVATION,
        [3_000_000, 4_275_000],
        [MIXED.instalments[1]!.dueOn, MIXED.instalments[2]!.dueOn],
        "Fee reduced",
      ),
    );
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  });

  it("will not take an instalment due after the departure", async () => {
    reads({ plan: MIXED, mayRevise: true });
    show();
    const dialog = await openRevise();
    fireEvent.change(within(dialog).getAllByLabelText(/· Due/)[0]!, {
      target: { value: "2027-04-01" },
    });
    fireEvent.change(
      within(dialog).getByLabelText("Why is the plan changing?"),
      {
        target: { value: "Fee reduced" },
      },
    );
    expect(
      within(dialog).getByRole("button", { name: "Save the revision" }),
    ).toBeDisabled();
  });

  it("when everything is charged starts one empty row to add instalments to", async () => {
    reads({
      plan: plan([
        instalment(1, { posted: true }),
        instalment(2, { posted: true }),
      ]),
      mayRevise: true,
    });
    show();
    const dialog = await openRevise();
    expect(
      within(dialog).getByText(
        "Every instalment has been charged. Add instalments to schedule more.",
      ),
    ).toBeTruthy();
    expect(within(dialog).getAllByLabelText(/· Amount$/)).toHaveLength(1);
    expect(within(dialog).getAllByLabelText(/· Amount$/)[0]).toHaveValue("");
  });

  it.each([
    ["reasonInvalid", messages.en.paymentPlan.revise.reasonInvalid],
    ["notAllowed", messages.en.paymentPlan.revise.notAllowed],
    ["afterTerm", messages.en.paymentPlan.afterTerm],
    ["refused", messages.en.refusalUnreachable],
  ])(
    "says what to change when the database answers %s",
    async (outcome, words) => {
      reads({ plan: MIXED, mayRevise: true });
      revisePaymentPlan.mockResolvedValue(outcome);
      show();
      const dialog = await openRevise();
      fireEvent.change(
        within(dialog).getByLabelText("Why is the plan changing?"),
        {
          target: { value: "Fee reduced" },
        },
      );
      fireEvent.click(
        within(dialog).getByRole("button", { name: "Save the revision" }),
      );
      expect(await within(dialog).findByText(words)).toBeTruthy();
      expect(
        within(dialog).getByLabelText("Why is the plan changing?"),
      ).toHaveValue("Fee reduced");
    },
  );

  it.each(supportedLocales)("is worded in %s", async (locale) => {
    reads({ plan: MIXED, mayRevise: true });
    show({ locale });
    fireEvent.click(
      await screen.findByRole("button", {
        name: messages[locale].paymentPlan.revise.action,
      }),
    );
    expect(
      within(screen.getByRole("dialog")).getByText(
        messages[locale].paymentPlan.revise.lead,
      ),
    ).toBeTruthy();
  });
});

describe("a changed departure points at the payment plan (PP-DEF-03)", () => {
  const STAY = {
    stayId: "d9200003-0000-4000-8000-000000000001",
    reference: "RABC123",
    guestName: "Elif Yılmaz",
    unitLabel: "A-101",
    startsOn: "2026-09-26",
    endsOn: "2026-09-30",
    resident: true,
  };
  const PREVIEW: DeparturePreview = {
    stayId: STAY.stayId,
    reference: STAY.reference,
    stayType: "resident",
    startsOn: STAY.startsOn,
    endsOn: STAY.endsOn,
    unitId: "u101",
    nightlyRateMinor: null,
    rateCurrency: null,
    today: "2026-09-28",
    version: 1,
    blocker: null,
    conflictReference: null,
  };

  function openDeparture(paymentPlan: unknown) {
    const fetch = vi.fn(async () =>
      Response.json({ kind: "preview", preview: PREVIEW, paymentPlan }),
    );
    vi.stubGlobal("fetch", fetch);
    render(
      <NextIntlClientProvider locale="en" messages={messages.en}>
        <ChangeDepartureDialog
          locale="en"
          onOpenChange={() => {}}
          open
          stay={STAY}
        />
      </NextIntlClientProvider>,
    );
    return fetch;
  }

  it("says so, once the day has moved, and links to the booking", async () => {
    const fetch = openDeparture({
      reviewHref: "/en/reservations?property=p1&open=r1",
    });
    expect(
      await screen.findByText(/This booking has a payment plan\./),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Open the payment plan" }),
    ).toHaveAttribute("href", "/en/reservations?property=p1&open=r1");
    expect(
      new URL(fetch.mock.calls[0]![0] as string, "http://x").searchParams.get(
        "locale",
      ),
    ).toBe("en");
  });

  it("says so without a link where the viewer cannot open Reservations", async () => {
    openDeparture({ reviewHref: null });
    expect(
      await screen.findByText(/This booking has a payment plan\./),
    ).toBeTruthy();
    expect(
      screen.queryByRole("link", { name: "Open the payment plan" }),
    ).toBeNull();
  });

  it("says nothing about a booking with no plan, and never blocks saving", async () => {
    openDeparture(null);
    await waitFor(() =>
      expect(
        document.querySelector<HTMLInputElement>('input[name="endsOn"]')?.value,
      ).toBe("2026-10-01"),
    );
    expect(screen.queryByText(/payment plan/i)).toBeNull();
  });
});
