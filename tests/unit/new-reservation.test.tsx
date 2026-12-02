/**
 * The booking form's limits are the database's limits.
 *
 * `NewReservationDialog` restates `GUEST_DETAILS` rather than importing it,
 * because nothing outside `src/server/` may import a Ranza module and that rule
 * has a fixture proving it fires (ADR 0007). A restated constant is a constant
 * that drifts, so this is the thing that notices: the form's `maxLength` and
 * the check constraints' own bounds are asserted against each other.
 *
 * Only the lengths. Whether a name is acceptable is `guests_full_name_check`'s
 * answer and `identifyGuestWithin`'s, both of which have their own tests; what
 * a form can get wrong on its own is letting somebody type past a limit and
 * then telling them the booking was refused.
 */
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ComponentProps } from "react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { DirectionProvider } from "../../packages/ui/src";
import { directionFor } from "../../packages/i18n/src";
import {
  GUEST_DETAILS,
  GUEST_PARTICULARS,
} from "../../packages/ranza/guests/src";
import { messages } from "../../apps/operator-workspace/src/messages";

// The server action, which this component only calls. Reaching it would drag in
// the composition root and a database connection to assert something about a
// field.
const createReservation = vi.fn();
vi.mock("../../apps/operator-workspace/src/server/front-office", () => ({
  createReservation: (...args: unknown[]) => createReservation(...args),
}));

const { NewReservationDialog } =
  await import("../../apps/operator-workspace/src/features/front-office/components/new-reservation-dialog");

afterEach(cleanup);

// The dialog asks which Units are taken each time the dates change. Nothing
// is taken unless a test says so; without this every date pick would reach
// for Node's fetch with a relative URL.
const availability = vi.fn();
beforeEach(() => {
  availability.mockReset();
  availability.mockResolvedValue({ kind: "ready", unavailable: [] });
  vi.stubGlobal("fetch", (url: string) =>
    url.includes("guest-lookup")
      ? Promise.resolve({
          ok: true,
          json: async () => ({ guests: [] }),
        })
      : availability(url).then((body: unknown) => ({
          ok: true,
          json: async () => body,
        })),
  );
});

beforeAll(() => {
  // jsdom has none of these; the Unit picker and the calendar reach for them.
  class Observer {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal("ResizeObserver", Observer);
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }));
  Element.prototype.scrollIntoView = () => {};
  // Radix Select asks for these when an option is picked with a pointer.
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => {};
});

const UNITS = [
  {
    unitId: "u1",
    unitName: "101",
    roomName: null,
    unitType: "room",
    nightlyRateMinor: 150000,
    rateCurrency: "TRY",
    admits: null,
  },
  {
    unitId: "u2",
    unitName: "A",
    roomName: "102",
    unitType: "bed",
    nightlyRateMinor: null,
    rateCurrency: null,
    admits: null,
  },
] as const;

function openForm(
  units: ComponentProps<typeof NewReservationDialog>["units"] = UNITS,
) {
  render(
    <NextIntlClientProvider locale="en" messages={messages.en}>
      <NewReservationDialog
        locale="en"
        propertyId="d9000003-0000-4000-8000-000000000001"
        today="2026-09-25"
        units={units}
      />
    </NextIntlClientProvider>,
  );
  fireEvent.click(
    screen.getByRole("button", { name: messages.en.newReservation }),
  );
}

describe("the booking form", () => {
  it("starts as a Guest stay by default, and as a student at a dormitory (ADR 0057)", () => {
    openForm();
    expect(
      screen.getByRole("radio", { name: messages.en.stayType.guest }),
    ).toBeChecked();
    cleanup();

    render(
      <NextIntlClientProvider locale="en" messages={messages.en}>
        <NewReservationDialog
          defaultStayType="resident"
          locale="en"
          propertyId="d9000003-0000-4000-8000-000000000001"
          today="2026-09-25"
          units={UNITS}
        />
      </NextIntlClientProvider>,
    );
    fireEvent.click(
      screen.getByRole("button", { name: messages.en.newReservation }),
    );
    expect(
      screen.getByRole("radio", { name: messages.en.stayType.resident }),
    ).toBeChecked();
    // A default, not a rule: a summer Guest is one click away.
    fireEvent.click(
      screen.getByRole("radio", { name: messages.en.stayType.guest }),
    );
    expect(
      screen.getByRole("radio", { name: messages.en.stayType.guest }),
    ).toBeChecked();
  });

  it("stops at the lengths the Guest table will accept", () => {
    openForm();

    expect(screen.getByLabelText(messages.en.guestNameTitle)).toHaveAttribute(
      "maxlength",
      String(GUEST_DETAILS.name.max),
    );
    expect(screen.getByLabelText(messages.en.guestEmail)).toHaveAttribute(
      "maxlength",
      String(GUEST_DETAILS.email.max),
    );
    expect(screen.getByLabelText(messages.en.guestEmail)).toHaveAttribute(
      "minlength",
      String(GUEST_DETAILS.email.min),
    );
    expect(screen.getByLabelText(messages.en.guestPhone)).toHaveAttribute(
      "maxlength",
      String(GUEST_DETAILS.phone.max),
    );
  });

  /**
   * One field for both dates, submitting what the two date inputs it replaced
   * did: `startsOn` and `endsOn` as `YYYY-MM-DD`, which is what the module
   * parses and the database stores. The picking itself is
   * `date-range-field.test.tsx`'s.
   */
  it("asks for dates the module can read", () => {
    openForm();

    const form = screen
      .getByRole("button", { name: /^Arrival/ })
      .closest("form")!;
    const fields = new FormData(form);
    expect(fields.has("startsOn")).toBe(true);
    expect(fields.has("endsOn")).toBe(true);
  });

  it("the_booking_calendar_does_not_offer_days_before_today", () => {
    openForm();
    fireEvent.click(screen.getByRole("button", { name: /^Arrival/ }));

    expect(day("2026-09-24")).toBeDisabled();
    expect(day("2026-09-25")).toBeEnabled();

    // A click on a past day does nothing: the arrival stays empty.
    fireEvent.click(day("2026-09-24"));
    const form = screen
      .getByRole("button", { name: /^Arrival/ })
      .closest("form")!;
    expect(new FormData(form).get("startsOn")).toBe("");
  });
});

