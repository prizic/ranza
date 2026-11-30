/**
 * How the Reservations list is narrowed and searched, and what its price column
 * says (RG-S4-08..10).
 *
 * Tabs narrow what is already on the page, so these are about which rows a tab
 * keeps and what its number says — including the two rows a tab must not keep:
 * a booking whose nights all passed unarrived, which belongs only under All,
 * and a late arrival, which belongs under Arriving.
 */
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReservationRow } from "../../packages/ranza/reservations/src";
import { formatMoney } from "../../packages/i18n/src";
import { messages } from "../../apps/operator-workspace/src/messages";
import { REACHES_EVERYTHING } from "../../apps/operator-workspace/src/features/front-office/reach";
import { inTab } from "../../apps/operator-workspace/src/features/front-office/reservation-tabs";

const { navigation } = vi.hoisted(() => ({
  navigation: () => ({
    usePathname: () => "/en/reservations",
    useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
    useSearchParams: () => new URLSearchParams(),
  }),
}));
vi.mock("../../apps/operator-workspace/src/server/guardian-contact", () => ({
  setGuardianAlerts: vi.fn(),
}));
vi.mock("next/navigation", navigation);
vi.mock(
  "../../apps/operator-workspace/node_modules/next/navigation",
  navigation,
);
vi.mock("../../apps/operator-workspace/src/server/front-office", () => ({
  checkInReservation: vi.fn(),
}));
// The booking sheet's invitation buttons are server actions it only calls.
vi.mock(
  "../../apps/operator-workspace/src/server/portal-invitation-actions",
  () => ({}),
);
// And its payment plan, whose add button calls a server action it only imports.
vi.mock(
  "../../apps/operator-workspace/src/server/payment-plan-actions",
  () => ({}),
);

const { ReservationsTable } =
  await import("../../apps/operator-workspace/src/features/front-office/components/reservations-table");

const TODAY = "2030-01-10";

const BASE: ReservationRow = {
  reservationId: "r",
  reference: "RZ-BASE",
  guestId: "g",
  guestName: "Ada Lovelace",
  guestEmail: null,
  guestPhone: null,
  stayType: "guest",
  status: "confirmed",
  startsOn: TODAY,
  endsOn: "2030-01-13",
  expectedArrival: null,
  unitId: "u",
  unitName: "101",
  roomName: null,
  unitType: "room",
  nightlyRateMinor: null,
  rateCurrency: null,
  mayCancel: false,
  mayMarkNoShow: false,
  mayReinstate: false,
  mayAmend: false,
  mayCheckIn: false,
  checkInBlocker: null,
  mayChangeStay: false,
  mayUndoCheckIn: false,
  stayId: null,
  stayStartsOn: null,
  folioId: null,
  overdueDays: 0,
  stayNights: null,
  totalMinor: null,
};

const ARRIVING = {
  ...BASE,
  reservationId: "r1",
  reference: "RZ-ARRIVING",
  guestName: "Grace Hopper",
  guestEmail: "grace@example.test",
  guestPhone: "+90 532 123 45 67",
};
const IN_HOUSE = {
  ...BASE,
  reservationId: "r2",
  reference: "RZ-INHOUSE",
  guestName: "Alan Turing",
  status: "checked_in" as const,
  startsOn: "2030-01-08",
};
const UPCOMING = {
  ...BASE,
  reservationId: "r3",
  reference: "RZ-UPCOMING",
  guestName: "Edsger Dijkstra",
  startsOn: "2030-01-20",
  endsOn: "2030-01-22",
};
const EXPIRED = {
  ...BASE,
  reservationId: "r4",
  reference: "RZ-EXPIRED",
  guestName: "Barbara Liskov",
  startsOn: "2030-01-01",
  endsOn: "2030-01-05",
};
const DEPARTING = {
  ...BASE,
  reservationId: "r_dep",
  reference: "RZ-DEPARTING",
  guestName: "Margaret Hamilton",
  status: "checked_in" as const,
  startsOn: "2030-01-05",
  endsOn: TODAY,
};
const ROWS = [ARRIVING, IN_HOUSE, UPCOMING, EXPIRED, DEPARTING];

function show(rows: ReservationRow[], today: string | null = TODAY) {
  render(
    <NextIntlClientProvider locale="en" messages={messages.en}>
      <ReservationsTable
        changing={null}
        locale="en"
        opening={null}
        propertyId="p1"
        reach={REACHES_EVERYTHING}
        reservations={rows}
        today={today}
      />
    </NextIntlClientProvider>,
  );
}

