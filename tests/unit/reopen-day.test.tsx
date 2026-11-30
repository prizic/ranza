/**
 * Reopening a closed business day from the Close the day screen (CD-DEF-02,
 * ADR 0068): the reason field's bounds, what each refusal says, and the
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
import { CLOSE_REASON } from "../../packages/ranza/business-day/src";
import { messages } from "../../apps/operator-workspace/src/messages";

const reopenDay = vi.fn();
const revalidatePath = vi.fn();
const refresh = vi.fn();

vi.mock("../../apps/operator-workspace/node_modules/next/cache", () => ({
  revalidatePath: (...args: unknown[]) => revalidatePath(...args),
}));
vi.mock("../../apps/operator-workspace/node_modules/next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));
vi.mock("../../apps/operator-workspace/src/server/viewer", () => ({
  requireViewer: async () => ({
    userId: "de000001-0000-4000-8000-000000000001",
  }),
}));
vi.mock("../../apps/operator-workspace/src/server/composition", () => ({
  getComposition: () => ({ businessDay: { reopenDay } }),
}));

const { reopenBusinessDay } =
  await import("../../apps/operator-workspace/src/server/close-day");
const { ReopenDayDialog } =
  await import("../../apps/operator-workspace/src/features/front-office/components/reopen-day-dialog");

afterEach(cleanup);
beforeEach(() => {
  reopenDay.mockReset();
  revalidatePath.mockReset();
  refresh.mockReset();
});

const PROPERTY = "d9000003-0000-4000-8000-000000000001";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.append(key, value);
  return data;
}

function refusal(reason: string) {
  return Object.assign(new Error("that day cannot be reopened"), {
    name: "ReopenDayError",
    reason,
  });
}

describe("the action", () => {
  const send = (reason = "closed too early") =>
    reopenBusinessDay(
      "idle",
      form({ property: PROPERTY, day: "2026-09-22", locale: "en", reason }),
    );

  it("measures the reason before it asks the module", async () => {
    expect(await send("ab")).toBe("reasonTooShort");
    expect(await send("x".repeat(CLOSE_REASON.max + 1))).toBe("reasonTooLong");
    expect(reopenDay).not.toHaveBeenCalled();
  });

  it("revalidates the screen and says done when the module reopened it", async () => {
    reopenDay.mockResolvedValue({ closeId: "c" });
    expect(await send()).toBe("done");
    expect(reopenDay).toHaveBeenCalledWith(
      "de000001-0000-4000-8000-000000000001",
      PROPERTY,
      "2026-09-22",
      "closed too early",
    );
    expect(revalidatePath).toHaveBeenCalledWith("/en/close-day");
  });

  it.each([
    ["not_closed", "notClosed"],
    ["not_latest", "notLatest"],
    ["not_permitted", "refused"],
  ])("answers the module's %s with %s", async (reason, outcome) => {
    reopenDay.mockRejectedValue(refusal(reason));
    expect(await send()).toBe(outcome);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("records an error the module did not raise as a refusal, instead of showing it as one", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    reopenDay.mockRejectedValue(new Error("connection lost"));
    expect(await send()).toBe("failed");
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });
});

function open() {
  render(
    <NextIntlClientProvider locale="en" messages={messages.en}>
      <ReopenDayDialog
        businessDate="2026-09-22"
        dateLabel="Sep 22"
        locale="en"
        propertyId={PROPERTY}
      />
    </NextIntlClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Reopen Sep 22" }));
}

describe("the dialog", () => {
  it("stops typing where the module stops accepting, and holds the submit until there is a reason", async () => {
    open();
    const reason = await screen.findByLabelText(
      "Why is the day being reopened?",
    );
    expect(reason).toHaveAttribute("maxLength", String(CLOSE_REASON.max));
    expect(reason).toHaveAttribute("minLength", String(CLOSE_REASON.min));
    expect(reason).toBeRequired();
    const submit = screen
      .getAllByRole("button", { name: "Reopen Sep 22" })
      .find((button) => button.getAttribute("type") === "submit")!;
    expect(submit).toBeDisabled();
    fireEvent.change(reason, { target: { value: "closed too early" } });
    expect(submit).toBeEnabled();
  });

  it.each([
    ["not_closed", "That day is no longer closed. Refresh the page."],
    ["not_latest", "reopen the later one first"],
    ["not_permitted", "That day cannot be reopened."],
  ])(
    "says what happened when the database answers %s",
    async (reason, words) => {
      reopenDay.mockRejectedValue(refusal(reason));
      open();
      fireEvent.change(
        await screen.findByLabelText("Why is the day being reopened?"),
        { target: { value: "closed too early" } },
      );
      fireEvent.click(
        screen
          .getAllByRole("button", { name: "Reopen Sep 22" })
          .find((button) => button.getAttribute("type") === "submit")!,
      );
      await waitFor(() => expect(screen.getByRole("alert")).toBeVisible());
      expect(screen.getByRole("alert")).toHaveTextContent(words);
    },
  );
});