/** A day in the month it belongs to, not its echo in a neighbouring grid. */
function day(iso: string) {
  const button = document.querySelector<HTMLButtonElement>(
    `td:not([data-outside]) [data-day="${iso}"]`,
  );
  if (!button) throw new Error(`${iso} is not on the calendar`);
  return button;
}

/** The units are listed once the nights are chosen, so this waits for the row. */
async function chooseUnit(name: RegExp) {
  fireEvent.click(await screen.findByRole("radio", { name }));
}

describe("the quote (ADR 0038)", () => {
  it("the_booking_dialog_quotes_the_price_and_total", async () => {
    openForm();
    expect(screen.queryByText(/a night/)).toBeNull();

    chooseDates("2026-10-01", "2026-10-04");
    await chooseUnit(/101/);
    expect(
      screen.getByText(/1,500\.00 a night · 3 nights: .*4,500\.00 in total$/),
    ).toBeVisible();
  });

  it("an unpriced kind says its nights will not be charged, before it is taken", async () => {
    openForm();
    chooseDates("2026-10-01", "2026-10-04");
    await chooseUnit(/102/);
    expect(
      screen.getByText(
        "No price is set for Bed here, so this booking is taken without one and its nights are not charged.",
      ),
    ).toBeVisible();
  });

  it("the quote travels back so a changed price refuses the booking (RT-S2-12)", async () => {
    openForm();
    const form = () =>
      new FormData(
        screen.getByRole("button", { name: /^Arrival/ }).closest("form")!,
      );
    chooseDates("2026-10-01", "2026-10-04");
    await chooseUnit(/101/);
    expect(form().get("quotedRateMinor")).toBe("150000");
    expect(form().get("quotedCurrency")).toBe("TRY");
    // An unpriced kind is quoted as no price at all.
    await chooseUnit(/102/);
    expect(form().get("quotedRateMinor")).toBe("");
    expect(form().get("quotedCurrency")).toBe("");
  });
});

const takeBooking = () =>
  screen.getByRole("button", { name: messages.en.takeBooking });

function chooseStayType(name: string) {
  fireEvent.click(screen.getByRole("radio", { name }));
}

function chooseDates(from: string, to?: string) {
  fireEvent.click(screen.getByRole("button", { name: /^Arrival/ }));
  fireEvent.click(day(from));
  if (to) fireEvent.click(day(to));
}

describe("a departure (RG-S1-11, RG-S3-11)", () => {
  it("a_guest_booking_is_not_taken_without_a_departure", () => {
    openForm();
    expect(screen.getByText(messages.en.departureRequiredHint)).toBeVisible();
    fireEvent.change(screen.getByLabelText(messages.en.guestNameTitle), {
      target: { value: "Nezihe Muhiddin" },
    });
    chooseDates("2026-10-01");

    // Asked for the way every other missing field is asked for: the submit
    // is stopped and the calendar opens at the departure, with the Guest's
    // prompt rather than an offer to leave it open.
    takeBooking().closest("form")!.requestSubmit();
    expect(createReservation).not.toHaveBeenCalled();
    expect(
      screen.getByText(messages.en.bookingPickDepartureRequired),
    ).toBeVisible();
    expect(screen.queryByText(messages.en.bookingPickDeparture)).toBeNull();
  });

  it("a_residents_booking_may_be_left_open_ended", async () => {
    createReservation.mockResolvedValue("done");
    openForm();
    chooseStayType(messages.en.stayType.resident);
    expect(screen.getByText(messages.en.departureHint)).toBeVisible();
    expect(screen.queryByText(messages.en.departureRequiredHint)).toBeNull();
    fireEvent.change(screen.getByLabelText(messages.en.guestNameTitle), {
      target: { value: "Nezihe Muhiddin" },
    });
    chooseDates("2026-10-01");
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: "Escape",
    });
    await chooseUnit(/101/);

    takeBooking().closest("form")!.requestSubmit();
    await vi.waitFor(() => expect(createReservation).toHaveBeenCalled());
  });

  /**
   * A refusal keeps the dialog open, and the desk's choice of stay type has to
   * survive it: React resets a form after its `action`, and Radix's Select
   * answers a reset by going back to Guest — which would then demand a
   * departure the Resident never needed.
   */
  it("a_refusal_keeps_the_stay_type_the_desk_chose", async () => {
    createReservation.mockResolvedValue("refused");
    openForm();
    chooseStayType(messages.en.stayType.resident);
    chooseDates("2026-10-01");
    await chooseUnit(/101/);
    fireEvent.change(screen.getByLabelText(messages.en.guestNameTitle), {
      target: { value: "Nezihe Muhiddin" },
    });
    fireEvent.submit(takeBooking().closest("form")!);

    expect(await screen.findByText(messages.en.bookingRefused)).toBeVisible();
    expect(
      screen.getByRole("radio", { name: messages.en.stayType.resident }),
    ).toBeChecked();
    await waitFor(() => expect(takeBooking()).toBeEnabled());
  });
});

describe("a missing Guest name (RG-S4-15)", () => {
  it("a_missing_guest_name_is_said_under_the_field_in_our_words: under the field, without cancelling the browser's own handling", () => {
    openForm();
    const guest = screen.getByLabelText(messages.en.guestNameTitle);

    // The browser refusing the empty required field.
    const proceeds = fireEvent.invalid(guest);
    // Not cancelled: the browser still decides which field takes focus, which
    // is what the date and Unit fields beside this one rely on. Cancelling it
    // sent focus, and the browser's bubble, to whichever field came next.
    expect(proceeds).toBe(true);
    expect(screen.getByText(messages.en.guestRequired)).toBeVisible();
    expect(guest).toHaveAttribute("aria-invalid", "true");
    expect(guest).toHaveAccessibleDescription(messages.en.guestRequired);

    // Over as soon as there is something to check.
    fireEvent.change(guest, { target: { value: "N" } });
    expect(screen.queryByText(messages.en.guestRequired)).toBeNull();
    expect(guest).not.toHaveAttribute("aria-invalid");
  });
});

