/**
 * The Close the day screen, rendered: what it offers, and what it never says.
 *
 * The browser suite presses the buttons against a real database. These are the
 * interface rows it would take a second signed-in account to reach — a viewer
 * without `front_desk.close_day` — and the ones worth asserting in every
 * language rather than one: nothing on the screen promises Accounting, or says
 * a close cannot be undone (CD-S1-46).
 */
import type { ReactNode } from "react";
import { readFileSync } from "node:fs";
import {
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { messages } from "../../apps/operator-workspace/src/messages";
import {
  REACHES_EVERYTHING,
  type FrontDeskReach,
} from "../../apps/operator-workspace/src/features/front-office/reach";
import type { CloseTheDay } from "../../packages/ranza/business-day/src";
import {
  supportedLocales,
  type SupportedLocale,
} from "../../packages/i18n/src";

// The server actions, which these components only call. Reaching them would
// drag in the composition root and a database connection.
vi.mock("../../apps/operator-workspace/src/server/close-day", () => ({
  closeBusinessDay: vi.fn(),
  closeWaitingDays: vi.fn(),
  reopenBusinessDay: vi.fn(),
}));
// The in-place check-out reads the Departures list over the network; its own
// behaviour is proven in the browser suite, here it is a button in its place.
vi.mock(
  "../../apps/operator-workspace/src/features/front-office/components/close-day-check-out",
  () => ({
    CloseDayCheckOut: () => <button type="button">Check out</button>,
  }),
);
vi.mock("../../apps/operator-workspace/src/server/front-office", () => ({
  cancelBooking: vi.fn(),
  changeBooking: vi.fn(),
  changeDeparture: vi.fn(),
  markNoShow: vi.fn(),
}));
// Next lives in the workspace's own node_modules, so it is mocked by that path:
// the bare specifier would not resolve from here, and the component would get
// the real router, which throws outside a mounted app.
vi.mock("../../apps/operator-workspace/node_modules/next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("../../apps/operator-workspace/node_modules/next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

const { useWorkspaceNav } =
  await import("../../apps/operator-workspace/src/lib/nav");
const { CloseDayView } =
  await import("../../apps/operator-workspace/src/features/front-office/components/close-day-view");

const DUE: CloseTheDay = {
  propertyId: "d9000005-0000-4000-8000-000000000001",
  timezone: "Europe/Istanbul",
  today: "2026-09-24",
  cutoff: "04:00",
  dayToClose: "2026-09-23",
  waiting: 1,
  waitingDays: [{ date: "2026-09-23", openItems: 0 }],
  checklistDay: "2026-09-23",
  notArrived: [],
  notDeparted: [],
  foliosLeftOpen: [],
  nightsToCharge: { nights: 3, amountMinor: 450000, currency: "TRY" },
  nightsNotCharged: [],
  mayClose: true,
  mayReopen: false,
  recent: [],
};

function show(
  day: CloseTheDay,
  locale: SupportedLocale = "en",
  reach: FrontDeskReach = REACHES_EVERYTHING,
  arrivalsHref:
    string | null = `/${locale}/arrivals?property=${day.propertyId}`,
) {
  cleanup();
  render(
    <NextIntlClientProvider locale={locale} messages={messages[locale]}>
      <CloseDayView
        arrivalsHref={arrivalsHref}
        day={day}
        locale={locale}
        reach={reach}
        scope={{
          organizationId: "org-1",
          propertyId: day.propertyId,
          userId: "user-1",
        }}
      />
    </NextIntlClientProvider>,
  );
}

afterEach(() => {
  cleanup();
});

describe("who is offered the close", () => {
  it("offers the close to a viewer who holds close_day", () => {
    show(DUE);
    expect(
      screen.getByRole("button", { name: /^Close Wednesday/ }),
    ).toBeTruthy();
  });

  it("the close is not offered to a viewer without the permission", () => {
    show({ ...DUE, mayClose: false });
    expect(screen.queryByRole("button", { name: /^Close / })).toBeNull();
    expect(
      screen.getByText(/closing it needs the Close the day permission/),
    ).toBeTruthy();
  });
});

describe("room nights (ADR 0038)", () => {
  it("the_close_screen_says_what_the_close_will_charge", () => {
    show(DUE);
    expect(
      screen.getByText(/charges every Guest in house that night/),
    ).toBeTruthy();
    expect(screen.getByText(/^3 nights to charge · .*4,500\.00$/)).toBeTruthy();
    expect(screen.getByText("Every Guest night will be charged.")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Close / })).toBeTruthy();
  });

  it("the_close_screen_lists_nights_it_will_not_charge", () => {
    show({
      ...DUE,
      nightsNotCharged: [
        {
          stayId: "d9000005-0000-4000-8000-000000000030",
          reservationId: null,
          reference: null,
          guestName: "Kerem Yılmaz",
          unitName: "104",
          roomName: null,
          reason: "unpriced",
        },
      ],
    });
    expect(screen.getByText("Kerem Yılmaz")).toBeTruthy();
    expect(screen.getByText(/No price on the booking/)).toBeTruthy();
    // Listed, and still offered: a night that cannot be charged never blocks.
    expect(screen.getByRole("button", { name: /^Close / })).toBeTruthy();
  });

  it("the amount is for those who may see money", () => {
    show({
      ...DUE,
      nightsToCharge: { nights: 3, amountMinor: null, currency: "TRY" },
    });
    expect(screen.getByText("3 nights to charge")).toBeTruthy();
    expect(screen.queryByText(/4,500/)).toBeNull();
  });

  it("while no day waits, tonight is charged when today closes", () => {
    show({
      ...DUE,
      dayToClose: null,
      waiting: 0,
      waitingDays: [],
      checklistDay: "2026-09-24",
      nightsToCharge: null,
    });
    expect(
      screen.getByText(/Tonight is charged when today closes/),
    ).toBeTruthy();
    expect(screen.queryByText(/to charge/)).toBeNull();
  });

  for (const locale of supportedLocales) {
    it(`every reason a night is not charged reads in ${locale}`, () => {
      const reasons = [
        "unpriced",
        "no_folio",
        "folio_closed",
        "currency",
        "billing_unavailable",
      ] as const;
      show(
        {
          ...DUE,
          nightsNotCharged: reasons.map((reason, n) => ({
            stayId: `d9000005-0000-4000-8000-00000000004${n}`,
            reservationId: null,
            reference: null,
            guestName: `Guest ${n}`,
            unitName: `10${n}`,
            roomName: null,
            reason,
          })),
        },
        locale,
      );
      for (const reason of reasons) {
        expect(
          screen.getByText(
            new RegExp(messages[locale].closeDay.notChargedReason[reason]),
          ),
        ).toBeTruthy();
      }
    });
  }
});

