/**
 * Taking a check-out back from Departures (CO-DIFF-06, ADR 0068): the button's
 * accessible name, the reason field's bounds, what each refusal says, and the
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
import { CHECK_OUT_REVERSAL_REASON } from "../../packages/ranza/reservations/src";
import { messages } from "../../apps/operator-workspace/src/messages";
import type { SupportedLocale } from "../../packages/i18n/src";

const reverseCheckOutModule = vi.fn();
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
    reservations: { reverseCheckOut: reverseCheckOutModule },
  }),
}));

const { reverseCheckOut } =
  await import("../../apps/operator-workspace/src/server/front-office");
const { UndoCheckOutDialog } =
  await import("../../apps/operator-workspace/src/features/front-office/components/undo-check-out-dialog");

afterEach(cleanup);
beforeEach(() => {
  reverseCheckOutModule.mockReset();
  revalidatePath.mockReset();
});

/** U+2068 FIRST STRONG ISOLATE and U+2069 POP DIRECTIONAL ISOLATE. */
const OPEN = "⁨";
const CLOSE = "⁩";
const GUEST = "Ada Lovelace (VIP)";
const STAY = "d9000005-0000-4000-8000-000000000001";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.append(key, value);
  return data;
}

function refusal(reason: string) {
  return Object.assign(new Error("that check-out cannot be reversed"), {
    name: "CheckOutReversalError",
    reason,
  });
}

describe("the action", () => {
  const send = (reason = "pressed on the wrong Guest") =>
    reverseCheckOut("idle", form({ stay: STAY, locale: "en", reason }));

  it("measures the reason before it asks the module, and says which way it missed", async () => {
    expect(await send("ab")).toBe("reasonTooShort");
    expect(await send("x".repeat(CHECK_OUT_REVERSAL_REASON.max + 1))).toBe(
      "reasonTooLong",
    );
    expect(reverseCheckOutModule).not.toHaveBeenCalled();
  });

  it("revalidates and says done when the module reversed it", async () => {
    reverseCheckOutModule.mockResolvedValue({ stayId: STAY });
    expect(await send()).toBe("done");
    expect(reverseCheckOutModule).toHaveBeenCalledWith(
      "de000001-0000-4000-8000-000000000001",
      STAY,
      "pressed on the wrong Guest",
    );
    expect(revalidatePath).toHaveBeenCalled();
  });

  it.each([
    ["day_closed", "dayClosed"],
    ["unit_taken", "unitTaken"],
    ["folio_closed_since", "folioClosedSince"],
    ["not_departed", "notDeparted"],
    ["not_permitted", "refused"],
  ])("answers the module's %s with %s", async (reason, outcome) => {
    reverseCheckOutModule.mockRejectedValue(refusal(reason));
    expect(await send()).toBe(outcome);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("records an error the module did not raise as a refusal, instead of showing it as one", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    reverseCheckOutModule.mockRejectedValue(new Error("connection lost"));
    expect(await send()).toBe("failed");
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });
});

function open(locale: SupportedLocale) {
  cleanup();
  render(
    <NextIntlClientProvider locale={locale} messages={messages[locale]}>
      <UndoCheckOutDialog
        guestName={GUEST}
        locale={locale}
        stayId={STAY}
        unitName="101"
      />
    </NextIntlClientProvider>,
  );
  return screen.getByRole("button");
}

describe("the dialog", () => {
  it("names the Guest, isolated, in every language", () => {
    expect(open("ar")).toHaveAttribute(
      "aria-label",
      `التراجع عن مغادرة ${OPEN}${GUEST}${CLOSE}`,
    );
    for (const locale of ["tr", "en"] as const) {
      expect(open(locale).getAttribute("aria-label")).toContain(
        `${OPEN}${GUEST}${CLOSE}`,
      );
    }
  });

  it("CO-S1-42: says, before the reason is asked, that withdrawn instalments do not come back", async () => {
    for (const locale of ["tr", "en", "ar"] as const) {
      open(locale).click();
      const notice = await screen.findAllByText(
        messages[locale].undoCheckOutSummary,
      );
      // The same sentence is the dialog's description and its visible notice.
      expect(notice.length).toBeGreaterThan(0);
    }
    open("en").click();
    expect(
      await screen.findAllByText(
        /payment-plan instalments the check-out withdrew do not come back/,
      ),
    ).not.toHaveLength(0);
  });

  it("stops typing where the module stops accepting", async () => {
    open("en").click();
    const reason = await screen.findByLabelText(
      "Why is the check-out being undone?",
    );
    expect(reason).toHaveAttribute(
      "maxLength",
      String(CHECK_OUT_REVERSAL_REASON.max),
    );
    expect(reason).toHaveAttribute(
      "minLength",
      String(CHECK_OUT_REVERSAL_REASON.min),
    );
    expect(reason).toBeRequired();
  });

  it("will not submit until there is a reason", async () => {
    open("en").click();
    const submit = await screen.findByRole("button", {
      name: "Undo check-out",
    });
    expect(submit).toBeDisabled();
    fireEvent.change(
      screen.getByLabelText("Why is the check-out being undone?"),
      { target: { value: "Wrong Guest" } },
    );
    expect(submit).toBeEnabled();
  });

  it.each([
    ["dayClosed", "Reopen the day first."],
    ["unitTaken", "Free the room or move the Guest first."],
    ["folioClosedSince", "Open the Folio in Finance"],
  ])(
    "says what to do about %s, in the desk's words",
    async (outcome, words) => {
      reverseCheckOutModule.mockRejectedValue(
        refusal(
          {
            dayClosed: "day_closed",
            unitTaken: "unit_taken",
            folioClosedSince: "folio_closed_since",
          }[outcome as "dayClosed" | "unitTaken" | "folioClosedSince"],
        ),
      );
      open("en").click();
      fireEvent.change(
        await screen.findByLabelText("Why is the check-out being undone?"),
        { target: { value: "Wrong Guest" } },
      );
      fireEvent.click(screen.getByRole("button", { name: "Undo check-out" }));
      await waitFor(() => expect(screen.getByRole("alert")).toBeVisible());
      expect(screen.getByRole("alert")).toHaveTextContent(words);
    },
  );
});