describe("an email the Guest record cannot hold (RG-S1-42)", () => {
  it("a_short_email_is_said_under_the_field_in_our_words: from the browser refusing it and cleared by typing", () => {
    openForm();
    const email = screen.getByLabelText(messages.en.guestEmail);
    expect(email).toHaveAccessibleDescription(messages.en.guestEmailHint);

    // The browser refusing a one-character address.
    fireEvent.change(email, { target: { value: "a" } });
    expect(fireEvent.invalid(email)).toBe(true);
    expect(screen.getByText(messages.en.guestEmailInvalid)).toBeVisible();
    expect(email).toHaveAttribute("aria-invalid", "true");
    expect(email).toHaveAccessibleDescription(messages.en.guestEmailInvalid);

    fireEvent.change(email, { target: { value: "ab" } });
    expect(screen.queryByText(messages.en.guestEmailInvalid)).toBeNull();
    expect(email).not.toHaveAttribute("aria-invalid");
    expect(email).toHaveAccessibleDescription(messages.en.guestEmailHint);
  });

  it("a_short_email_is_said_under_the_field_in_our_words: the server's refusal lands on the field, not in the generic message", async () => {
    createReservation.mockResolvedValue("invalidEmail");
    openForm();
    fireEvent.change(screen.getByLabelText(messages.en.guestNameTitle), {
      target: { value: "Nezihe Muhiddin" },
    });
    fireEvent.submit(takeBooking().closest("form")!);

    const email = screen.getByLabelText(messages.en.guestEmail);
    expect(
      await screen.findByText(messages.en.guestEmailInvalid),
    ).toBeVisible();
    expect(email).toHaveAttribute("aria-invalid", "true");
    expect(email).toHaveFocus();
    expect(screen.queryByText(messages.en.bookingGuestInvalid)).toBeNull();
  });

  it("a_short_email_is_said_under_the_field_in_our_words: in Turkish and Arabic too", () => {
    expect(messages.tr.guestEmailInvalid).not.toBe(
      messages.en.guestEmailInvalid,
    );
    expect(messages.ar.guestEmailInvalid).not.toBe(
      messages.en.guestEmailInvalid,
    );

    render(
      <NextIntlClientProvider locale="ar" messages={messages.ar}>
        <DirectionProvider dir={directionFor("ar")}>
          <NewReservationDialog
            locale="ar"
            propertyId="d9000003-0000-4000-8000-000000000001"
            today="2026-09-25"
            units={UNITS}
          />
        </DirectionProvider>
      </NextIntlClientProvider>,
    );
    fireEvent.click(
      screen.getByRole("button", { name: messages.ar.newReservation }),
    );
    fireEvent.invalid(screen.getByLabelText(messages.ar.guestEmail));
    expect(screen.getByText(messages.ar.guestEmailInvalid)).toBeVisible();
  });
});