const tab = (name: RegExp) => screen.getByRole("tab", { name });
const pick = (name: RegExp) => fireEvent.mouseDown(tab(name), { button: 0 });
const listed = () =>
  screen
    .queryAllByText(/^RZ-/)
    .map((cell) => cell.textContent)
    .sort();

afterEach(cleanup);

describe("the Reservations list's tabs", () => {
  it("status_tabs_narrow_the_list_and_show_counts: each tab keeps its own rows and says how many", () => {
    show(ROWS);

    expect(tab(/^All/)).toHaveAttribute("aria-selected", "true");
    expect(listed()).toHaveLength(5);
    expect(tab(/^All/)).toHaveTextContent("5");
    expect(tab(/Arriving today/)).toHaveTextContent("1");
    expect(tab(/Departing today/)).toHaveTextContent("1");
    expect(tab(/In house/)).toHaveTextContent("2");
    expect(tab(/Overdue/)).toHaveTextContent("1");
    expect(tab(/Upcoming/)).toHaveTextContent("1");

    pick(/Arriving today/);
    expect(listed()).toEqual(["RZ-ARRIVING"]);
    pick(/Departing today/);
    expect(listed()).toEqual(["RZ-DEPARTING"]);
    pick(/In house/);
    expect(listed()).toEqual(["RZ-DEPARTING", "RZ-INHOUSE"]);
    pick(/Upcoming/);
    expect(listed()).toEqual(["RZ-UPCOMING"]);
    // Nobody arrived and its nights are gone: it is on no day's list, so it
    // is under Overdue, where it can be marked a no-show or cancelled.
    pick(/Overdue/);
    expect(listed()).toEqual(["RZ-EXPIRED"]);
    pick(/^All/);
    expect(listed()).toContain("RZ-EXPIRED");
  });

  it("an_overdue_stay_is_under_overdue_and_not_under_departing_today (RESERVATIONS-12)", () => {
    const overdue = {
      ...BASE,
      reservationId: "r_late",
      reference: "RZ-LATE",
      guestName: "Katherine Johnson",
      status: "checked_in" as const,
      startsOn: "2030-01-01",
      endsOn: "2030-01-09",
      overdueDays: 1,
    };
    show([DEPARTING, overdue]);

    expect(tab(/Departing today/)).toHaveTextContent("1");
    expect(tab(/Overdue/)).toHaveTextContent("1");
    pick(/Departing today/);
    expect(listed()).toEqual(["RZ-DEPARTING"]);
    pick(/Overdue/);
    expect(listed()).toEqual(["RZ-LATE"]);
    // Still in the house, and the word on its chip finds it.
    pick(/^All/);
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "overdue" },
    });
    expect(listed()).toEqual(["RZ-LATE"]);
  });

  it("a_booking_that_never_arrived_says_so_and_is_found_by_the_words (RESERVATIONS-07)", () => {
    show([EXPIRED]);
    expect(screen.getByText("Did not arrive · 9 days")).toBeVisible();
    expect(screen.getByText("Was due to arrive Jan 1, 2030")).toBeVisible();
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "did not arrive" },
    });
    expect(listed()).toEqual(["RZ-EXPIRED"]);
  });

  it("the_list_opens_on_who_the_desk_must_act_on_first (RESERVATIONS-15)", () => {
    show([EXPIRED, UPCOMING, IN_HOUSE, ARRIVING]);
    const order = screen.queryAllByText(/^RZ-/).map((cell) => cell.textContent);
    expect(order).toEqual([
      "RZ-ARRIVING",
      "RZ-EXPIRED",
      "RZ-INHOUSE",
      "RZ-UPCOMING",
    ]);
  });

  it("status_tabs_narrow_the_list_and_show_counts: an empty tab says so and All is still one press away", () => {
    show([UPCOMING]);
    pick(/Arriving today/);

    expect(
      screen.getByText(messages.en.reservationsTabEmpty.arriving),
    ).toBeVisible();
    expect(
      screen.getByText(messages.en.reservationsTabEmptyHint),
    ).toBeVisible();
    pick(/^All/);
    expect(listed()).toEqual(["RZ-UPCOMING"]);
  });

  it("status_tabs_narrow_the_list_and_show_counts: no list, no tabs; and no business date, no tabs to get wrong", () => {
    show([]);
    expect(screen.queryByRole("tab")).toBeNull();
    cleanup();
    show(ROWS, null);
    expect(screen.queryByRole("tab")).toBeNull();
    expect(listed()).toHaveLength(5);
  });

  it("status_tabs_narrow_the_list_and_show_counts: a late arrival is arriving, and a booking whose nights all passed is not", () => {
    const late = { ...BASE, startsOn: "2030-01-09", endsOn: "2030-01-12" };
    expect(inTab(late, "arriving", TODAY)).toBe(true);
    expect(inTab(EXPIRED, "arriving", TODAY)).toBe(false);
    expect(inTab(EXPIRED, "upcoming", TODAY)).toBe(false);
    expect(inTab({ ...BASE, endsOn: null }, "arriving", TODAY)).toBe(true);
    // Leaving today is not staying tonight.
    expect(
      inTab(
        { ...BASE, startsOn: "2030-01-08", endsOn: TODAY },
        "arriving",
        TODAY,
      ),
    ).toBe(false);
    expect(inTab({ ...BASE, status: "cancelled" }, "upcoming", TODAY)).toBe(
      false,
    );
    expect(inTab(DEPARTING, "departing", TODAY)).toBe(true);
    expect(inTab(IN_HOUSE, "departing", TODAY)).toBe(false);
    expect(inTab(ARRIVING, "departing", TODAY)).toBe(false);
  });

  it("status_tabs_narrow_the_list_and_show_counts: the counts do not move while somebody searches", () => {
    show(ROWS);
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "Grace" },
    });
    expect(listed()).toEqual(["RZ-ARRIVING"]);
    expect(tab(/^All/)).toHaveTextContent("5");
  });

  it("departure_indicator_badge: shows due today badge for in-house stay ending today", () => {
    const overdue = {
      ...BASE,
      reservationId: "r_overdue",
      reference: "RZ-OVERDUE",
      guestName: "Katherine Johnson",
      status: "checked_in" as const,
      startsOn: "2030-01-01",
      endsOn: "2030-01-09",
      overdueDays: 4,
    };
    show([DEPARTING, overdue]);
    expect(screen.getByText(messages.en.dueToday)).toBeVisible();
    expect(screen.getByText("Overdue · 4 days")).toBeVisible();
    expect(screen.getByText("Was due Jan 9, 2030")).toBeVisible();
  });
});