describe("a day still being worked", () => {
  it("a day still being worked says when it can close", () => {
    show({
      ...DUE,
      dayToClose: null,
      waiting: 0,
      waitingDays: [],
      checklistDay: "2026-09-24",
    });
    expect(screen.getByText(/ is still open$/)).toBeTruthy();
    expect(screen.getByText(/can be closed after 04:00/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Close / })).toBeNull();
  });
});

describe("what the screen never says", () => {
  // The words for Accounting, and for "cannot be undone", in each language.
  const promises: Record<SupportedLocale, RegExp> = {
    en: /accounting|cannot be undone/i,
    tr: /muhasebe|geri alınamaz/i,
    ar: /المحاسبة|لا يمكن التراجع عن الإغلاق/,
  };

  for (const locale of supportedLocales) {
    it(`the screen promises nothing that is not built, in ${locale}`, () => {
      show(
        {
          ...DUE,
          waiting: 3,
          foliosLeftOpen: [
            {
              stayId: "d9000005-0000-4000-8000-000000000002",
              folioId: "d9000005-0000-4000-8000-000000000003",
              guestName: "Ada Lovelace",
              departedOn: "2026-09-22",
              unitName: "101",
              roomName: null,
              balanceMinor: 4500,
              currency: "TRY",
            },
          ],
        },
        locale,
      );
      expect(document.body.textContent).not.toMatch(promises[locale]);
    });
  }
});