describe("the expected arrival (FD-S6-04, FD-S6-21)", () => {
  it("the_expected_arrival_is_optional_and_asked_after_the_guest_and_the_dates", () => {
    openForm();
    const guest = screen.getByLabelText(messages.en.guestNameTitle);
    const time = screen.getByLabelText(messages.en.expectedArrival);
    expect(time).toHaveAttribute("type", "time");
    expect(time).not.toBeRequired();
    // The Guest is asked about first and the time after the dates, so a blocked
    // submit still lands on the Guest (RG-S4-19).
    const dates = screen.getByRole("button", { name: /^Arrival/ });
    expect(
      guest.compareDocumentPosition(dates) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      dates.compareDocumentPosition(time) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(time).toHaveAccessibleDescription(messages.en.expectedArrivalHint);
  });

  it("the_expected_arrival_is_sent_with_the_booking, empty when nobody said", () => {
    openForm();
    const form = () =>
      new FormData(
        screen.getByRole("button", { name: /^Arrival/ }).closest("form")!,
      );
    expect(form().get("expectedArrival")).toBe("");
    fireEvent.change(screen.getByLabelText(messages.en.expectedArrival), {
      target: { value: "15:30" },
    });
    expect(form().get("expectedArrival")).toBe("15:30");
  });
});

describe("the booking form in Arabic (RG-S3-12)", () => {
  it("the_booking_form_reads_in_arabic_and_mirrors", () => {
    render(
      <NextIntlClientProvider locale="ar" messages={messages.ar}>
        <DirectionProvider dir={directionFor("ar")}>
          <NewReservationDialog
            locale="ar"
            propertyId="d9000003-0000-4000-8000-000000000001"
            today="2026-09-25"
            units={UNITS}
          />
        </DirectionProvider>
      </NextIntlClientProvider>,
    );
    fireEvent.click(
      screen.getByRole("button", { name: messages.ar.newReservation }),
    );

    expect(
      screen.getByRole("heading", { name: messages.ar.newReservation }),
    ).toBeVisible();
    for (const label of [
      messages.ar.guestNameTitle,
      messages.ar.guestEmail,
      messages.ar.guestPhone,
    ]) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
    expect(
      screen.getByRole("button", { name: messages.ar.takeBooking }),
    ).toBeTruthy();
    expect(screen.getByText(messages.ar.departureRequiredHint)).toBeVisible();
    // Nothing fell back to English.
    expect(document.body.textContent).not.toContain(messages.en.takeBooking);

    fireEvent.click(
      screen.getByRole("button", {
        name: new RegExp(`^${messages.ar.arrival}`),
      }),
    );
    // The calendar and the stay-type picker each mirror: one by its own
    // locale, the other through the direction the layout provides.
    expect(
      document.querySelector('[data-slot="calendar"]')?.getAttribute("dir"),
    ).toBe("rtl");
    expect(
      screen.getByRole("radio", { name: messages.ar.stayType.guest }),
    ).toBeInTheDocument();
  });
});

describe("which Units are taken for the nights chosen (RG-S4-06, RG-S4-07)", () => {
  function chooseNights() {
    fireEvent.click(screen.getByRole("button", { name: /^Arrival/ }));
    fireEvent.click(day("2026-10-05"));
    fireEvent.click(day("2026-10-07"));
  }

  it("a_unit_booked_for_the_chosen_nights_is_marked_in_the_picker", async () => {
    availability.mockResolvedValue({
      kind: "ready",
      unavailable: [{ unitId: "u1", blocker: "booked" }],
    });
    openForm();
    chooseNights();

    await waitFor(() =>
      expect(availability).toHaveBeenCalledWith(
        expect.stringContaining("from=2026-10-05"),
      ),
    );
    expect(availability).toHaveBeenCalledWith(
      expect.stringContaining("to=2026-10-07"),
    );

    // One wait on the state asserted — the Unit marked taken — instead of a
    // find followed by a wait.
    await waitFor(
      () => expect(screen.getByRole("radio", { name: /101/ })).toBeDisabled(),
      { timeout: 5_000 },
    );
    expect(screen.getByRole("radio", { name: /101/ })).toHaveAccessibleName(
      expect.stringContaining(messages.en.unitBookedThoseNights),
    );
    // Marked, never hidden: the other Unit is still there and choosable.
    expect(screen.getByRole("radio", { name: /102/ })).toBeEnabled();
  }, 15_000);

  it("a_unit_booked_for_the_chosen_nights_is_marked_in_the_picker: a Unit already chosen says so when the nights make it taken", async () => {
    availability.mockResolvedValueOnce({ kind: "ready", unavailable: [] });
    availability.mockResolvedValueOnce({
      kind: "ready",
      unavailable: [{ unitId: "u1", blocker: "occupied" }],
    });
    openForm();
    chooseNights();
    await chooseUnit(/101/);

    // Other nights, which a Guest is already staying on.
    fireEvent.click(screen.getByRole("button", { name: /^Departure/ }));
    fireEvent.click(day("2026-10-09"));

    expect(
      await screen.findByText(messages.en.chosenUnitTakenThoseNights),
    ).toBeVisible();
  });

  it("a_unit_booked_for_the_chosen_nights_is_marked_in_the_picker: marks for earlier dates are cleared while the next read is out", async () => {
    availability.mockResolvedValueOnce({
      kind: "ready",
      unavailable: [{ unitId: "u1", blocker: "booked" }],
    });
    // The second read never answers: nothing may stay greyed in the meantime.
    availability.mockReturnValueOnce(new Promise(() => {}));
    openForm();
    chooseNights();
    await waitFor(() =>
      expect(screen.getByRole("radio", { name: /101/ })).toBeDisabled(),
    );

    // New dates, new read (which hangs): 101 is no longer marked.
    fireEvent.click(screen.getByRole("button", { name: /^Departure/ }));
    fireEvent.click(day("2026-10-09"));
    await waitFor(() => expect(availability).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("radio", { name: /101/ })).toBeEnabled();
  });

  it("a_unit_booked_for_the_chosen_nights_is_marked_in_the_picker: a refused save reads the marks again, so a Unit taken in between is shown as taken", async () => {
    // Free when the dates were chosen; a colleague books it before the press.
    availability.mockResolvedValueOnce({ kind: "ready", unavailable: [] });
    availability.mockResolvedValueOnce({
      kind: "ready",
      unavailable: [{ unitId: "u1", blocker: "booked" }],
    });
    createReservation.mockResolvedValue("unavailable");
    openForm();
    chooseNights();
    await chooseUnit(/101/);
    await waitFor(() => expect(availability).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByLabelText(messages.en.guestNameTitle), {
      target: { value: "Nezihe Muhiddin" },
    });
    fireEvent.submit(takeBooking().closest("form")!);

    expect(
      await screen.findByText(messages.en.bookingUnavailable),
    ).toBeVisible();
    await waitFor(() => expect(availability).toHaveBeenCalledTimes(2));
    expect(
      await screen.findByText(messages.en.chosenUnitTakenThoseNights),
    ).toBeVisible();
  });

  it("a_failed_availability_read_leaves_every_unit_choosable", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
    openForm();
    chooseNights();

    expect(
      await screen.findByText(messages.en.bookingAvailabilityUnknown),
    ).toBeVisible();
    // Reported, not swallowed.
    expect(logged).toHaveBeenCalledWith(
      "booking_availability.read_failed",
      expect.anything(),
    );

    for (const name of [/101/, /102/]) {
      expect(await screen.findByRole("radio", { name })).toBeEnabled();
    }
    logged.mockRestore();
  });

  it("asks nothing for a Guest until there is a departure, and asks for a Resident once there is an arrival", async () => {
    openForm();
    fireEvent.click(screen.getByRole("button", { name: /^Arrival/ }));
    fireEvent.click(day("2026-10-05"));
    expect(availability).not.toHaveBeenCalled();

    // A Resident's booking may be open-ended, so an arrival is enough.
    fireEvent.click(
      screen.getByRole("radio", { name: messages.en.stayType.resident }),
    );
    await waitFor(() =>
      expect(availability).toHaveBeenCalledWith(
        expect.stringContaining("from=2026-10-05"),
      ),
    );
    expect(availability).toHaveBeenCalledWith(
      expect.not.stringContaining("to="),
    );
  });
});

