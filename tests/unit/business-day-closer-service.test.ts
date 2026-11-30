/**
 * The worker's close job, without a database: what it says, and when it runs.
 *
 * `@ranza/business-day`'s closer is proved against a real database in
 * `tests/integration/business-day-closer.test.ts`. What is left is this class,
 * which decides only when a pass runs and what gets logged — and a failure it
 * swallowed, or a pass it ran twice at once, would not show up anywhere else.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  DayCloser,
  DayCloserReport,
} from "../../packages/ranza/business-day/src";
import { BusinessDayCloserService } from "../../apps/worker/src/business-day/business-day.closer";
import { capturingTelemetry } from "./worker-telemetry";

function serviceReturning(report: Promise<DayCloserReport>) {
  const closeDueDays = vi.fn(() => report);
  const { telemetry, records, events } = capturingTelemetry();
  const service = new BusinessDayCloserService(
    { closeDueDays } as DayCloser,
    telemetry,
  );
  return { service, closeDueDays, telemetry, records, events };
}

/** A report that arrives when the test says so, for a pass that is running. */
function pendingReport() {
  let finish!: (report: DayCloserReport) => void;
  const report = new Promise<DayCloserReport>((resolve) => {
    finish = resolve;
  });
  return {
    report,
    finish: () => finish({ due: 0, closed: 0, open: 0, failures: [] }),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the pass reports what it did", () => {
  it("says nothing when nothing closed and nothing failed", async () => {
    const { service, events } = serviceReturning(
      Promise.resolve({ due: 3, closed: 0, open: 3, failures: [] }),
    );

    await service.tick();

    expect(events()).toEqual([]);
  });

  it("logs what it closed, and every failure with its Property", async () => {
    const { service, records } = serviceReturning(
      Promise.resolve({
        due: 3,
        closed: 1,
        open: 1,
        failures: [{ propertyId: "p-broken", error: new Error("boom") }],
      }),
    );

    await service.tick();

    const [completed, failed] = records();
    expect(completed).toMatchObject({
      level: "info",
      event: "business_day.pass_completed",
      operation: "business_day.close",
      meta: { due: 3, closed: 1, waitingOnDesk: 1, failed: 1 },
    });
    expect(failed).toMatchObject({
      level: "error",
      event: "business_day.close_failed",
      meta: { propertyId: "p-broken" },
      error: { message: "boom" },
    });
    // One pass, one correlation id, on every line it wrote.
    expect(completed?.requestId).toBeDefined();
    expect(failed?.requestId).toBe(completed?.requestId);
  });

  it("logs a pass that could not start, and does not throw it", async () => {
    const { service, records, telemetry } = serviceReturning(
      Promise.reject(new Error("no database")),
    );

    await expect(service.tick()).resolves.toBeUndefined();
    expect(records()).toEqual([
      expect.objectContaining({
        level: "error",
        event: "worker.pass_failed",
        operation: "business_day.close",
        error: expect.objectContaining({ message: "no database" }),
      }),
    ]);
    expect(telemetry.metrics.snapshot().counters).toContainEqual({
      name: "worker.passes",
      labels: { operation: "business_day.close", outcome: "failed" },
      value: 1,
    });
  });
});

describe("one pass at a time", () => {
  it("does not start a second pass while one is running", async () => {
    const pending = pendingReport();
    const { service, closeDueDays } = serviceReturning(pending.report);

    const first = service.tick();
    await service.tick();
    pending.finish();
    await first;

    expect(closeDueDays).toHaveBeenCalledTimes(1);
  });

  it("lets the current pass finish on shutdown, and starts no other", async () => {
    const pending = pendingReport();
    const { service, closeDueDays } = serviceReturning(pending.report);

    const running = service.tick();
    let stopped = false;
    const stopping = service.onApplicationShutdown().then(() => {
      stopped = true;
    });
    await Promise.resolve();
    expect(stopped).toBe(false);

    pending.finish();
    await running;
    await stopping;
    await service.tick();

    expect(stopped).toBe(true);
    expect(closeDueDays).toHaveBeenCalledTimes(1);
  });
});