const ARRIVAL = {
  reservationId: "d9000005-0000-4000-8000-000000000010",
  reference: "R1234567",
  guestName: "Ayşe Yılmaz",
  status: "confirmed" as const,
  startsOn: "2026-09-23",
  endsOn: "2026-09-26",
  unitName: "101",
  roomName: null,
  arrivable: true,
  expected: false,
  mayMarkNoShow: true,
  mayCancel: true,
};

const DEPARTURE = {
  stayId: "d9000005-0000-4000-8000-000000000011",
  reservationId: null,
  reference: null,
  guestName: null,
  startsOn: "2026-09-20",
  endsOn: "2026-09-23",
  unitName: "103",
  roomName: null,
  overdueDays: 1,
  priced: false,
  mayAmend: false,
  mayCheckOut: true,
};

/**
 * Opens a row's menu the way a mouse does, and names what it offers. Not by
 * keyboard: Radix then moves focus to the first item by measuring the layout,
 * which jsdom does not have.
 */
function menuFor(guest: string): string[] {
  const trigger = screen.getByRole("button", {
    name: new RegExp(`More actions for .*${guest}`),
  });
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
  return screen
    .queryAllByRole("menuitem")
    .map((item) => item.textContent ?? "");
}

describe("what the day shows", () => {
  it("a backlog names the oldest day and how many wait", () => {
    show({
      ...DUE,
      dayToClose: "2026-09-21",
      checklistDay: "2026-09-21",
      waiting: 3,
      waitingDays: [
        { date: "2026-09-21", openItems: 0 },
        { date: "2026-09-22", openItems: 0 },
        { date: "2026-09-23", openItems: 0 },
      ],
    });
    expect(
      screen.getByText("Monday, September 21, 2026 is ready to close"),
    ).toBeTruthy();
    expect(screen.getByText("3 days waiting")).toBeTruthy();
    expect(
      screen.getByText(
        /^3 days are waiting to be closed, Sep 21, 2026 to Sep 23, 2026\. The oldest, Sep 21, 2026, was 3 days ago and closes first\.$/,
      ),
    ).toBeTruthy();
  });

  it("a quiet day offers close without a reason, every step reading done", () => {
    show(DUE);
    expect(screen.getAllByText("Done")).toHaveLength(2);
    expect(screen.queryByText(/ open$/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Close / }));
    expect(
      screen.getByRole("heading", { name: /Nothing is left open|Close / }),
    ).toBeTruthy();
    expect(screen.getAllByText(/Nothing is left open/).length).toBeGreaterThan(
      0,
    );
    expect(screen.queryByLabelText("Reason")).toBeNull();
  });

  it("recent closes say who or that it was automatic, with their counts", () => {
    show({
      ...DUE,
      recent: [
        {
          closeId: "d9000005-0000-4000-8000-000000000020",
          businessDate: "2026-09-22",
          closedAt: new Date("2026-09-23T04:01:00Z"),
          closedBy: null,
          automatic: true,
          arrived: 4,
          departed: 7,
          nightsOccupied: 31,
          foliosLeftOpen: 2,
          leftOpen: 1,
          reason: "Guest arriving late",
          roomNightsCharged: 29,
          roomRevenueMinor: 4350000,
          roomRevenueCurrency: "TRY",
          roomNightsNotCharged: 2,
        },
      ],
    });
    // The table, not the cards the same closes become on a phone.
    const row = within(screen.getByRole("table"))
      .getByText("Automatically")
      .closest("tr");
    const cells = Array.from(row?.querySelectorAll("td") ?? []).map(
      (cell) => cell.textContent,
    );
    expect(cells.slice(0, 5)).toEqual([
      "Sep 22, 2026",
      "Automatically",
      "4",
      "7",
      "31",
    ]);
    expect(cells[5]).toMatch(/^29 · .*43,500\.002 not charged$/);
    expect(cells.slice(6)).toEqual(["1", "2"]);
  });

  it("folios left open are listed with their balance", () => {
    show({
      ...DUE,
      foliosLeftOpen: [
        {
          stayId: "d9000005-0000-4000-8000-000000000002",
          folioId: "d9000005-0000-4000-8000-000000000003",
          guestName: "Ada Lovelace",
          departedOn: "2026-09-22",
          unitName: "101",
          roomName: null,
          balanceMinor: 4500,
          currency: "TRY",
        },
      ],
    });
    expect(screen.getByText(/45\.00/)).toBeTruthy();
    expect(screen.getByText("Does not hold up the close")).toBeTruthy();
  });
});

