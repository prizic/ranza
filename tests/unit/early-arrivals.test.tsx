/**
 * Bookings dated for the calendar day before the cutoff has passed (CI-S1-21).
 *
 * Which bookings are early is the database's, through the same business date
 * the arrivals list and check-in read (CI-S1-07). What the screen decides is
 * that they are shown apart, and that the one action it offers is offered only
 * to somebody who can take it.
 */
import { cleanup, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EarlyArrival } from "../../packages/ranza/reservations/src";
import { messages } from "../../apps/operator-workspace/src/messages";
import { supportedLocales } from "../../packages/i18n/src";

vi.mock("../../apps/operator-workspace/node_modules/next/link", () => ({
  default: ({
    children,
    href,
    ...rest
  }: {
    children: React.ReactNode;
    href: string;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { EarlyArrivals } =
  await import("../../apps/operator-workspace/src/features/front-office/components/early-arrivals");

afterEach(cleanup);

const PROPERTY = "d0000009-0000-4000-8000-000000000001";
const BOOKING = "d0000009-0000-4000-8000-0000000000b1";

const early = (over: Partial<EarlyArrival> = {}): EarlyArrival => ({
  reservationId: BOOKING,
  reference: "RABC123",
  guestName: "Ayşe Yılmaz",
  status: "confirmed",
  startsOn: "2026-12-05",
  endsOn: "2026-12-08",
  unitName: "101",
  roomName: null,
  mayAmend: true,
  ...over,
});

function show(
  arrivals: readonly EarlyArrival[],
  options: { mayOpenReservations?: boolean; locale?: "en" | "tr" | "ar" } = {},
) {
  const locale = options.locale ?? "en";
  return render(
    <NextIntlClientProvider locale={locale} messages={messages[locale]}>
      <EarlyArrivals
        arrivals={arrivals}
        locale={locale}
        mayOpenReservations={options.mayOpenReservations ?? true}
        propertyId={PROPERTY}
      />
    </NextIntlClientProvider>,
  );
}

describe("bookings the cutoff has not reached", () => {
  it("CI-S1-21: a day with none shows nothing at all", () => {
    show([]);
    expect(screen.queryByTestId("early-arrivals")).toBeNull();
  });

  it("CI-S1-21: lists them apart, and offers Change to start today on the booking", () => {
    show([early(), early({ reservationId: "other", guestName: "Can Demir" })]);
    const group = screen.getByTestId("early-arrivals");
    expect(
      within(group).getByRole("heading", {
        name: "Arriving next business day",
      }),
    ).toBeVisible();
    expect(within(group).getByText("Ayşe Yılmaz")).toBeVisible();
    expect(within(group).getAllByRole("link")).toHaveLength(2);
    expect(
      within(group).getAllByRole("link", { name: /to start today/ })[0],
    ).toHaveAttribute(
      "href",
      expect.stringContaining(`?property=${PROPERTY}&change=${BOOKING}`),
    );
  });

  it("CI-S1-21: a viewer who may not amend, or not open Reservations, is told but offered no link", () => {
    show([early({ mayAmend: false })]);
    expect(screen.getByText("Ayşe Yılmaz")).toBeVisible();
    expect(screen.queryByRole("link")).toBeNull();
    cleanup();
    show([early()], { mayOpenReservations: false });
    expect(screen.getByText("Ayşe Yılmaz")).toBeVisible();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("CI-S1-21: a bed reads as its room and bed", () => {
    show([early({ roomName: "A-101", unitName: "B" })]);
    expect(screen.getByText("A-101 · B")).toBeVisible();
  });

  it.each(supportedLocales)("CI-S1-21: speaks %s", (locale) => {
    show([early()], { locale });
    expect(
      screen.getByRole("heading", {
        name: messages[locale].earlyArrivalsTitle,
      }),
    ).toBeVisible();
    expect(screen.getByText(messages[locale].earlyArrivalsHint)).toBeVisible();
  });
});
