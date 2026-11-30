/**
 * Taking what is owed from inside the check-out (CO-S1-41): who is offered it,
 * what it starts as, what it does to the bill the desk is reviewing, and that
 * it never counts a payment twice once the list has caught up.
 */
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Departure } from "../../packages/ranza/reservations/src";
import { messages } from "../../apps/operator-workspace/src/messages";

const postPayment = vi.fn();

vi.mock("../../apps/operator-workspace/src/server/front-office", () => ({
  checkOutStay: vi.fn(),
  takeCheckOutPayment: (...args: unknown[]) => postPayment(...args),
}));
vi.mock("../../apps/operator-workspace/node_modules/next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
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

const { CheckOutDialog } =
  await import("../../apps/operator-workspace/src/features/front-office/components/check-out-dialog");

const FOLIO = "d9000007-0000-4000-8000-000000000001";
const OWING: Departure = {
  stayId: "d9000005-0000-4000-8000-000000000001",
  reservationId: "d9000006-0000-4000-8000-000000000001",
  reference: "RZ-PAY",
  guestName: "Ada Lovelace",
  stayType: "guest",
  startsOn: "2030-01-10",
  endsOn: "2030-01-12",
  unitId: "u1",
  unitName: "101",
  roomName: null,
  unitType: "room",
  unitStatus: "occupied",
  roomWillBeDirty: false,
  overdue: false,
  overdueDays: 0,
  early: false,
  folioId: FOLIO,
  folioVersion: 2,
  balanceMinor: 25_000,
  currency: "TRY",
  pendingNights: 0,
  pendingMinor: 0,
  nightlyRateMinor: 12_500,
  mayCheckOut: true,
  mayPostPayment: true,
  mayAmend: false,
};

function show(departure: Departure) {
  return (
    <NextIntlClientProvider locale="en" messages={messages.en}>
      <CheckOutDialog departure={departure} locale="en" propertyId="p1" />
    </NextIntlClientProvider>
  );
}

function open(departure: Departure) {
  const view = render(show(departure));
  fireEvent.click(
    screen.getByRole("button", { name: /^Check .*Ada Lovelace.* out$/ }),
  );
  return view;
}

const amountField = () => screen.getByLabelText("Amount (TRY)");
const takeButton = () => screen.getByRole("button", { name: "Take payment" });
const versionInput = (): string =>
  (document.querySelector('input[name="folioVersion"]') as HTMLInputElement)
    .value;

beforeEach(() => postPayment.mockReset());
afterEach(cleanup);

describe("who is offered it", () => {
  it("a viewer who may post payments, on a bill that is owed", () => {
    open(OWING);
    expect(
      screen.getByRole("heading", { name: "Take payment" }),
    ).toBeInTheDocument();
    expect(amountField()).toHaveValue("250.00");
  });

  it.each([
    ["a viewer who may not post payments", { mayPostPayment: false }],
    ["a bill that is settled", { balanceMinor: 0 }],
    ["a bill in credit", { balanceMinor: -5_000 }],
    ["a Stay with no Folio", { folioId: null, folioVersion: null }],
  ])("is not offered for %s", (_name, change) => {
    open({ ...OWING, ...change });
    expect(screen.queryByRole("heading", { name: "Take payment" })).toBeNull();
  });
});

describe("taking it", () => {
  it("waits for the method, which has no default, and for an amount that is not more than is owed", () => {
    open(OWING);
    expect(takeButton()).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: "Cash" }));
    expect(takeButton()).toBeEnabled();

    fireEvent.change(amountField(), { target: { value: "250.01" } });
    expect(takeButton()).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("more than is owed");
    fireEvent.change(amountField(), { target: { value: "0" } });
    expect(takeButton()).toBeDisabled();
  });

  it("reads back what it will record, naming the Guest and the room, before the button is pressed", () => {
    open(OWING);
    fireEvent.click(screen.getByRole("radio", { name: "Bank transfer" }));
    const sentence = messages.en.finance.paymentSummary
      .replace("{who}", "Ada Lovelace")
      .replace("{unit}", "101")
      .replace("{method}", "Bank transfer")
      .replace("{amount}", "TRY 250.00");
    // who and unit are wrapped in bidi isolates, which are not text to read.
    const read = [...document.querySelectorAll("p")].map((paragraph) =>
      paragraph.textContent
        ?.replace(/[\p{Cf}\u00a0]/gu, " ")
        .replace(/\s+/g, " ")
        .replace(/ ([,.])/g, "$1"),
    );
    expect(read).toContain(sentence);
    expect(postPayment).not.toHaveBeenCalled();
  });

  it("starts from the balance and the nights the check-out will charge, and settles the lot", async () => {
    postPayment.mockResolvedValue("done");
    open({
      ...OWING,
      balanceMinor: 10_000,
      pendingNights: 2,
      pendingMinor: 24_000,
    });
    expect(amountField()).toHaveValue("340.00");
    fireEvent.click(screen.getByRole("radio", { name: "Cash" }));
    fireEvent.click(takeButton());

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("TRY 340.00"),
    );
    expect(
      screen.queryByLabelText(messages.en.checkOutBalanceReason),
    ).toBeNull();
    expect(versionInput()).toBe("3");
  });

  it("posts the whole bill, and the review then shows it settled, with the Folio's version moved on", async () => {
    postPayment.mockResolvedValue("done");
    open(OWING);
    fireEvent.click(screen.getByRole("radio", { name: "Credit card" }));
    fireEvent.click(takeButton());

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Payment of TRY 250.00 recorded.",
      ),
    );
    const [, form] = postPayment.mock.calls[0] as [string, FormData];
    expect(Object.fromEntries(form.entries())).toEqual({
      folio: FOLIO,
      locale: "en",
      paymentMethod: "card",
      description: "Payment at check-out",
      amount: "250.00",
    });
    // Nothing owed: no reason is asked, and the check-out confirms against the
    // Folio with the payment's line on it.
    expect(
      screen.queryByLabelText(messages.en.checkOutBalanceReason),
    ).toBeNull();
    expect(screen.queryByRole("heading", { name: "Take payment" })).toBeNull();
    expect(versionInput()).toBe("3");
  });

  it("a part payment leaves the rest owed, with the reason still asked and the amount following", async () => {
    postPayment.mockResolvedValue("done");
    open(OWING);
    fireEvent.click(screen.getByRole("radio", { name: "Cash" }));
    fireEvent.change(amountField(), { target: { value: "100" } });
    fireEvent.click(takeButton());

    await waitFor(() => expect(amountField()).toHaveValue("150.00"));
    expect(
      screen.getByLabelText(messages.en.checkOutBalanceReason),
    ).toBeRequired();
    // The same means is remembered for the next payment.
    expect(screen.getByRole("radio", { name: "Cash" })).toBeChecked();
    expect(versionInput()).toBe("3");
  });

  it("does not count the payment twice once the list shows it", async () => {
    postPayment.mockResolvedValue("done");
    const view = open(OWING);
    fireEvent.click(screen.getByRole("radio", { name: "Cash" }));
    fireEvent.change(amountField(), { target: { value: "100" } });
    fireEvent.click(takeButton());
    await waitFor(() => expect(amountField()).toHaveValue("150.00"));

    // The list polls and brings the payment: 100.00 off the balance, one line on.
    view.rerender(show({ ...OWING, balanceMinor: 15_000, folioVersion: 3 }));
    await waitFor(() => expect(versionInput()).toBe("3"));
    expect(amountField()).toHaveValue("150.00");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("says so when Finance refuses, and leaves the bill as it was", async () => {
    postPayment.mockResolvedValue("refused");
    open(OWING);
    fireEvent.click(screen.getByRole("radio", { name: "Cash" }));
    fireEvent.click(takeButton());

    await waitFor(() => expect(screen.getByRole("alert")).toBeVisible());
    expect(versionInput()).toBe("2");
    expect(amountField()).toHaveValue("250.00");
  });

  it("Enter in the amount takes the payment and does not check the Guest out", async () => {
    postPayment.mockResolvedValue("done");
    open(OWING);
    fireEvent.click(screen.getByRole("radio", { name: "Cash" }));
    const submit = vi.fn((event: Event) => event.preventDefault());
    const form = amountField().closest("form");
    expect(form).not.toBeNull();
    form?.addEventListener("submit", submit);
    fireEvent.keyDown(amountField(), { key: "Enter" });

    await waitFor(() => expect(postPayment).toHaveBeenCalledTimes(1));
    expect(submit).not.toHaveBeenCalled();
  });
});
