/**
 * The worker's notification job, without a database: what it says, and when it
 * runs. The dispatcher it calls is proved in notifications.test.ts and, against
 * a real database, in tests/integration/notifications.test.ts. What is left is
 * this class, which decides only when a pass runs and what is logged — and a
 * log line that carried an address or a link would put a credential in the one
 * place more people read than a mailbox.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  DispatchReport,
  NotificationDispatcher,
} from "../../packages/platform/notifications/src";
import { NotificationDeliveryService } from "../../apps/worker/src/notifications/notification-delivery.service";

const EMPTY: DispatchReport = {
  claimed: 0,
  sent: 0,
  retrying: 0,
  deadLettered: 0,
  pausedChannels: [],
  unrecorded: [],
  outcomes: [],
};

function serviceRunning(report: Partial<DispatchReport> | Error) {
  const dispatch = vi.fn(async () => {
    if (report instanceof Error) throw report;
    return { ...EMPTY, ...report };
  });
  const service = new NotificationDeliveryService({
    dispatch,
  } as unknown as NotificationDispatcher);
  const { logger } = service as unknown as {
    logger: Record<"log" | "warn" | "error", (message: string) => void>;
  };
  return {
    service,
    dispatch,
    log: vi.spyOn(logger, "log").mockImplementation(() => {}),
    warn: vi.spyOn(logger, "warn").mockImplementation(() => {}),
    error: vi.spyOn(logger, "error").mockImplementation(() => {}),
  };
}

const outcome = (status: "sent" | "failed" | "dead_letter") => ({
  messageId: "a4000000-0000-4000-8000-000000000001",
  organizationId: "a2000000-0000-4000-8000-000000000001",
  channel: "email" as const,
  templateKey: "staff_invitation",
  attempt: 2,
  status,
  providerStatus: status === "sent" ? "200" : "503",
});

afterEach(() => vi.restoreAllMocks());

describe("a pass over the due messages", () => {
  it("NT-S1-40: says nothing when nothing was due", async () => {
    const { service, log, warn, error } = serviceRunning({});
    await service.tick();
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it("NT-S1-41: logs a message that was sent, one that will be retried, and one given up on, each at its own level", async () => {
    const { service, log, warn, error } = serviceRunning({
      outcomes: [outcome("sent"), outcome("failed"), outcome("dead_letter")],
    });
    await service.tick();
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("notification.sent"),
    );
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("notification.attempt_failed"),
    );
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("notification.dead_lettered"),
    );
  });

  it("NT-S1-42: names ids, a template and a code, and no address or link", async () => {
    const { service, log, warn, error } = serviceRunning({
      outcomes: [outcome("sent"), outcome("failed"), outcome("dead_letter")],
    });
    await service.tick();
    const everything = JSON.stringify([
      ...log.mock.calls,
      ...warn.mock.calls,
      ...error.mock.calls,
    ]);
    expect(everything).toContain("a4000000-0000-4000-8000-000000000001");
    expect(everything).toContain("staff_invitation");
    expect(everything).not.toMatch(/@|https?:/);
  });

  it("NT-S1-43: says a channel is being left alone, and a lost outcome that will be re-sent", async () => {
    const { service, warn, error } = serviceRunning({
      pausedChannels: ["email"],
      unrecorded: [
        {
          messageId: "a4000000-0000-4000-8000-000000000002",
          error: new Error("connection lost"),
        },
      ],
    });
    await service.tick();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("notification.channel_paused"),
    );
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("notification.outcome_unrecorded"),
    );
  });

  it("NT-S1-44: logs a pass that could not run and does not throw, because a rejected interval takes the process down", async () => {
    const { service, error } = serviceRunning(
      new Error("the database is unreachable"),
    );
    await expect(service.tick()).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining(
        "notification.pass_failed: the database is unreachable",
      ),
    );
  });

  it("NT-S1-45: does not start a second pass while one is running", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { service, dispatch } = serviceRunning({});
    dispatch.mockImplementationOnce(async () => {
      await gate;
      return EMPTY;
    });
    const first = service.tick();
    await service.tick();
    expect(dispatch).toHaveBeenCalledTimes(1);
    release();
    await first;
  });

  it("NT-S1-46: waits for the pass in flight on shutdown, and starts none after", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { service, dispatch } = serviceRunning({});
    dispatch.mockImplementationOnce(async () => {
      await gate;
      return EMPTY;
    });
    const running = service.tick();
    let drained = false;
    const shutdown = service.onApplicationShutdown().then(() => {
      drained = true;
    });
    await Promise.resolve();
    expect(drained).toBe(false);
    release();
    await shutdown;
    await running;
    expect(drained).toBe(true);

    await service.tick();
    expect(dispatch).toHaveBeenCalledTimes(1);
  });
});