describe("a returning Guest on file (RESERVATIONS-01, RESERVATIONS-04)", () => {
  const ON_FILE = {
    guestId: "11111111-1111-4111-8111-111111111111",
    fullName: "Emre Özdemir",
    email: null,
    phone: "+90 537 021 04 95",
  };

  function answerLookups() {
    const lookups: URLSearchParams[] = [];
    vi.stubGlobal("fetch", (url: string) => {
      if (url.includes("guest-lookup")) {
        lookups.push(new URL(url, "http://x").searchParams);
        return Promise.resolve({
          ok: true,
          json: async () => ({ guests: [ON_FILE] }),
        });
      }
      return availability(url).then((body: unknown) => ({
        ok: true,
        json: async () => body,
      }));
    });
    return lookups;
  }

  const formData = () =>
    new FormData(
      screen.getByRole("button", { name: /^Arrival/ }).closest("form")!,
    );

  it("a_telephone_typed_alone_looks_the_guest_up_and_picking_them_books_onto_their_id_without_an_email", async () => {
    const lookups = answerLookups();
    openForm();

    fireEvent.change(screen.getByLabelText(messages.en.guestPhone), {
      target: { value: "0537 021 04 95" },
    });
    const suggestion = await screen.findByRole("button", {
      name: /Emre Özdemir/,
    });
    expect(lookups.at(-1)?.get("phone")).toBe("0537 021 04 95");
    expect(lookups.at(-1)?.get("q")).toBe("");

    fireEvent.click(suggestion);
    expect(formData().get("existingGuestId")).toBe(ON_FILE.guestId);
    expect(formData().get("guestName")).toBe("Emre Özdemir");
    expect(
      screen.getByText(
        "This booking will be added to Emre Özdemir, who is already on file.",
      ),
    ).toBeVisible();
  });

  it("describing somebody else after picking lets the pick go", async () => {
    answerLookups();
    openForm();
    fireEvent.change(screen.getByLabelText(messages.en.guestNameTitle), {
      target: { value: "Ozdemir" },
    });
    fireEvent.click(
      await screen.findByRole("button", { name: /Emre Özdemir/ }),
    );
    expect(formData().get("existingGuestId")).toBe(ON_FILE.guestId);

    fireEvent.change(screen.getByLabelText(messages.en.guestNameTitle), {
      target: { value: "Somebody Else" },
    });
    expect(formData().get("existingGuestId")).toBe("");

    fireEvent.change(screen.getByLabelText(messages.en.guestNameTitle), {
      target: { value: "Ozdemir" },
    });
    fireEvent.click(
      await screen.findByRole("button", { name: /Emre Özdemir/ }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: messages.en.guestPickedClear }),
    );
    expect(formData().get("existingGuestId")).toBe("");
  });

  it("each of email and telephone has a hint of its own, and the telephone's is not the email rule", () => {
    openForm();
    expect(
      screen.getByLabelText(messages.en.guestEmail),
    ).toHaveAccessibleDescription(messages.en.guestEmailHint);
    expect(
      screen.getByLabelText(messages.en.guestPhone),
    ).toHaveAccessibleDescription(messages.en.guestPhoneHint);
    expect(messages.en.guestPhoneHint).not.toContain("instead of opening");
  });
});

describe("what the desk needs while choosing (RESERVATIONS-02, RESERVATIONS-03)", () => {
  it("the_unit_list_says_how_many_are_free_and_what_a_night_costs_on_each_row", async () => {
    availability.mockResolvedValue({
      kind: "ready",
      unavailable: [{ unitId: "u2", blocker: "booked" }],
    });
    openForm();
    chooseDates("2026-10-01", "2026-10-04");

    expect(
      await screen.findByText("1 of 2 units free for these nights"),
    ).toBeVisible();
    expect(screen.getByText("3 nights")).toBeVisible();
    expect(
      screen.getByRole("radio", { name: /101.*Room · .*1,500\.00 a night/ }),
    ).toBeVisible();
  });

  it("the_total_sits_in_the_footer_beside_the_button_that_takes_the_booking", async () => {
    openForm();
    chooseDates("2026-10-01", "2026-10-04");
    await chooseUnit(/101/);

    const footer = takeBooking().closest("[data-slot=dialog-footer]")!;
    expect(footer).toHaveTextContent(/3 nights: .*4,500\.00 in total/);
  });
});

