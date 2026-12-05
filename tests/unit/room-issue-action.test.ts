/**
 * The server action behind the Housekeeping row's Report a problem (HK-MNT-1):
 * what reaches the module, and what each refusal becomes. The database's own
 * gates are proved in `tests/integration/maintenance-escalation.test.ts`.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const reportRoomIssue = vi.fn();
const revalidatePath = vi.fn();
const error = vi.fn();

vi.mock("../../apps/operator-workspace/node_modules/server-only", () => ({}));
vi.mock("server-only", () => ({}));
vi.mock("../../apps/operator-workspace/node_modules/next/cache", () => ({
  revalidatePath: (...args: unknown[]) => revalidatePath(...args),
}));
vi.mock("../../apps/operator-workspace/src/server/viewer", () => ({
  currentViewer: async () => ({ userId: VIEWER }),
}));
vi.mock("../../apps/operator-workspace/src/server/telemetry", () => ({
  telemetry: () => ({ logger: { error } }),
}));
vi.mock("../../apps/operator-workspace/src/server/composition", () => ({
  getComposition: () => ({ maintenance: { reportRoomIssue } }),
}));

const VIEWER = "de000001-0000-4000-8000-000000000001";
const UNIT = "5a000000-0000-4000-8000-000000000001";

const { raiseRoomIssue } =
  await import("../../apps/operator-workspace/src/server/work-order-raising");

const input = {
  locale: "en",
  unitId: UNIT,
  title: "Shower drain blocked",
  details: "",
  priority: "urgent",
};

function named(name: string, extra: Record<string, unknown> = {}) {
  return Object.assign(new Error(name), { name, ...extra });
}

beforeEach(() => {
  reportRoomIssue.mockReset().mockResolvedValue({ requestId: "r1", number: 7 });
  revalidatePath.mockReset();
  error.mockReset();
});

describe("raising a room issue from Housekeeping (HK-MNT-1)", () => {
  it("hands the module the viewer, the room and the words, and says which work order", async () => {
    await expect(raiseRoomIssue(input)).resolves.toEqual({
      status: "done",
      number: 7,
    });
    expect(reportRoomIssue).toHaveBeenCalledWith(VIEWER, UNIT, {
      title: "Shower drain blocked",
      details: "",
      priority: "urgent",
    });
  });

  it("refreshes the board it came from and the maintenance board", async () => {
    await raiseRoomIssue(input);
    expect(revalidatePath).toHaveBeenCalledWith("/en/housekeeping");
    expect(revalidatePath).toHaveBeenCalledWith("/en/maintenance");
  });

  it.each([
    ["a priority nobody offers", { priority: "whenever" }],
    ["a room id that is not one", { unitId: "A-101" }],
    ["a locale the Workspace does not speak", { locale: "xx" }],
  ])("is invalid for %s, and asks nothing of the module", async (_, patch) => {
    await expect(raiseRoomIssue({ ...input, ...patch })).resolves.toEqual({
      status: "invalid",
    });
    expect(reportRoomIssue).not.toHaveBeenCalled();
  });

  it("is invalid for a title the module rejects", async () => {
    reportRoomIssue.mockRejectedValue(named("MaintenanceInputError"));
    await expect(raiseRoomIssue(input)).resolves.toEqual({ status: "invalid" });
  });

  it("is refused when the database says no, and that is not recorded as a fault", async () => {
    reportRoomIssue.mockRejectedValue(named("MaintenanceRefusedError"));
    await expect(raiseRoomIssue(input)).resolves.toEqual({ status: "refused" });
    expect(error).not.toHaveBeenCalled();
  });

  it("reports anything else as a failure, and records it by kind only", async () => {
    reportRoomIssue.mockRejectedValue(named("Error", { code: "08006" }));
    await expect(raiseRoomIssue(input)).resolves.toEqual({ status: "failed" });
    expect(error).toHaveBeenCalledWith(
      "desk.command_failed",
      expect.objectContaining({ operation: "room_issue.report" }),
    );
  });
});