describe("a booking or check-in the desk has just made", () => {
  function showTabbed(rows: ReservationRow[]) {
    const view = (list: ReservationRow[]) => (
      <NextIntlClientProvider locale="en" messages={messages.en}>
        <ReservationsTable
          changing={null}
          locale="en"
          propertyId="p1"
          reach={REACHES_EVERYTHING}
          reservations={list}
          today={TODAY}
        />
      </NextIntlClientProvider>
    );
    const { rerender } = render(view(rows));
    return (list: ReservationRow[]) => rerender(view(list));
  }
  const rowOf = (reference: string) =>
    screen.getByText(reference).closest("tr") as HTMLElement;

  it("a_booking_or_check_in_just_made_is_never_hidden_by_a_tab: a new booking under another tab returns the list to All, marked", () => {
    const reread = showTabbed([IN_HOUSE]);
    pick(/In house/);
    expect(tab(/In house/)).toHaveAttribute("aria-selected", "true");

    // A booking for next week is not in house: without this it would vanish.
    reread([IN_HOUSE, UPCOMING]);
    expect(tab(/^All/)).toHaveAttribute("aria-selected", "true");
    expect(rowOf("RZ-UPCOMING")).toHaveClass("ring-primary/30");
    expect(rowOf("RZ-INHOUSE")).not.toHaveClass("ring-primary/30");
  });

  it("a_booking_or_check_in_just_made_is_never_hidden_by_a_tab: a check-in on Arriving today keeps its row in view", () => {
    const reread = showTabbed([ARRIVING]);
    pick(/Arriving today/);
    expect(listed()).toEqual(["RZ-ARRIVING"]);

    reread([{ ...ARRIVING, status: "checked_in" }]);
    expect(tab(/^All/)).toHaveAttribute("aria-selected", "true");
    expect(rowOf("RZ-ARRIVING")).toHaveClass("ring-primary/30");
  });

  it("a_booking_or_check_in_just_made_is_never_hidden_by_a_tab: a re-read with nothing new leaves the tab and marks alone", () => {
    const reread = showTabbed([ARRIVING, UPCOMING]);
    pick(/Upcoming/);

    reread([{ ...ARRIVING }, { ...UPCOMING }]);
    expect(tab(/Upcoming/)).toHaveAttribute("aria-selected", "true");
    expect(listed()).toEqual(["RZ-UPCOMING"]);
    expect(rowOf("RZ-UPCOMING")).not.toHaveClass("ring-primary/30");
  });

  it("a_booking_or_check_in_just_made_is_never_hidden_by_a_tab: choosing a tab clears the mark", () => {
    const reread = showTabbed([IN_HOUSE]);
    reread([IN_HOUSE, UPCOMING]);
    expect(rowOf("RZ-UPCOMING")).toHaveClass("ring-primary/30");
    pick(/Upcoming/);
    expect(rowOf("RZ-UPCOMING")).not.toHaveClass("ring-primary/30");
  });
});