describe("open items offer the commands that resolve them", () => {
  it("links a booking still arriving to arrivals, and checks a Guest past departure out in place", () => {
    show({ ...DUE, notArrived: [ARRIVAL], notDeparted: [DEPARTURE] });
    expect(
      screen.getByRole("link", { name: "Open arrivals" }).getAttribute("href"),
    ).toBe(`/en/arrivals?property=${DUE.propertyId}`);
    expect(screen.getByRole("button", { name: "Check out" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Open departures" })).toBeNull();
  });

  it("a_viewer_who_may_not_check_out_is_told_which_roles_may", () => {
    show({
      ...DUE,
      notDeparted: [{ ...DEPARTURE, mayCheckOut: false, mayAmend: false }],
    });
    expect(screen.queryByRole("button", { name: "Check out" })).toBeNull();
    expect(
      screen.getByText(/Checking out needs the Front desk, Manager or Owner/),
    ).toBeTruthy();
  });

  it("an_arrival_expected_today_is_not_late_and_offers_no_no_show", () => {
    show({ ...DUE, notArrived: [{ ...ARRIVAL, expected: true }] });
    expect(screen.getByText("Expected · not late yet")).toBeTruthy();
    expect(menuFor("Ayşe")).not.toContain("Mark as no-show");
  });

  it("an_overdue_guest_is_extended_from_the_checklist, by someone who may", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ kind: "refused" }))),
    );
    show({ ...DUE, notDeparted: [DEPARTURE] });
    expect(screen.queryByRole("button", { name: "Extend" })).toBeNull();
    cleanup();

    show({ ...DUE, notDeparted: [{ ...DEPARTURE, mayAmend: true }] });
    fireEvent.click(screen.getByRole("button", { name: "Extend" }));
    expect(
      await screen.findByRole("dialog", { name: "Change departure" }),
    ).toBeTruthy();
    vi.unstubAllGlobals();
  });

  it("does not link a booking that can no longer be checked in", () => {
    show({ ...DUE, notArrived: [{ ...ARRIVAL, arrivable: false }] });
    expect(screen.queryByRole("link", { name: "Open arrivals" })).toBeNull();
  });

  it("offers a no-show and a cancellation only to a viewer holding front_desk.cancel", () => {
    show({ ...DUE, notArrived: [ARRIVAL] });
    expect(menuFor("Ayşe")).toEqual(
      expect.arrayContaining(["Mark as no-show", "Cancel booking"]),
    );

    show({
      ...DUE,
      notArrived: [{ ...ARRIVAL, mayCancel: false, mayMarkNoShow: false }],
    });
    const offered = menuFor("Ayşe");
    expect(offered).not.toContain("Mark as no-show");
    expect(offered).not.toContain("Cancel booking");
  });
});

