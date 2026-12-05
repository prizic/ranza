/**
 * The Move Guest dialog (amend-booking slice 3).
 *
 * What the dialog decides on its own: when it lets the desk save, what it
 * says about each Unit and about the price, and that the version it sends is
 * the one it read. Whether a Guest may be moved is `app.move_stay()`'s answer,
 * proven in tests/database/move_stay.test.sql and
 * tests/integration/amend-booking.test.ts.
 */
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { MovePreview } from "../../packages/ranza/reservations/src";
import { messages } from "../../apps/operator-workspace/src/messages";

vi.mock("../../apps/operator-workspace/src/server/front-office", () => ({
  moveGuest: vi.fn(),
}));

const { moveGuest } = vi.mocked(
  await import("../../apps/operator-workspace/src/server/front-office"),
);
const { MoveGuestDialog } =
  await import("../../apps/operator-workspace/src/features/front-office/components/move-guest-dialog");

const STAY = {
  stayId: "d9300003-0000-4000-8000-000000000001",
  guestName: "Ayşe Yılmaz",
  unitLabel: "101",
};

function option(
  unitId: string,
  unitName: string,
  extra: Partial<MovePreview["options"][number]> = {},
): MovePreview["options"][number] {
  return {
    unitId,
    unitName,
    roomName: null,
    unitType: "room",
    sameKind: true,
    admits: null,
    blocker: null,
    conflictReference: null,
    conflictGuest: null,
    conflictStartsOn: null,
    conflictEndsOn: null,
    ready: true,
    ...extra,
  };
}

function preview(overrides: Partial<MovePreview> = {}): MovePreview {
  return {
    stayId: STAY.stayId,
    reference: "RABC123",
    unitId: "u101",
    unitType: "room",
    startsOn: "2026-09-26",
    endsOn: "2026-09-30",
    nightlyRateMinor: 150000,
    rateCurrency: "TRY",
    guestGender: null,
    version: 1,
    options: [
      option("u102", "102"),
      option("u103", "103", { ready: false }),
      option("u104", "104", { blocker: "occupied" }),
    ],
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  moveGuest.mockReset();
});