describe("a room that admits women or men only (RB-S5-16, RB-S5-17)", () => {
  const GENDERED = [
    ...UNITS,
    {
      unitId: "u3",
      unitName: "201",
      roomName: null,
      unitType: "room",
      nightlyRateMinor: 150000,
      rateCurrency: "TRY",
      admits: "female",
    },
  ] as const;

  const ON_FILE = {
    guestId: "22222222-2222-4222-8222-222222222222",
    fullName: "Kerem Aydın",
    email: null,
    phone: "+90 532 000 00 01",
    gender: "male",
  };

  const formData = () =>
    new FormData(
      screen.getByRole("button", { name: /^Arrival/ }).closest("form")!,
    );

  function nameTheGuest() {
    fireEvent.change(screen.getByLabelText(messages.en.guestNameTitle), {
      target: { value: "Ayşe Kaya" },
    });
  }

  it("a_room_for_anyone_never_asks_the_guests_gender", async () => {
    openForm(GENDERED);
    chooseDates("2026-10-01", "2026-10-04");
    await chooseUnit(/^101/);
    expect(screen.queryByText(messages.en.genderTitle)).toBeNull();
    expect(formData().get("guestGender")).toBeNull();
  });

  it("a_gendered_room_says_so_in_the_picker_and_asks_the_gender_before_the_booking_is_taken", async () => {
    openForm(GENDERED);
    nameTheGuest();
    chooseDates("2026-10-01", "2026-10-04");
    expect(
      await screen.findByRole("radio", { name: /201.*Women only/ }),
    ).toBeEnabled();
    await chooseUnit(/201/);

    expect(screen.getByText(messages.en.genderTitle)).toBeVisible();
    expect(
      screen.getByText(
        "This room admits women only, so the gender is recorded on the Guest's file.",
      ),
    ).toBeVisible();
    expect(takeBooking()).toBeDisabled();

    fireEvent.click(
      screen.getByRole("radio", { name: messages.en.gender.female }),
    );
    expect(takeBooking()).toBeEnabled();
    expect(formData().get("guestGender")).toBe("female");
  });

  it("a_gender_the_room_refuses_is_said_and_the_booking_is_not_taken", async () => {
    openForm(GENDERED);
    nameTheGuest();
    chooseDates("2026-10-01", "2026-10-04");
    await chooseUnit(/201/);

    fireEvent.click(
      screen.getByRole("radio", { name: messages.en.gender.male }),
    );
    expect(
      screen.getByText(
        "This room admits women only. Choose another room for this Guest.",
      ),
    ).toHaveAttribute("role", "status");
    expect(takeBooking()).toBeDisabled();
  });

  it("a_guest_on_file_with_a_gender_is_not_asked_again_and_a_room_that_refuses_them_is_marked", async () => {
    vi.stubGlobal("fetch", (url: string) =>
      url.includes("guest-lookup")
        ? Promise.resolve({
            ok: true,
            json: async () => ({ guests: [ON_FILE] }),
          })
        : availability(url).then((body: unknown) => ({
            ok: true,
            json: async () => body,
          })),
    );
    openForm(GENDERED);
    fireEvent.change(screen.getByLabelText(messages.en.guestPhone), {
      target: { value: "0532 000 00 01" },
    });
    fireEvent.click(await screen.findByRole("button", { name: /Kerem Aydın/ }));
    chooseDates("2026-10-01", "2026-10-04");

    // Marked like a booked room, never hidden.
    expect(
      await screen.findByRole("radio", { name: /201.*Women only/ }),
    ).toBeDisabled();
    expect(screen.getByRole("radio", { name: /^101/ })).toBeEnabled();
  });

  it("a_gender_on_file_is_sent_with_the_booking_without_asking", async () => {
    vi.stubGlobal("fetch", (url: string) =>
      url.includes("guest-lookup")
        ? Promise.resolve({
            ok: true,
            json: async () => ({
              guests: [
                { ...ON_FILE, fullName: "Elif Şahin", gender: "female" },
              ],
            }),
          })
        : availability(url).then((body: unknown) => ({
            ok: true,
            json: async () => body,
          })),
    );
    openForm(GENDERED);
    fireEvent.change(screen.getByLabelText(messages.en.guestPhone), {
      target: { value: "0532 000 00 01" },
    });
    fireEvent.click(await screen.findByRole("button", { name: /Elif Şahin/ }));
    chooseDates("2026-10-01", "2026-10-04");
    await chooseUnit(/201/);

    expect(screen.getByText("On the Guest's file: female.")).toBeVisible();
    expect(
      screen.queryByRole("radio", { name: messages.en.gender.female }),
    ).toBeNull();
    expect(formData().get("guestGender")).toBe("female");
    expect(takeBooking()).toBeEnabled();
  });

  it("a_refusal_from_the_database_is_said_in_our_words", async () => {
    createReservation.mockResolvedValue("notAdmitted");
    openForm(GENDERED);
    nameTheGuest();
    chooseDates("2026-10-01", "2026-10-04");
    await chooseUnit(/201/);
    fireEvent.click(
      screen.getByRole("radio", { name: messages.en.gender.female }),
    );
    takeBooking().closest("form")!.requestSubmit();
    expect(
      await screen.findByText(messages.en.bookingNotAdmitted),
    ).toBeVisible();
  });
});

describe("a student's particulars (PA-S1-09)", () => {
  const P = messages.en.particulars;
  const formData = () =>
    new FormData(
      screen.getByRole("button", { name: /^Arrival/ }).closest("form")!,
    );

  it("a_residents_booking_opens_the_particulars_and_a_guests_offers_them_one_press_away", () => {
    openForm();
    expect(screen.queryByLabelText(P.dateOfBirth)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: P.show }));
    expect(screen.getByLabelText(P.dateOfBirth)).toBeVisible();
    cleanup();

    openForm();
    chooseStayType(messages.en.stayType.resident);
    expect(screen.getByText(P.title)).toBeVisible();
    expect(screen.getByLabelText(P.guardianName)).toBeVisible();
    expect(screen.queryByRole("button", { name: P.show })).toBeNull();
  });

  it("what is typed travels with the booking and survives switching the stay type", () => {
    openForm();
    chooseStayType(messages.en.stayType.resident);
    fireEvent.change(screen.getByLabelText(P.institution), {
      target: { value: "ODTÜ" },
    });
    fireEvent.change(screen.getByLabelText(P.guardianPhone), {
      target: { value: "+90 532 111 11 11" },
    });
    chooseStayType(messages.en.stayType.guest);

    expect(screen.getByLabelText(P.institution)).toHaveValue("ODTÜ");
    expect(formData().get("institution")).toBe("ODTÜ");
    expect(formData().get("guardianPhone")).toBe("+90 532 111 11 11");
  });

  it("stops at the bounds the particulars table will accept", () => {
    openForm();
    chooseStayType(messages.en.stayType.resident);
    const born = screen.getByLabelText(P.dateOfBirth);
    expect(born).toHaveAttribute("min", GUEST_PARTICULARS.earliestDateOfBirth);
    expect(born).toHaveAttribute("max", "2026-09-25");
    const year = screen.getByLabelText(P.studyYear);
    expect(year).toHaveAttribute(
      "min",
      String(GUEST_PARTICULARS.studyYear.min),
    );
    expect(year).toHaveAttribute(
      "max",
      String(GUEST_PARTICULARS.studyYear.max),
    );
    for (const label of [P.institution, P.guardianName, P.emergencyName]) {
      expect(screen.getByLabelText(label)).toHaveAttribute(
        "maxlength",
        String(GUEST_PARTICULARS.text.max),
      );
      expect(screen.getByLabelText(label)).toHaveAttribute(
        "minlength",
        String(GUEST_PARTICULARS.text.min),
      );
    }
    for (const label of [P.guardianPhone, P.emergencyPhone]) {
      expect(screen.getByLabelText(label)).toHaveAttribute(
        "maxlength",
        String(GUEST_PARTICULARS.phone.max),
      );
    }
  });

  it("a_refused_particular_is_said_in_our_words", async () => {
    createReservation.mockResolvedValue("invalidParticulars");
    openForm();
    chooseStayType(messages.en.stayType.resident);
    fireEvent.change(screen.getByLabelText(messages.en.guestNameTitle), {
      target: { value: "Zeynep Öğrenci" },
    });
    chooseDates("2026-10-01");
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: "Escape",
    });
    await chooseUnit(/101/);
    takeBooking().closest("form")!.requestSubmit();
    expect(await screen.findByText(P.invalid)).toBeVisible();
  });
});