describe("the dialog promises nothing that is not built either", () => {
  const promises: Record<SupportedLocale, RegExp> = {
    en: /accounting|cannot be undone/i,
    tr: /muhasebe|geri alınamaz/i,
    ar: /المحاسبة|لا يمكن التراجع عن الإغلاق/,
  };

  for (const locale of supportedLocales) {
    it(`the close dialog says who can reopen a closed day, and that it is the latest only, in ${locale}`, () => {
      show({ ...DUE, notArrived: [ARRIVAL] }, locale);
      fireEvent.click(screen.getAllByRole("button")[0]!);
      const dialog = screen.getByRole("dialog");
      expect(dialog.textContent).toContain(messages[locale].closeDay.final);
      expect(document.body.textContent).not.toMatch(promises[locale]);
    });
  }
});

describe("Arabic mirrors by construction", () => {
  // A physical utility is what does not mirror. Logical ones — ps, pe, ms, me,
  // start, end, text-start — are the only direction the screen may name.
  const physical =
    /\b(?:[mp][lr]|left|right|text-left|text-right|rounded-[lr]|border-[lr])-?\S*/;

  for (const file of ["close-day-view.tsx", "close-day-dialog.tsx"]) {
    it(`the close the day screen mirrors in Arabic: ${file} names no physical side`, () => {
      const source = readFileSync(
        `apps/operator-workspace/src/features/front-office/components/${file}`,
        "utf8",
      );
      const classes = [...source.matchAll(/className="([^"]*)"/g)]
        .flatMap((match) => match[1]!.split(/\s+/))
        .filter((token) => physical.test(token));
      expect(classes).toEqual([]);
    });
  }
});

describe("where the screen lives", () => {
  function railLinks(reachable: string[]): string[] {
    const { result } = renderHook(
      () => useWorkspaceNav("en", reachable, undefined),
      {
        wrapper: ({ children }: { children: ReactNode }) => (
          <NextIntlClientProvider locale="en" messages={messages.en}>
            {children}
          </NextIntlClientProvider>
        ),
      },
    );
    return result.current.flatMap((entry) =>
      "children" in entry && entry.children
        ? entry.children.map((child) => child.href)
        : "href" in entry && entry.href
          ? [entry.href]
          : [],
    );
  }

  it("close the day is in the rail where the front desk is, and absent where it is not", () => {
    expect(railLinks(["today", "close-day"])).toContain("/en/close-day");
    expect(railLinks(["today"])).not.toContain("/en/close-day");
  });
});

describe("the links out of the checklist follow what the viewer can open (audit 2026-11-07, A-06)", () => {
  const LEFT_OPEN = {
    stayId: "d9000005-0000-4000-8000-000000000002",
    folioId: "d9000005-0000-4000-8000-000000000003",
    guestName: "Ada Lovelace",
    departedOn: "2026-09-22",
    unitName: "101",
    roomName: null,
    balanceMinor: 4500,
    currency: "TRY",
  };
  const UNCHARGED = {
    stayId: "d9000005-0000-4000-8000-000000000030",
    reservationId: "d9000005-0000-4000-8000-000000000031",
    reference: "RZ-1",
    guestName: "Kerem Yılmaz",
    unitName: "104",
    roomName: null,
    reason: "unpriced" as const,
  };

  it("offers the Folio and the booking where the viewer may open them", () => {
    show({
      ...DUE,
      foliosLeftOpen: [LEFT_OPEN],
      nightsNotCharged: [UNCHARGED],
    });

    expect(screen.getByRole("link", { name: "Open Folio" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Open booking/ })).toBeTruthy();
  });

  it("offers neither to a viewer who holds close_day and nothing else", () => {
    show(
      { ...DUE, foliosLeftOpen: [LEFT_OPEN], nightsNotCharged: [UNCHARGED] },
      "en",
      {
        rooms: false,
        folio: false,
        housekeeping: false,
        reservations: false,
        departures: false,
      },
    );

    expect(screen.queryByRole("link", { name: "Open Folio" })).toBeNull();
    expect(screen.queryByRole("link", { name: /Open booking/ })).toBeNull();
    // The line itself stays: it is what holds the day open.
    expect(screen.getByText("Kerem Yılmaz")).toBeTruthy();
  });

  it("offers no Open arrivals where Arrivals does not open", () => {
    show({ ...DUE, notArrived: [ARRIVAL] }, "en", REACHES_EVERYTHING, null);

    expect(screen.queryByRole("link", { name: "Open arrivals" })).toBeNull();
    expect(screen.getByText("Ayşe Yılmaz")).toBeTruthy();
  });
});

