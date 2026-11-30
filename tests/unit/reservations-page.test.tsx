/**
 * What the Reservations page shows beside its list (decision sheet 2026-09-29).
 *
 * Rendered with the funnel mocked: which Units are sellable, the Property's
 * business date and who may manage rooms are the policies' answers, exercised
 * against a real database in tests/integration/booking-and-check-in.test.ts.
 * What is asserted here is what the page does with each answer.
 */
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider, createTranslator } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { localizeHref } from "../../packages/i18n/src";
import { messages } from "../../apps/operator-workspace/src/messages";

const bookableUnits = vi.fn();
const bookingDay = vi.fn();
const paymentPlanOffer = vi.fn();
const permittedProperties = vi.fn();
const reservations = vi.fn();
const screenProperties = vi.fn();

vi.mock("../../apps/operator-workspace/node_modules/server-only", () => ({}));
// Nothing remembered on this device (OA-S3-05): the page resolves its
// Property from the URL and its own list, as it did before there was a cookie.
vi.mock("../../apps/operator-workspace/node_modules/next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));
const { navigation } = vi.hoisted(() => ({
  navigation: () => ({
    notFound: () => {
      throw new Error("notFound");
    },
    usePathname: () => "/en/reservations",
    useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
    useSearchParams: () => new URLSearchParams(),
  }),
}));
vi.mock("next/navigation", navigation);
// The table resolves the application's own copy of next.
vi.mock(
  "../../apps/operator-workspace/node_modules/next/navigation",
  navigation,
);
vi.mock("next-intl/server", () => ({
  getTranslations: async () =>
    createTranslator({ locale: "en", messages: messages.en as never }),
  setRequestLocale: vi.fn(),
}));
vi.mock("../../apps/operator-workspace/src/server/front-office", () => ({
  confirmQuote: vi.fn(),
  createBookingGroup: vi.fn(),
  releaseLapsedQuotes: vi.fn(),
}));
vi.mock("../../apps/operator-workspace/src/server/saved-views", () => ({
  savedViews: async () => [],
}));

vi.mock("../../apps/operator-workspace/src/server/viewer", () => ({
  FRONT_DESK_CAPABILITY: {
    moduleKey: "front_office",
    capabilityKey: "front_desk",
  },
  bookableUnits,
  bookingDay,
  paymentPlanOffer,
  permittedProperties,
  requireViewer: async () => ({
    userId: "d9000001-0000-4000-8000-000000000001",
  }),
  reservations,
  screenProperties,
  // The links out of a booking, each asked of its own gate (FrontDeskReach).
  screenPropertiesByGate: async (gates: readonly unknown[]) =>
    gates.map(() => [PROPERTY]),
  whyDenied: async () => ({ reason: "not_reachable" as const }),
}));
// The dialog is tested on its own in new-reservation.test.tsx; here only the
// day it is handed matters.
vi.mock(
  "../../apps/operator-workspace/src/features/front-office/components/new-reservation-dialog",
  () => ({
    NewReservationDialog: ({
      paymentPlan,
      today,
    }: {
      paymentPlan?: { currency: string } | null;
      today: string;
    }) => (
      <>
        <p data-testid="booking-today">{today}</p>
        <p data-testid="booking-plan">{paymentPlan?.currency ?? "none"}</p>
      </>
    ),
  }),
);

const PROPERTY = {
  propertyId: "d9000004-0000-4000-8000-000000000001",
  propertyName: "Deniz Otel Kadıköy",
  timezone: "Europe/Istanbul",
  organizationId: "d9000002-0000-4000-8000-000000000001",
  organizationName: "Deniz Otelleri",
};

const UNIT = {
  unitId: "u1",
  unitName: "101",
  roomName: null,
  unitType: "room",
  nightlyRateMinor: null,
  rateCurrency: null,
};

const { default: ReservationsPage } =
  await import("../../apps/operator-workspace/src/app/[locale]/(workspace)/reservations/page");

async function show() {
  const page = await ReservationsPage({
    params: Promise.resolve({ locale: "en" }),
    // Named, as every page's URL is once it has opened (OA-S3-02).
    searchParams: Promise.resolve({ property: PROPERTY.propertyId }),
  });
  render(
    <NextIntlClientProvider locale="en" messages={messages.en}>
      {page}
    </NextIntlClientProvider>,
  );
}

/** Where the viewer holds each permission, as the funnel answers it. */
let held: Record<string, (typeof PROPERTY)[]> = {};

beforeEach(() => {
  // Somebody who may book here, and nothing else.
  held = { "front_desk.book": [PROPERTY] };
  bookableUnits.mockReset().mockResolvedValue([UNIT]);
  // A date nobody's clock would produce, so a page that worked the day out
  // for itself could not match it by accident.
  bookingDay.mockReset().mockResolvedValue("2020-01-02");
  paymentPlanOffer.mockReset().mockResolvedValue({ currency: "TRY" });
  permittedProperties
    .mockReset()
    .mockImplementation(async (permission: string) => held[permission] ?? []);
  reservations.mockReset().mockResolvedValue([]);
  // The page's own gate opens here; the Audit log's, asked for the folio
  // history link, does not.
  screenProperties
    .mockReset()
    .mockImplementation(async (gate: { permission?: unknown }) =>
      gate.permission === "audit.read" ? [] : [PROPERTY],
    );
});
afterEach(cleanup);

describe("the Reservations page", () => {
  it("a_booking_opens_its_history_for_a_viewer_who_may_read_the_audit_log_and_for_nobody_else: the page asks the Audit log's own gate", async () => {
    await show();
    expect(screenProperties).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "audit.read" }),
    );
  });

  it("RG-S3-03: says nothing is booked ahead when the list is empty", async () => {
    await show();
    expect(screen.getByText(messages.en.noReservationsTitle)).toBeVisible();
    expect(
      screen.getByText(messages.en.noReservationsDescription),
    ).toBeVisible();
  });

  it("RG-S1-10: hands the booking form the Property's business date", async () => {
    await show();
    expect(bookingDay).toHaveBeenCalledWith(PROPERTY.propertyId);
    expect(screen.getByTestId("booking-today")).toHaveTextContent("2020-01-02");
  });

  it("PP-S2-08: hands the booking form the plan the Property offers, or none", async () => {
    await show();
    expect(paymentPlanOffer).toHaveBeenCalledWith(PROPERTY.propertyId);
    expect(screen.getByTestId("booking-plan")).toHaveTextContent("TRY");
    cleanup();

    paymentPlanOffer.mockResolvedValue(null);
    await show();
    expect(screen.getByTestId("booking-plan")).toHaveTextContent("none");
  });

  it("RG-S3-04: with no Unit to sell, New reservation is disabled and says why", async () => {
    bookableUnits.mockResolvedValue([]);
    await show();

    const button = screen.getByRole("button", {
      name: messages.en.newReservation,
    });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(messages.en.noBookableUnit);
    expect(screen.queryByTestId("booking-today")).toBeNull();
    // Nobody here may manage rooms, so there is nowhere useful to send them.
    expect(
      screen.queryByRole("link", { name: messages.en.openRooms }),
    ).toBeNull();
  });

  it("RG-S3-04: somebody who may manage rooms is sent to Rooms, keeping the Property", async () => {
    bookableUnits.mockResolvedValue([]);
    held["accommodation.configure"] = [PROPERTY];
    await show();

    expect(permittedProperties).toHaveBeenCalledWith("accommodation.configure");
    expect(
      screen.getByRole("link", { name: messages.en.openRooms }),
    ).toHaveAttribute(
      "href",
      `${localizeHref("en", "rooms")}?property=${PROPERTY.propertyId}`,
    );
  });

  it("RG-S3-04: may manage rooms somewhere else is not a link here", async () => {
    bookableUnits.mockResolvedValue([]);
    held["accommodation.configure"] = [
      { ...PROPERTY, propertyId: "d9000004-0000-4000-8000-000000000009" },
    ];
    await show();
    expect(
      screen.queryByRole("link", { name: messages.en.openRooms }),
    ).toBeNull();
  });

  it("RG-S3-05: a viewer who may not book is offered no New reservation, whether or not there is a Unit to sell", async () => {
    held = {};
    await show();
    expect(permittedProperties).toHaveBeenCalledWith("front_desk.book");
    expect(screen.queryByTestId("booking-today")).toBeNull();

    cleanup();
    bookableUnits.mockResolvedValue([]);
    await show();
    expect(
      screen.queryByRole("button", { name: messages.en.newReservation }),
    ).toBeNull();
    expect(screen.queryByText(messages.en.noBookableUnit)).toBeNull();
  });

  it("RG-S3-05: may book at another Property is not an offer here", async () => {
    held = {
      "front_desk.book": [
        { ...PROPERTY, propertyId: "d9000004-0000-4000-8000-000000000009" },
      ],
    };
    await show();
    expect(screen.queryByTestId("booking-today")).toBeNull();
  });
});
