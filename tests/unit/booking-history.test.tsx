/**
 * A booking's own history, on its sheet (AB-DEF-06).
 *
 * Which changes exist and who may read them is the database's, through the
 * policies on `reservation_changes` and `stay_status_history`. What the sheet
 * decides is how each record reads: what it says changed, in whose words, and
 * that a read that failed is not shown as a booking nobody changed.
 */
import { cleanup, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BookingHistoryEntry } from "../../packages/ranza/reservations/src";
import { messages } from "../../apps/operator-workspace/src/messages";
import { supportedLocales } from "../../packages/i18n/src";

vi.mock("../../apps/operator-workspace/node_modules/server-only", () => ({}));
vi.mock("server-only", () => ({}));

const { BookingHistorySection } =
  await import("../../apps/operator-workspace/src/features/front-office/components/booking-history-section");
const { historyKindOf } =
  await import("../../apps/operator-workspace/src/features/front-office/booking-history");

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const BOOKING = "d0000009-0000-4000-8000-0000000000b1";
const PROPERTY = "d0000009-0000-4000-8000-000000000001";

const entry = (
  over: Partial<BookingHistoryEntry> & { byLabel?: string | null } = {},
) => ({
  id: "c1",
  at: "2026-12-05T09:30:00.000Z",
  kind: "amended" as const,
  by: "u1",
  byLabel: "ayse@hotel.example",
  fromStartsOn: "2026-12-10",
  toStartsOn: "2026-12-10",
  fromEndsOn: "2026-12-12",
  toEndsOn: "2026-12-12",
  fromUnit: "101",
  toUnit: "101",
  fromRateMinor: 150000,
  toRateMinor: 150000,
  rateCurrency: "TRY",
  fromExpectedArrival: null,
  toExpectedArrival: null,
  reasonKind: null,
  note: null,
  fromStatus: null,
  toStatus: null,
  ...over,
});

function show(
  response: Response | Promise<Response>,
  locale: "en" | "tr" | "ar" = "en",
) {
  const fetch = vi.fn(async () => response);
  vi.stubGlobal("fetch", fetch);
  render(
    <NextIntlClientProvider locale={locale} messages={messages[locale]}>
      <BookingHistorySection
        locale={locale}
        propertyId={PROPERTY}
        reservationId={BOOKING}
        timeZone="Europe/Istanbul"
      />
    </NextIntlClientProvider>,
  );
  return fetch;
}

const answer = (history: unknown[]) =>
  new Response(JSON.stringify({ history }));

describe("a booking's history", () => {
  it("AB-DEF-06: asks for this booking at this Property, fresh every time", async () => {
    const fetch = show(answer([entry()]));
    await screen.findByTestId("booking-history");
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain(`reservation=${BOOKING}`);
    expect(url).toContain(`property=${PROPERTY}`);
    expect(init.cache).toBe("no-store");
  });

  it("AB-DEF-06: says only what a change changed, with who and when on the Property's clock", async () => {
    show(
      answer([
        entry({
          toEndsOn: "2026-12-14",
          toUnit: "102",
          toRateMinor: 175000,
        }),
      ]),
    );
    const list = await screen.findByTestId("booking-history");
    expect(within(list).getByText("Booking changed")).toBeVisible();
    // 09:30Z is 12:30 in Istanbul.
    expect(within(list).getByText(/12:30/)).toBeVisible();
    expect(within(list).getByText(/ayse@hotel.example/)).toBeVisible();
    expect(within(list).getByText(/Departure: .* → .*14/)).toBeVisible();
    expect(within(list).getByText("Room: 101 → 102")).toBeVisible();
    expect(
      within(list).getByText(/Price: .*1,500\.00.* → .*1,750\.00/),
    ).toBeVisible();
    expect(within(list).queryByText(/Arrival:/)).toBeNull();
  });

  it("AB-DEF-06: a move names its reason and keeps its note", async () => {
    show(
      answer([
        entry({
          kind: "moved",
          toUnit: "205",
          reasonKind: "fault",
          note: "Shower broken",
        }),
      ]),
    );
    const list = await screen.findByTestId("booking-history");
    expect(within(list).getByText("Moved to another room")).toBeVisible();
    expect(
      within(list).getByText(`Reason: ${messages.en.moveReason.fault}`),
    ).toBeVisible();
    expect(within(list).getByText("Shower broken")).toBeVisible();
  });

  it("AB-DEF-06: a change the worker made says so, and a login no longer on the roster has no invented name", async () => {
    show(
      answer([
        entry({ id: "w", by: null, byLabel: null, kind: "reinstated" }),
        entry({ id: "g", by: "gone", byLabel: null }),
      ]),
    );
    const list = await screen.findByTestId("booking-history");
    expect(within(list).getByText(/System/)).toBeVisible();
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
  });

  it("AB-DEF-06: a booking nobody has changed draws nothing", async () => {
    show(answer([]));
    await vi.waitFor(() =>
      expect(screen.queryByTestId("booking-history")).toBeNull(),
    );
    expect(screen.queryByText(messages.en.bookingHistory.title)).toBeNull();
  });

  it("AB-DEF-06: a read that failed says so, and does not pass for an empty history", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    show(new Response(null, { status: 500 }));
    expect(
      await screen.findByText(messages.en.bookingHistory.readFailed),
    ).toBeVisible();
  });

  it.each(supportedLocales)("AB-DEF-06: speaks %s", async (locale) => {
    show(answer([entry({ kind: "moved", toUnit: "205" })]), locale);
    const list = await screen.findByTestId("booking-history");
    expect(
      within(list).getByText(messages[locale].bookingHistory.kind.moved),
    ).toBeVisible();
  });
});

describe("which act a change of a Stay's status was", () => {
  const stay = (fromStatus: string, toStatus: string) =>
    entry({ kind: "stay_status", fromStatus, toStatus });

  it.each([
    ["reserved", "in_house", "checked_in"],
    ["in_house", "departed", "checked_out"],
    ["departed", "in_house", "check_out_undone"],
    ["in_house", "reserved", "check_in_undone"],
    ["in_house", "cancelled", "stay_cancelled"],
    ["reserved", "cancelled", "stay_cancelled"],
    ["departed", "reserved", "status_changed"],
  ])("AB-DEF-06: %s → %s is %s", (from, to, kind) => {
    expect(historyKindOf(stay(from, to))).toBe(kind);
  });

  it("AB-DEF-06: a revision keeps the kind it was written with", () => {
    expect(historyKindOf(entry({ kind: "departure_changed" }))).toBe(
      "departure_changed",
    );
  });
});