beforeAll(() => {
  class Observer {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver = Observer as unknown as typeof ResizeObserver;
  window.matchMedia = (() => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
  Element.prototype.scrollIntoView = () => {};
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => {};
});

function answering(...previews: MovePreview[]) {
  let calls = 0;
  const fetch = vi.fn(async () => {
    const now = previews[Math.min(calls, previews.length - 1)];
    calls += 1;
    return new Response(JSON.stringify({ kind: "preview", preview: now }));
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

function open() {
  render(
    <NextIntlClientProvider locale="en" messages={messages.en}>
      <MoveGuestDialog locale="en" onOpenChange={() => {}} open stay={STAY} />
    </NextIntlClientProvider>,
  );
}

const save = () =>
  screen.getAllByRole("button", { name: messages.en.moveGuest }).at(-1)!;
/** What a submit would send: the form's own entries, however each is rendered. */
const submitted = (name: string) => {
  const form = document.querySelector("form");
  return form ? new FormData(form).get(name) : null;
};

async function chooseUnit(name: RegExp) {
  fireEvent.click(await screen.findByRole("radio", { name }));
}

async function chooseReason(label: string) {
  fireEvent.click(await screen.findByRole("radio", { name: label }));
}

describe("the Move Guest dialog", () => {
  it("a_move_keeps_the_booked_price and needs a free, ready Unit and a reason", async () => {
    answering(preview());
    open();
    expect(
      await screen.findByText(
        /1,500\.00 a night, as booked: a move does not change the price/,
      ),
    ).toBeInTheDocument();
    expect(save()).toBeDisabled();

    await chooseUnit(/Room.*Free/);
    expect(save()).toBeDisabled();
    await chooseReason(messages.en.moveReason.fault);
    await waitFor(() => expect(save()).toBeEnabled());
    expect(submitted("version")).toBe("1");
    expect(submitted("reason")).toBe("fault");
  });

  it("a_guest_is_moved_only_into_a_ready_room", async () => {
    answering(preview());
    open();
    await chooseUnit(/Room.*Not ready/);
    await chooseReason(messages.en.moveReason.guest_request);
    expect(
      await screen.findByText(messages.en.moveGuestNotReady),
    ).toBeInTheDocument();
    expect(save()).toBeDisabled();
  });

  it("RB-DEF-01: a women's room is marked for a man and for a Guest with no gender, never hidden, and is not saved onto", async () => {
    for (const guestGender of ["male", null] as const) {
      cleanup();
      answering(
        preview({
          guestGender,
          options: [
            option("u102", "102"),
            option("u105", "105", { admits: "female" }),
          ],
        }),
      );
      open();
      await chooseUnit(/105.*Women only · not for this Guest/);
      await chooseReason(messages.en.moveReason.guest_request);
      expect(
        await screen.findByText(messages.en.bookingNotAdmitted),
      ).toBeInTheDocument();
      expect(save()).toBeDisabled();
    }
  });

  it("RB-DEF-01: the same room is free for a woman, and the move can be saved", async () => {
    answering(
      preview({
        guestGender: "female",
        options: [option("u105", "105", { admits: "female" })],
      }),
    );
    open();
    await chooseUnit(/105.*Free/);
    await chooseReason(messages.en.moveReason.guest_request);
    await waitFor(() => expect(save()).toBeEnabled());
    expect(screen.queryByText(messages.en.bookingNotAdmitted)).toBeNull();
  });

  it("a_guest_is_not_moved_into_an_occupied_room", async () => {
    answering(preview());
    open();
    fireEvent.click(
      await screen.findByRole("button", {
        name: /Show the rooms that are taken/,
      }),
    );
    await chooseUnit(/Room.*Occupied/);
    await chooseReason(messages.en.moveReason.guest_request);
    expect(
      await screen.findByText(messages.en.changeBookingBlockedOccupied),
    ).toBeInTheDocument();
    expect(save()).toBeDisabled();
  });

  it("rooms somebody holds are behind one press, so a free room is not found by typing (CALENDAR-06)", async () => {
    answering(preview());
    open();
    await screen.findByRole("radio", { name: /Room.*Free/ });
    expect(screen.queryByRole("radio", { name: /Room.*Occupied/ })).toBeNull();
    expect(screen.getByRole("radio", { name: /Room.*Not ready/ })).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Show the rooms that are taken (1)" }),
    );
    expect(
      await screen.findByRole("radio", { name: /Room.*Occupied/ }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Hide the rooms that are taken" }),
    ).toBeTruthy();
  });

  it("a room a booking holds names the guest and the dates, and the footer says what to do (CALENDAR-02)", async () => {
    answering(
      preview({
        options: [
          option("u102", "102"),
          option("u105", "105", {
            blocker: "booked",
            conflictReference: "RMS0CYC",
            conflictGuest: "Layla Hassan",
            conflictStartsOn: "2026-09-28",
            conflictEndsOn: "2026-09-30",
          }),
        ],
      }),
    );
    open();
    fireEvent.click(
      await screen.findByRole("button", {
        name: /Show the rooms that are taken/,
      }),
    );
    await chooseUnit(/Room.*Booked/);
    await chooseReason(messages.en.moveReason.fault);
    expect(
      await screen.findByText(
        /Layla Hassan has a booking in this room from Sep 28 to Sep 30 \(booking RMS0CYC\)\. Choose another room, or change that booking first\./,
      ),
    ).toBeInTheDocument();
    expect(save()).toBeDisabled();
    expect(
      screen.getByText(messages.en.moveGuestHintTaken),
    ).toBeInTheDocument();
  });

  it("a_move_needs_a_reason: another reason is said in the note", async () => {
    answering(preview());
    open();
    await chooseUnit(/Room.*Free/);
    await chooseReason(messages.en.moveReason.other);
    expect(
      await screen.findByText(messages.en.moveGuestNoteRequired),
    ).toBeInTheDocument();
    expect(save()).toBeDisabled();
    fireEvent.change(screen.getByLabelText(messages.en.dialogNoteTitle), {
      target: { value: "Family moved together" },
    });
    await waitFor(() => expect(save()).toBeEnabled());
  });

  it("a refused room keeps the reason and the note the desk gave", async () => {
    answering(preview(), preview());
    moveGuest.mockResolvedValueOnce("notReady");
    open();
    await chooseUnit(/Room.*Free/);
    await chooseReason(messages.en.moveReason.other);
    fireEvent.change(screen.getByLabelText(messages.en.dialogNoteTitle), {
      target: { value: "Family moved together" },
    });
    await waitFor(() => expect(save()).toBeEnabled());
    fireEvent.click(save());
    expect(
      await screen.findByText(messages.en.moveGuestNotReady),
    ).toBeInTheDocument();
    await waitFor(() => expect(submitted("reason")).toBe("other"));
    expect(submitted("note")).toBe("Family moved together");
  });

  it("two_moves_of_one_guest_do_not_both_land: a refused save reads again and clears the choice", async () => {
    answering(preview(), preview({ version: 2 }));
    moveGuest.mockResolvedValueOnce("changed");
    open();
    await chooseUnit(/Room.*Free/);
    await chooseReason(messages.en.moveReason.fault);
    await waitFor(() => expect(save()).toBeEnabled());
    fireEvent.click(save());
    expect(
      await screen.findByText(messages.en.changeBookingChanged),
    ).toBeInTheDocument();
    await waitFor(() => expect(submitted("version")).toBe("2"));
    expect(submitted("unit") ?? "").toBe("");
    await waitFor(() => expect(save()).toBeDisabled());
  });

  it("a_proposed_room_is_never_shown_as_an_id_while_the_rooms_load", async () => {
    // A read that has not answered: the field is for the proposed room, which
    // it names when it was given a name and leaves empty when it was not.
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => {})),
    );
    const proposed = "e2672279-687b-4589-b193-2825f44a24a8";
    render(
      <NextIntlClientProvider locale="en" messages={messages.en}>
        <MoveGuestDialog
          locale="en"
          move={{ unitId: proposed, conflictsFor: () => [] }}
          onOpenChange={() => {}}
          open
          stay={STAY}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.queryByRole("radio", { name: /Room/ })).toBeNull();
    expect(document.body).not.toHaveTextContent(proposed);
    cleanup();

    render(
      <NextIntlClientProvider locale="en" messages={messages.en}>
        <MoveGuestDialog
          locale="en"
          move={{ unitId: proposed, unitLabel: "201", conflictsFor: () => [] }}
          onOpenChange={() => {}}
          open
          stay={STAY}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("radio", { name: /201/ })).toBeInTheDocument();
  });
});
