/**
 * Taking a cancelled or no-show booking back from the Reservations list
 * (ADR 0068): the reason field's bounds, what each refusal says, and the
 * action's mapping of the module's refusals to what the screen shows.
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
import { REINSTATEMENT_REASON } from "../../packages/ranza/reservations/src";
import { messages } from "../../apps/operator-workspace/src/messages";

const reinstateModule = vi.fn();
const revalidatePath = vi.fn();

vi.mock("../../apps/operator-workspace/node_modules/next/cache", () => ({
  revalidatePath: (...args: unknown[]) => revalidatePath(...args),
}));
vi.mock("../../apps/operator-workspace/src/server/viewer", () => ({
  currentViewer: async () => ({
    userId: "de000001-0000-4000-8000-000000000001",
  }),
}));
vi.mock("../../apps/operator-workspace/src/server/composition", () => ({
  getComposition: () => ({
    reservations: { reinstateReservation: reinstateModule },
  }),
}));

const { reinstateBooking } =
  await import("../../apps/operator-workspace/src/server/front-office");
const { ReinstateBookingDialog } =
  await import("../../apps/operator-workspace/src/features/front-office/components/reinstate-booking-dialog");

afterEach(cleanup);
beforeEach(() => {
  reinstateModule.mockReset();
  revalidatePath.mockReset();
});

const BOOKING = "d9000006-0000-4000-8000-000000000001";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.append(key, value);
  return data;
}

function refusal(reason: string) {
  return Object.assign(new Error("that booking cannot be reinstated"), {
    name: "ReinstatementError",
    reason,
  });
}

describe("the action", () => {
  const send = (reason = "the Guest rang back") =>
    reinstateBooking(
      "idle",
      form({ reservation: BOOKING, locale: "en", reason }),
    );

  it("measures the reason before it asks the module, and says which way it missed", async () => {
    expect(await send("ab")).toBe("reasonTooShort");
    expect(await send("x".repeat(REINSTATEMENT_REASON.max + 1))).toBe(
      "reasonTooLong",
    );
    expect(reinstateModule).not.toHaveBeenCalled();
  });

  it("revalidates and says done when the module reinstated it", async () => {
    reinstateModule.mockResolvedValue({ reservationId: BOOKING });
    expect(await send()).toBe("done");
    expect(reinstateModule).toHaveBeenCalledWith(
      "de000001-0000-4000-8000-000000000001",
      BOOKING,
      "the Guest rang back",
    );
    expect(revalidatePath).toHaveBeenCalled();
  });

  it.each([
    ["not_withdrawn", "notWithdrawn"],
    ["nights_passed", "nightsPassed"],
    ["unit_taken", "unitTaken"],
    ["unit_not_in_service", "unitNotInService"],
    ["not_admitted", "notAdmitted"],
    ["not_permitted", "refused"],
  ])("answers the module's %s with %s", async (reason, outcome) => {
    reinstateModule.mockRejectedValue(refusal(reason));
    expect(await send()).toBe(outcome);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("records an error the module did not raise as a refusal, instead of showing it as one", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    reinstateModule.mockRejectedValue(new Error("connection lost"));
    expect(await send()).toBe("failed");
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });
});

function open() {
  render(
    <NextIntlClientProvider locale="en" messages={messages.en}>
      <ReinstateBookingDialog
        guestName="Ada Lovelace"
        locale="en"
        onOpenChange={() => {}}
        open
        reference="RZ-1001"
        reservationId={BOOKING}
        unitLabel="101"
      />
    </NextIntlClientProvider>,
  );
}

describe("the dialog", () => {
  it("stops typing where the module stops accepting, and waits for a reason", async () => {
    open();
    const reason = await screen.findByLabelText("Why is it being reinstated?");
    expect(reason).toHaveAttribute(
      "maxLength",
      String(REINSTATEMENT_REASON.max),
    );
    expect(reason).toHaveAttribute(
      "minLength",
      String(REINSTATEMENT_REASON.min),
    );
    expect(reason).toBeRequired();
    const submit = screen.getByRole("button", { name: "Reinstate booking" });
    expect(submit).toBeDisabled();
    fireEvent.change(reason, { target: { value: "The Guest rang back" } });
    expect(submit).toBeEnabled();
  });

  it("says what comes back and what does not", async () => {
    open();
    const summary = await screen.findByRole("dialog");
    expect(summary).toHaveTextContent(
      "same nights, in the same room, at the same price",
    );
    expect(summary).toHaveTextContent("Instalments of a payment plan");
  });

  it.each([
    ["unit_taken", "Make a new booking in another room"],
    ["nights_passed", "Every night of this booking has passed"],
    ["not_withdrawn", "no longer cancelled"],
  ])(
    "says what to do when the database answers %s, and offers no second press",
    async (reason, words) => {
      reinstateModule.mockRejectedValue(refusal(reason));
      open();
      fireEvent.change(
        await screen.findByLabelText("Why is it being reinstated?"),
        { target: { value: "The Guest rang back" } },
      );
      fireEvent.click(
        screen.getByRole("button", { name: "Reinstate booking" }),
      );
      await waitFor(() => expect(screen.getByRole("alert")).toBeVisible());
      expect(screen.getByRole("alert")).toHaveTextContent(words);
      expect(
        screen.queryByRole("button", { name: "Reinstate booking" }),
      ).toBeNull();
    },
  );
});