describe("searching the Reservations list", () => {
  const search = (value: string) =>
    fireEvent.change(screen.getByRole("searchbox"), { target: { value } });

  it("search_matches_a_guests_phone_and_email: finds the row by either", () => {
    show(ROWS);
    search("grace@example");
    expect(listed()).toEqual(["RZ-ARRIVING"]);
    search("+90 532");
    expect(listed()).toEqual(["RZ-ARRIVING"]);
  });

  it("search_matches_a_guests_phone_and_email: a number typed without the spaces it was written with still matches", () => {
    show(ROWS);
    search("5321234567");
    expect(listed()).toEqual(["RZ-ARRIVING"]);
    search("0000");
    expect(listed()).toEqual([]);
  });

  it("search_matches_a_guests_phone_and_email: a telephone stored in Arabic-Indic digits is found by ordinary ones", () => {
    show([{ ...ARRIVING, guestPhone: "+٩٠ ٥٣٢ ١٢٣ ٤٥ ٦٧" }, IN_HOUSE]);
    search("5321234567");
    expect(listed()).toEqual(["RZ-ARRIVING"]);
  });

  it("search_matches_a_guests_phone_and_email: the row shows the phone beside the email", () => {
    show(ROWS);
    const row = screen.getByText("RZ-ARRIVING").closest("tr")!;
    expect(within(row).getByText("grace@example.test")).toBeVisible();
    expect(within(row).getByText("+90 532 123 45 67")).toBeVisible();
  });

  it("search_matches_unit_type_status_and_dates: finds rows by unit type, status, or date", () => {
    const SUITE_ROW = {
      ...BASE,
      reservationId: "r_suite",
      reference: "RZ-SUITE",
      guestName: "Claude Shannon",
      unitType: "suite" as const,
      status: "confirmed" as const,
      startsOn: "2030-02-01",
      endsOn: "2030-02-05",
    };
    show([...ROWS, SUITE_ROW]);

    // Search by unit type
    search("suite");
    expect(listed()).toEqual(["RZ-SUITE"]);

    // Search by status
    search("checked in");
    expect(listed()).toEqual(["RZ-DEPARTING", "RZ-INHOUSE"]);

    // Search by date
    search("Feb 1");
    expect(listed()).toEqual(["RZ-SUITE"]);
  });
});