describe("a line that holds the day open names its booking (audit 2026-11-07, A-05)", () => {
  const BOOKING = `/en/reservations?property=${DUE.propertyId}&open=${ARRIVAL.reservationId}`;
  const STAYING = {
    ...DEPARTURE,
    reservationId: "d9000005-0000-4000-8000-000000000012",
    guestName: "Mehmet Demir",
  };

  it("A-05: the Guest not yet arrived and the Guest not yet gone both open their booking", () => {
    show({ ...DUE, notArrived: [ARRIVAL], notDeparted: [STAYING] });

    expect(
      screen.getByRole("link", { name: "Ayşe Yılmaz" }).getAttribute("href"),
    ).toBe(BOOKING);
    expect(
      screen.getByRole("link", { name: "Mehmet Demir" }).getAttribute("href"),
    ).toBe(
      `/en/reservations?property=${DUE.propertyId}&open=${STAYING.reservationId}`,
    );
  });

  it("A-05: a Guest with no booking behind the Stay stays plain text", () => {
    show({ ...DUE, notDeparted: [{ ...STAYING, reservationId: null }] });

    expect(screen.getByText("Mehmet Demir")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Mehmet Demir" })).toBeNull();
  });

  it("A-05: no booking link to a viewer who cannot open Reservations", () => {
    show({ ...DUE, notArrived: [ARRIVAL], notDeparted: [STAYING] }, "en", {
      ...REACHES_EVERYTHING,
      reservations: false,
    });

    expect(screen.queryByRole("link", { name: "Ayşe Yılmaz" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Mehmet Demir" })).toBeNull();
  });

  it("A-05: the row's menu opens the reservation and promises no room it cannot select", () => {
    show({ ...DUE, notArrived: [ARRIVAL] });
    menuFor("Ayşe");

    // The test's link stand-in drops the menu-item role, so these are found by
    // their words.
    expect(
      screen
        .getByText(messages.en.openReservation)
        .closest("a")
        ?.getAttribute("href"),
    ).toBe(BOOKING);
    expect(screen.queryByText(messages.en.showOnRoomMap)).toBeNull();
  });

  describe("reopening the latest closed day (CD-DEF-02)", () => {
    const LATEST = {
      closeId: "d9000005-0000-4000-8000-000000000021",
      businessDate: "2026-09-22",
      closedAt: new Date("2026-09-23T04:01:00Z"),
      closedBy: "deniz@example.test",
      automatic: false,
      arrived: 1,
      departed: 1,
      nightsOccupied: 3,
      foliosLeftOpen: 0,
      leftOpen: 0,
      reason: null,
      roomNightsCharged: 3,
      roomRevenueMinor: null,
      roomRevenueCurrency: null,
      roomNightsNotCharged: 0,
    };

    it("is offered once, for the latest close, to a viewer who may", () => {
      show({
        ...DUE,
        mayReopen: true,
        recent: [
          LATEST,
          { ...LATEST, closeId: "x", businessDate: "2026-09-21" },
        ],
      });
      const buttons = screen.getAllByRole("button", { name: /^Reopen / });
      expect(buttons).toHaveLength(1);
      expect(buttons[0]).toHaveTextContent("Reopen Sep 22");
    });

    it("is not offered to a viewer who may not, or when nothing is closed", () => {
      show({ ...DUE, mayReopen: false, recent: [LATEST] });
      expect(screen.queryByRole("button", { name: /^Reopen / })).toBeNull();
      cleanup();
      show({ ...DUE, mayReopen: true, recent: [] });
      expect(screen.queryByRole("button", { name: /^Reopen / })).toBeNull();
    });
  });
});
