/**
 * The worker's export jobs, without a database: what they say, and when they run.
 *
 * `@ranza/data-export`'s runner is proved against a real database in
 * `tests/integration/data-export.test.ts`. What is left is this class, which
 * decides only when a pass runs and what gets logged — and an export failure
 * it swallowed would leave a row saying `internal_error` and no log saying why.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ExportRunner } from "../../packages/ranza/data-export/src";
import { DataExportService } from "../../apps/worker/src/export/data-export.service";
import { capturingTelemetry } from "./worker-telemetry";

function serviceRunning(runner: Partial<ExportRunner>) {
  const { telemetry, records, events } = capturingTelemetry();
  const service = new DataExportService(runner as ExportRunner, telemetry);
  return { service, records, events };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("a pass over the waiting exports", () => {
  it("EXP-S1-44: says nothing when nothing was waiting", async () => {
    const { service, events } = serviceRunning({
      processPendingExports: async () => ({
        processed: 0,
        succeeded: 0,
        failures: [],
        unrecorded: [],
      }),
    });

    await service.tickPending();

    expect(events()).toEqual([]);
  });

  it("EXP-S1-44: names every failure with the reason the row holds and the exception behind it", async () => {
    const { service, records } = serviceRunning({
      processPendingExports: async () => ({
        processed: 3,
        succeeded: 1,
        failures: [
          {
            exportId: "e-1",
            reason: "internal_error",
            error: new Error("relation does not exist"),
          },
          {
            exportId: "e-2",
            reason: "requester_not_permitted",
            error: new Error("export_refused:requester_not_permitted"),
          },
        ],
        unrecorded: [{ exportId: "e-1", error: new Error("no database") }],
      }),
    });

    await service.tickPending();

    expect(records()).toEqual([
      expect.objectContaining({
        level: "info",
        event: "data_export.pass_completed",
        meta: { waiting: 3, finished: 1, failed: 2 },
      }),
      expect.objectContaining({
        level: "error",
        event: "data_export.failed",
        meta: { exportId: "e-1", reason: "internal_error" },
        error: expect.objectContaining({ message: "relation does not exist" }),
      }),
      expect.objectContaining({
        level: "error",
        event: "data_export.failed",
        meta: { exportId: "e-2", reason: "requester_not_permitted" },
        error: expect.objectContaining({
          message: "export_refused:requester_not_permitted",
        }),
      }),
      expect.objectContaining({
        level: "error",
        event: "data_export.failure_unrecorded",
        meta: { exportId: "e-1" },
        error: expect.objectContaining({ message: "no database" }),
      }),
    ]);
  });

  it("EXP-S1-44: logs a pass that could not start, and does not throw it", async () => {
    const { service, records } = serviceRunning({
      processPendingExports: async () => {
        throw new Error("no database");
      },
    });

    await expect(service.tickPending()).resolves.toBeUndefined();
    expect(records()).toEqual([
      expect.objectContaining({
        level: "error",
        event: "worker.pass_failed",
        operation: "data_export.pending",
        error: expect.objectContaining({ message: "no database" }),
      }),
    ]);
  });

  it("EXP-S1-44: does not start a second pass while one is running", async () => {
    let finish!: () => void;
    const processPendingExports = vi.fn(
      () =>
        new Promise<Awaited<ReturnType<ExportRunner["processPendingExports"]>>>(
          (resolve) => {
            finish = () =>
              resolve({
                processed: 0,
                succeeded: 0,
                failures: [],
                unrecorded: [],
              });
          },
        ),
    );
    const { service } = serviceRunning({ processPendingExports });

    const first = service.tickPending();
    await service.tickPending();
    expect(processPendingExports).toHaveBeenCalledTimes(1);

    finish();
    await first;
  });
});

describe("the schedule and sweep passes", () => {
  it("EXP-S1-44: name a schedule that could not start and an export the sweep could not settle", async () => {
    const { service, records } = serviceRunning({
      processDueSchedules: async () => ({
        schedulesEvaluated: 1,
        exportsTriggered: 0,
        failures: [{ scheduleId: "s-1", error: new Error("boom") }],
      }),
      sweepExports: async () => ({
        stalled: 0,
        expired: 0,
        failures: [{ exportId: "e-9", error: new Error("locked") }],
      }),
    });

    await service.tickSchedules();
    await service.tickSweep();

    expect(records()).toEqual([
      expect.objectContaining({
        event: "data_export.schedule_failed",
        meta: { scheduleId: "s-1" },
        error: expect.objectContaining({ message: "boom" }),
      }),
      expect.objectContaining({
        event: "data_export.sweep_failed",
        meta: { exportId: "e-9" },
        error: expect.objectContaining({ message: "locked" }),
      }),
    ]);
  });
});
