/**
 * Reporting a fault in a room from the Housekeeping board (HK-MNT-1).
 *
 * `app.report_room_issue_to_maintenance` is proved against the database in
 * `tests/integration/maintenance-escalation.test.ts`. These are the rows only
 * the interface keeps: the row opens the report where it stands, the room is
 * never asked for, a short title cannot be sent, the answer names the work
 * order, and a viewer the database would refuse is not offered the dialog.
 */
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  HousekeepingBoard as Board,
  HousekeepingRoom,
} from "../../packages/ranza/housekeeping/src";
import { messages } from "../../apps/operator-workspace/src/messages";
import type { SupportedLocale } from "../../packages/i18n/src";

const raiseRoomIssue = vi.fn();
vi.mock("../../apps/operator-workspace/src/server/work-order-raising", () => ({
  raiseRoomIssue: (...args: unknown[]) => raiseRoomIssue(...args),
}));
vi.mock("../../apps/operator-workspace/src/server/housekeeping", () => ({
  markRooms: vi.fn(),
  markStayoverCleaned: vi.fn(),
  undoStayoverCleaned: vi.fn(),
  setStayover: vi.fn(),
}));
vi.mock("../../apps/operator-workspace/node_modules/next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("../../apps/operator-workspace/node_modules/next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

const { HousekeepingBoard } =
  await import("../../apps/operator-workspace/src/features/housekeeping/components/housekeeping-board");

Element.prototype.scrollIntoView = vi.fn();

const ROOM: HousekeepingRoom = {
  unitId: "5a000000-0000-4000-8000-000000000001",
  name: "A-101",
  unitType: "room",
  building: "Blok A",
  floor: 1,
  bedCount: 0,
  status: "dirty",
  ready: false,
  changedAt: null,
  inHouse: false,
  outOfService: false,
};

const BOARD: Board = {
  rooms: [ROOM],
  counts: { rooms: 1, dirty: 1, clean: 0, inspected: 0 },
  mayMark: true,
};

const LIMITS = { titleMin: 3, titleMax: 200, details: 2000 };
const REPORT_HREF = "/en/maintenance?property=p1&report=";

function show(
  options: {
    locale?: SupportedLocale;
    reportFault?: boolean;
    reportHref?: string | null;
  } = {},
) {
  const locale = options.locale ?? "en";
  cleanup();
  return render(
    <NextIntlClientProvider locale={locale} messages={messages[locale]}>
      <HousekeepingBoard
        allHref=""
        board={BOARD}
        days={{}}
        locale={locale}
        markLimit={60}
        narrowed={null}
        propertyName="Deniz Otel"
        reportFault={options.reportFault === false ? null : { limits: LIMITS }}
        reportHref={
          options.reportHref === undefined ? REPORT_HREF : options.reportHref
        }
        timeZone="Europe/Istanbul"
      />
    </NextIntlClientProvider>,
  );
}

function openReport(locale: SupportedLocale = "en") {
  fireEvent.click(
    screen.getAllByRole("button", {
      name: messages[locale].housekeeping.reportProblem,
    })[0]!,
  );
  return screen.getByRole("dialog");
}

beforeEach(() =>
  raiseRoomIssue.mockResolvedValue({ status: "done", number: 12 }),
);
afterEach(() => {
  cleanup();
  raiseRoomIssue.mockReset();
});

describe("the row's Report a problem (HK-MNT-1)", () => {
  it("opens the report on the board, on the room that was pressed", () => {
    show();
    const dialog = openReport();
    expect(within(dialog).getByText("A-101")).toBeTruthy();
    expect(
      within(dialog).queryByRole("combobox", { name: /room/i }),
    ).toBeNull();
  });

  it("will not send a title shorter than the module accepts", () => {
    show();
    const dialog = openReport();
    const send = within(dialog).getByRole("button", { name: "Report" });
    expect(send).toBeDisabled();
    fireEvent.change(within(dialog).getByRole("textbox", { name: /wrong/i }), {
      target: { value: "ab" },
    });
    expect(send).toBeDisabled();
    fireEvent.change(within(dialog).getByRole("textbox", { name: /wrong/i }), {
      target: { value: "Shower drain blocked" },
    });
    expect(send).toBeEnabled();
  });

  it("sends the room, the words and the usual priority, then names the work order", async () => {
    show();
    const dialog = openReport();
    fireEvent.change(within(dialog).getByRole("textbox", { name: /wrong/i }), {
      target: { value: "Shower drain blocked" },
    });
    fireEvent.change(within(dialog).getByLabelText(/Details/), {
      target: { value: "Water stands after use" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Report" }));

    await waitFor(() =>
      expect(raiseRoomIssue).toHaveBeenCalledWith({
        locale: "en",
        unitId: ROOM.unitId,
        title: "Shower drain blocked",
        details: "Water stands after use",
        priority: "this_week",
      }),
    );
    expect(await within(dialog).findByText("Reported as MT-12.")).toBeTruthy();
  });

  it("says what went wrong and keeps what was typed, so it can be sent again", async () => {
    raiseRoomIssue.mockResolvedValue({ status: "refused" });
    show();
    const dialog = openReport();
    const title = within(dialog).getByRole("textbox", { name: /wrong/i });
    fireEvent.change(title, { target: { value: "Shower drain blocked" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Report" }));
    expect(
      await within(dialog).findByText(
        messages.en.housekeeping.reportFault.refused,
      ),
    ).toBeTruthy();
    expect(title).toHaveValue("Shower drain blocked");
    await waitFor(() =>
      expect(
        within(dialog).getByRole("button", { name: "Report" }),
      ).toBeEnabled(),
    );
  });

  it("points a room that has to come out of service at the full report, on that room", () => {
    show();
    const dialog = openReport();
    const link = within(dialog).getByRole("link", {
      name: messages.en.housekeeping.reportFault.fullReport,
    });
    expect(link).toHaveAttribute("href", `${REPORT_HREF}${ROOM.unitId}`);
  });

  it("starts fresh the next time it is opened", () => {
    show();
    let dialog = openReport();
    fireEvent.change(within(dialog).getByRole("textbox", { name: /wrong/i }), {
      target: { value: "Shower drain blocked" },
    });
    fireEvent.click(
      within(dialog).getAllByRole("button", { name: "Close" })[0]!,
    );
    dialog = openReport();
    expect(within(dialog).getByRole("textbox", { name: /wrong/i })).toHaveValue(
      "",
    );
  });

  it("falls back to Maintenance's own form for somebody the database would refuse", () => {
    show({ reportFault: false });
    const link = screen.getByRole("link", {
      name: messages.en.housekeeping.reportProblem,
    });
    expect(link).toHaveAttribute("href", `${REPORT_HREF}${ROOM.unitId}`);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("offers nothing to somebody who may not report at all", () => {
    show({ reportFault: false, reportHref: null });
    expect(
      screen.queryByText(messages.en.housekeeping.reportProblem),
    ).toBeNull();
  });

  it.each(["tr", "ar"] as const)("is worded in %s", (locale) => {
    show({ locale });
    const dialog = openReport(locale);
    expect(
      within(dialog).getByText(messages[locale].housekeeping.reportFault.lead),
    ).toBeTruthy();
  });
});