describe("the Reservations list's price column", () => {
  const money = (minor: number) => formatMoney(minor, "TRY", "en");
  const priced = {
    ...BASE,
    nightlyRateMinor: 12_500,
    rateCurrency: "TRY",
  };
  const row = (reference: string) =>
    screen.getByText(reference).closest("tr") as HTMLElement;

  it("the_price_column_shows_the_total_for_the_stay: a priced booking says nights and total, with the stamped rate beneath", () => {
    show([
      {
        ...priced,
        reference: "RZ-TOTAL",
        stayNights: 3,
        totalMinor: 37_500,
      },
    ]);
    const cell = row("RZ-TOTAL");
    expect(
      within(cell).getByText(
        new RegExp(`3 nights: .*${money(37_500).replace(/\s/g, ".")} in total`),
      ),
    ).toBeVisible();
    expect(within(cell).getByText(/\/ night/)).toBeVisible();
  });

  it("the_price_column_shows_the_total_for_the_stay: a late arrival is totalled on the nights slept, not the nights booked", () => {
    show([
      {
        ...priced,
        reference: "RZ-LATE",
        status: "checked_in",
        startsOn: "2030-01-09",
        endsOn: "2030-01-12",
        stayId: "s",
        stayStartsOn: "2030-01-10",
        stayNights: 2,
        totalMinor: 25_000,
      },
    ]);
    const cell = row("RZ-LATE");
    expect(within(cell).getByText(/2 nights: /)).toBeVisible();
    expect(within(cell).queryByText(/3 nights/)).toBeNull();
  });

  it("a_late_arrivals_period_starts_when_the_stay_did: the period agrees with the nights in the total", () => {
    show([
      {
        ...priced,
        reference: "RZ-PERIOD",
        status: "checked_in",
        startsOn: "2030-01-09",
        endsOn: "2030-01-12",
        stayId: "s",
        stayStartsOn: "2030-01-10",
        stayNights: 2,
        totalMinor: 25_000,
      },
      {
        ...priced,
        reference: "RZ-BOOKED",
        startsOn: "2030-01-09",
        endsOn: "2030-01-12",
        stayNights: 3,
        totalMinor: 37_500,
      },
    ]);
    // Arrived on the 10th: the booking's 9th is not where the stay began.
    expect(within(row("RZ-PERIOD")).getByText(/Jan 10/)).toBeVisible();
    expect(within(row("RZ-PERIOD")).queryByText(/Jan 9/)).toBeNull();
    // Not arrived yet: the booking's own dates are all there is.
    expect(within(row("RZ-BOOKED")).getByText(/Jan 9/)).toBeVisible();
  });

  it("the_price_column_shows_the_total_for_the_stay: open-ended and unpriced bookings claim no total", () => {
    show([
      { ...priced, reference: "RZ-OPEN", endsOn: null },
      { ...BASE, reference: "RZ-FREE" },
    ]);
    expect(within(row("RZ-OPEN")).queryByText(/in total/)).toBeNull();
    expect(within(row("RZ-OPEN")).getByText(/\/ night/)).toBeVisible();
    expect(
      within(row("RZ-FREE")).getByText(messages.en.bookedUnpriced),
    ).toBeVisible();
    expect(within(row("RZ-FREE")).queryByText(/in total/)).toBeNull();
  });
});

describe("a link to a booking the list does not hold (A-03)", () => {
  function showLinked(link: { opening?: string; changing?: string }) {
    render(
      <NextIntlClientProvider locale="en" messages={messages.en}>
        <ReservationsTable
          changing={link.changing ?? null}
          locale="en"
          opening={link.opening ?? null}
          propertyId="p1"
          reach={REACHES_EVERYTHING}
          reservations={ROWS}
          today={TODAY}
        />
      </NextIntlClientProvider>,
    );
  }
  const notice = () => screen.queryByTestId("booking-link-notice");

  it("A-03: says an opened booking is not on the list, rather than showing a plain list", () => {
    showLinked({ opening: "r_ended_long_ago" });
    expect(notice()).toHaveTextContent(messages.en.bookingNotOnList);
  });

  it("A-03: says a booking to change can no longer be changed", () => {
    showLinked({ changing: "r_gone" });
    expect(notice()).toHaveTextContent(messages.en.bookingNoLongerChangeable);
  });

  it("A-03: says the same of a booking that is listed but no longer changeable", () => {
    showLinked({ changing: UPCOMING.reservationId });
    expect(notice()).toHaveTextContent(messages.en.bookingNoLongerChangeable);
  });

  it("A-03: says nothing when the booking is on the list", () => {
    showLinked({ opening: UPCOMING.reservationId });
    expect(notice()).toBeNull();
  });

  it("A-03: says nothing of a booking that can be changed, and opens it", () => {
    render(
      <NextIntlClientProvider locale="en" messages={messages.en}>
        <ReservationsTable
          changing={UPCOMING.reservationId}
          locale="en"
          opening={null}
          propertyId="p1"
          reach={REACHES_EVERYTHING}
          reservations={[{ ...UPCOMING, mayAmend: true }]}
          today={TODAY}
        />
      </NextIntlClientProvider>,
    );
    expect(notice()).toBeNull();
  });

  it("A-03: says nothing when no link named a booking", () => {
    showLinked({});
    expect(notice()).toBeNull();
  });
});
