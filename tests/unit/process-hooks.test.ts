/**
 * What each request host says when its process is in trouble or is told to stop,
 * without a process to kill: the listeners are captured, not installed, so a
 * test cannot end or poison the run that is executing it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../apps/operator-workspace/node_modules/server-only", () => ({}));
vi.mock("../../apps/guest-portal/node_modules/server-only", () => ({}));

const disconnectWorkspace = vi.fn(async () => {});
const disconnectPortal = vi.fn(async () => {});
vi.mock("../../apps/operator-workspace/src/server/composition", () => ({
  disconnectComposition: disconnectWorkspace,
}));
vi.mock("../../apps/guest-portal/src/server/composition", () => ({
  disconnectComposition: disconnectPortal,
}));

const workspace =
  await import("../../apps/operator-workspace/src/server/process-hooks");
const portal = await import("../../apps/guest-portal/src/server/process-hooks");

type Listener = (...args: unknown[]) => void;

function captureListeners() {
  const listeners = new Map<string, Listener>();
  vi.spyOn(process, "on").mockImplementation(((event: string, fn: Listener) => {
    listeners.set(event, fn);
    return process;
  }) as never);
  vi.spyOn(process, "once").mockImplementation(((
    event: string,
    fn: Listener,
  ) => {
    listeners.set(event, fn);
    return process;
  }) as never);
  return listeners;
}

function forget() {
  const g = globalThis as Record<string, unknown>;
  delete g.ranzaProcessHooks;
  delete g.ranzaPortalProcessHooks;
}

beforeEach(forget);
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  disconnectWorkspace.mockClear();
  disconnectPortal.mockClear();
  forget();
});

describe.each([
  ["the Workspace", workspace, disconnectWorkspace, "operator-workspace"],
  ["the Portal", portal, disconnectPortal, "guest-portal"],
] as const)("%s", (_name, host, disconnect, service) => {
  it("records an unhandled rejection and an uncaught exception as errors, and carries on", () => {
    const listeners = captureListeners();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    host.registerProcessHooks();
    listeners.get("unhandledRejection")?.(new Error("nobody caught me"));
    listeners.get("uncaughtException")?.(
      new Error("thrown"),
      "uncaughtException",
    );

    const records = log.mock.calls.map(
      (call) => JSON.parse(String(call[0])) as Record<string, unknown>,
    );
    expect(records).toEqual([
      expect.objectContaining({
        level: "error",
        service,
        event: "process.unhandled_rejection",
        error: expect.objectContaining({ message: "nobody caught me" }),
      }),
      expect.objectContaining({
        level: "error",
        service,
        event: "process.uncaught_exception",
        meta: { origin: "uncaughtException" },
      }),
    ]);
  });

  it("registers once however many times it is asked", () => {
    const on = vi
      .spyOn(process, "on")
      .mockImplementation((() => process) as never);

    host.registerProcessHooks();
    host.registerProcessHooks();

    expect(on).toHaveBeenCalledTimes(2);
  });

  it("leaves signals to Next unless the deploy hands them over", () => {
    vi.stubEnv("NEXT_MANUAL_SIG_HANDLE", "");
    const listeners = captureListeners();

    host.registerProcessHooks();

    expect(listeners.has("SIGTERM")).toBe(false);
    expect(listeners.has("SIGINT")).toBe(false);
  });

  it("releases the connection pools and exits 143 on SIGTERM, when it owns signals", async () => {
    vi.stubEnv("NEXT_MANUAL_SIG_HANDLE", "true");
    const listeners = captureListeners();
    const exit = vi
      .spyOn(process, "exit")
      .mockImplementation((() => undefined) as never);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});

    host.registerProcessHooks();
    listeners.get("SIGTERM")?.();
    await vi.waitFor(() => expect(exit).toHaveBeenCalled());

    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(143);
    const events = log.mock.calls.map(
      (call) => (JSON.parse(String(call[0])) as { event: string }).event,
    );
    expect(events).toEqual(["process.stopping", "process.stopped"]);
  });

  it("still exits when the pools will not close, and says why", async () => {
    vi.stubEnv("NEXT_MANUAL_SIG_HANDLE", "true");
    disconnect.mockRejectedValueOnce(new Error("pool is stuck"));
    const listeners = captureListeners();
    const exit = vi
      .spyOn(process, "exit")
      .mockImplementation((() => undefined) as never);
    vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    host.registerProcessHooks();
    listeners.get("SIGINT")?.();
    await vi.waitFor(() => expect(exit).toHaveBeenCalled());

    expect(exit).toHaveBeenCalledWith(130);
    expect(JSON.parse(String(error.mock.calls[0]?.[0]))).toMatchObject({
      event: "process.shutdown_failed",
      error: { message: "pool is stuck" },
    });
  });

  it("does not run its shutdown twice when two signals arrive", async () => {
    vi.stubEnv("NEXT_MANUAL_SIG_HANDLE", "true");
    const listeners = captureListeners();
    const exit = vi
      .spyOn(process, "exit")
      .mockImplementation((() => undefined) as never);
    vi.spyOn(console, "log").mockImplementation(() => {});

    host.registerProcessHooks();
    listeners.get("SIGTERM")?.();
    listeners.get("SIGINT")?.();
    await vi.waitFor(() => expect(exit).toHaveBeenCalled());

    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});