describe("a student's identity document (PA-S2-*)", () => {
  const P = messages.en.particulars;
  const formData = () =>
    new FormData(
      screen.getByRole("button", { name: /^Arrival/ }).closest("form")!,
    );

  function chooseNationality(search: string, name: string) {
    fireEvent.click(screen.getByRole("combobox", { name: P.nationality }));
    fireEvent.change(screen.getByPlaceholderText("Search…"), {
      target: { value: search },
    });
    fireEvent.click(screen.getByRole("option", { name }));
  }

  it("asks for the nationality, the kind and the number beside the other particulars", () => {
    openForm();
    chooseStayType(messages.en.stayType.resident);
    expect(screen.getByRole("combobox", { name: P.nationality })).toBeVisible();
    for (const label of Object.values(P.documentTypes)) {
      expect(screen.getByRole("radio", { name: label })).toBeInTheDocument();
    }
    expect(screen.getByLabelText(P.documentNumber)).toBeVisible();
  });

  it("suggests the kind of document from the nationality, until one is chosen by hand", () => {
    openForm();
    chooseStayType(messages.en.stayType.resident);
    chooseNationality("TR", /Türkiye|Turkey/);
    expect(
      screen.getByRole("radio", { name: P.documentTypes.tc_kimlik }),
    ).toBeChecked();
    expect(formData().get("nationality")).toBe("TR");

    chooseNationality("germany", "Germany");
    expect(
      screen.getByRole("radio", { name: P.documentTypes.passport }),
    ).toBeChecked();

    fireEvent.click(
      screen.getByRole("radio", { name: P.documentTypes.residence_permit }),
    );
    chooseNationality("TR", /Türkiye|Turkey/);
    expect(
      screen.getByRole("radio", { name: P.documentTypes.residence_permit }),
    ).toBeChecked();
  });

  it("sends the kind and the number with the booking, and says a wrong number once it is left", () => {
    openForm();
    chooseStayType(messages.en.stayType.resident);
    chooseNationality("TR", /Türkiye|Turkey/);
    const number = screen.getByLabelText(P.documentNumber);

    fireEvent.change(number, { target: { value: "10000000147" } });
    expect(screen.queryByText(P.documentProblems.tcKimlik)).toBeNull();
    fireEvent.blur(number);
    expect(screen.getByText(P.documentProblems.tcKimlik)).toBeVisible();
    expect(number).toBeInvalid();

    fireEvent.change(number, { target: { value: "100 000 001 46" } });
    expect(screen.queryByText(P.documentProblems.tcKimlik)).toBeNull();
    expect(number).toBeValid();
    expect(formData().get("documentType")).toBe("tc_kimlik");
    expect(formData().get("documentNumber")).toBe("100 000 001 46");
  });

  it("asks for the kind when a number is typed without one", () => {
    openForm();
    chooseStayType(messages.en.stayType.resident);
    const number = screen.getByLabelText(P.documentNumber);
    fireEvent.change(number, { target: { value: "U1234567" } });
    fireEvent.blur(number);
    expect(screen.getByText(P.documentProblems.type)).toBeVisible();
    fireEvent.click(
      screen.getByRole("radio", { name: P.documentTypes.passport }),
    );
    expect(screen.queryByText(P.documentProblems.type)).toBeNull();
  });
});

/**
 * The payment plan on a booking (PP-S2-*). The schedule's arithmetic is
 * `payment-plan-split.test.ts`'s; this is what the dialog does with it.
 */
describe("a payment plan (PP-S2-*)", () => {
  const PLAN = messages.en.paymentPlan;
  const OFFER = { currency: "TRY" };

  function openWithPlan(
    props: Partial<ComponentProps<typeof NewReservationDialog>> = {},
  ) {
    render(
      <NextIntlClientProvider locale="en" messages={messages.en}>
        <NewReservationDialog
          locale="en"
          paymentPlan={OFFER}
          propertyId="d9000003-0000-4000-8000-000000000001"
          today="2026-09-25"
          units={UNITS}
          {...props}
        />
      </NextIntlClientProvider>,
    );
    fireEvent.click(
      screen.getByRole("button", { name: messages.en.newReservation }),
    );
  }

  const formData = () =>
    new FormData(
      screen.getByRole("button", { name: /^Arrival/ }).closest("form")!,
    );

  const section = () => screen.queryByRole("group", { name: PLAN.title });
  const dueOn = (number: number) =>
    screen.getByLabelText(`Instalment ${number} · ${PLAN.dueOn}`);
  const amount = (number: number) =>
    screen.getByLabelText(`Instalment ${number} · ${PLAN.amount}`);

  /** Two monthly instalments: 35 nights at 1,500.00 is 52,500.00. */
  async function planATerm() {
    chooseDates("2026-09-26", "2026-10-31");
    await chooseUnit(/101/);
  }

  it("opens by itself at a dormitory and with one press at a hotel (PP-S2-02)", async () => {
    openWithPlan({ defaultStayType: "resident" });
    expect(section()).toBeVisible();
    cleanup();

    openWithPlan();
    chooseStayType(messages.en.stayType.resident);
    expect(section()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: PLAN.show }));
    expect(section()).toBeVisible();
  });

  it("splits the term monthly from the price list, every row editable (PP-S2-01)", async () => {
    openWithPlan({ defaultStayType: "resident" });
    await planATerm();

    expect(screen.getByLabelText(PLAN.total)).toHaveValue("52500");
    expect(dueOn(1)).toHaveValue("2026-09-26");
    expect(dueOn(2)).toHaveValue("2026-10-26");
    expect(amount(1)).toHaveValue("26250");
    expect(
      screen.getByText(/Instalments add up to .*52,500\.00/),
    ).toBeVisible();
    // Beside the button, where the booking is taken: the schedule is below the
    // fold of a short dialog, and a plan the desk never saw must not be a
    // surprise on the Folio.
    expect(
      screen.getByText(/Paid in 2 instalments, .*52,500\.00 in all/),
    ).toBeVisible();

    const sent = formData();
    expect(sent.getAll("planDueOn")).toEqual(["2026-09-26", "2026-10-26"]);
    expect(sent.getAll("planAmountMinor")).toEqual(["2625000", "2625000"]);
  });

  it("a different total is shown and does not block the booking (PP-S2-03)", async () => {
    openWithPlan({ defaultStayType: "resident" });
    fireEvent.change(screen.getByLabelText(messages.en.guestNameTitle), {
      target: { value: "Nezihe Muhiddin" },
    });
    await planATerm();

    fireEvent.change(amount(1), { target: { value: "30000" } });
    expect(screen.getByText(/3,750.00 more than the total fees/)).toBeVisible();
    expect(takeBooking()).toBeEnabled();
    expect(formData().getAll("planAmountMinor")[0]).toBe("3000000");

    // A row goes, the last one cannot, a row is added a month after the last
    // and waits for its amount, and the desk can hand the schedule back.
    fireEvent.click(
      screen.getByRole("button", { name: "Remove instalment 2" }),
    );
    expect(formData().getAll("planDueOn")).toEqual(["2026-09-26"]);
    expect(
      screen.getByRole("button", { name: "Remove instalment 1" }),
    ).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: PLAN.add }));
    expect(dueOn(2)).toHaveValue("2026-10-26");
    expect(amount(2)).toHaveValue("");
    expect(takeBooking()).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: PLAN.resplit }));
    expect(amount(1)).toHaveValue("26250");
    expect(takeBooking()).toBeEnabled();
  });

  it("a plan asks for a departure date (PP-S2-04)", async () => {
    openWithPlan({ defaultStayType: "resident" });
    fireEvent.change(screen.getByLabelText(messages.en.guestNameTitle), {
      target: { value: "Nezihe Muhiddin" },
    });
    chooseDates("2026-10-01");
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: "Escape",
    });
    await chooseUnit(/101/);

    expect(screen.getByText(PLAN.needsDeparture)).toBeVisible();
    expect(takeBooking()).toBeDisabled();
    expect(formData().getAll("planDueOn")).toEqual([]);

    // The desk who does not want a plan is not held by it.
    fireEvent.click(screen.getByRole("button", { name: PLAN.remove }));
    expect(takeBooking()).toBeEnabled();
  });

  it("a Guest's booking has no plan, however it was begun (PP-S2-06)", async () => {
    openWithPlan({ defaultStayType: "resident" });
    await planATerm();
    expect(formData().getAll("planDueOn")).toHaveLength(2);

    chooseStayType(messages.en.stayType.guest);
    expect(section()).toBeNull();
    expect(screen.queryByRole("button", { name: PLAN.show })).toBeNull();
    expect(formData().getAll("planDueOn")).toEqual([]);
    expect(formData().getAll("planAmountMinor")).toEqual([]);
  });

  it("an unpriced bed starts with an empty total and no invented schedule (PP-S2-07)", async () => {
    openWithPlan({ defaultStayType: "resident" });
    chooseDates("2026-09-26", "2026-10-31");
    await chooseUnit(/102/);

    expect(screen.getByLabelText(PLAN.total)).toHaveValue("");
    expect(screen.getByText(PLAN.totalNoPrice)).toBeVisible();
    expect(screen.getByText(PLAN.needsTotal)).toBeVisible();
    expect(formData().getAll("planDueOn")).toEqual([]);

    // Typing the total is what makes the schedule.
    fireEvent.change(screen.getByLabelText(PLAN.total), {
      target: { value: "52500.01" },
    });
    // The odd minor unit goes on the first instalment, which falls due first.
    expect(amount(1)).toHaveValue("26250.01");
    expect(formData().getAll("planAmountMinor")).toEqual([
      "2625001",
      "2625000",
    ]);
  });

  it("a Property that keeps no Folios offers none (PP-S2-08)", async () => {
    openWithPlan({ defaultStayType: "resident", paymentPlan: null });
    await planATerm();
    expect(section()).toBeNull();
    expect(screen.queryByRole("button", { name: PLAN.show })).toBeNull();
    expect(formData().getAll("planDueOn")).toEqual([]);
  });

  it("says what to change when the plan is refused (PP-S2-05)", async () => {
    createReservation.mockResolvedValue("planAfterTerm");
    openWithPlan({ defaultStayType: "resident" });
    fireEvent.change(screen.getByLabelText(messages.en.guestNameTitle), {
      target: { value: "Nezihe Muhiddin" },
    });
    await planATerm();
    takeBooking().closest("form")!.requestSubmit();
    expect(await screen.findByText(PLAN.afterTerm)).toBeVisible();
    // Kept what was typed, so nothing is entered twice.
    expect(dueOn(1)).toHaveValue("2026-09-26");
  });
});

describe("a link that opens the form is spent when it closes (A-04)", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  function openFromLink(search: string) {
    window.history.replaceState(null, "", `/en/reservations?${search}`);
    render(
      <NextIntlClientProvider locale="en" messages={messages.en}>
        <NewReservationDialog
          locale="en"
          propertyId="d9000003-0000-4000-8000-000000000001"
          startOpen
          today="2026-09-25"
          units={UNITS}
        />
      </NextIntlClientProvider>,
    );
  }

  it("A-04: drops new from the address when the form is closed, and keeps the Property and the rest", () => {
    openFromLink("property=p-1&show=owing&new=1");
    expect(screen.getByRole("dialog")).toBeVisible();
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: "Escape",
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(window.location.search).toBe("?property=p-1&show=owing");
  });

  it("A-04: leaves the address alone while the form is still open", () => {
    openFromLink("property=p-1&new=1");
    expect(window.location.search).toBe("?property=p-1&new=1");
  });

  it("A-04: closing a form that no link opened leaves the address as it was", () => {
    window.history.replaceState(null, "", "/en/reservations?property=p-1");
    openForm();
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: "Escape",
    });
    expect(window.location.search).toBe("?property=p-1");
  });
});
