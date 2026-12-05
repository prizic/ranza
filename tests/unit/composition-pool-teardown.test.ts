/**
 * PG-S10-09: stopping the workspace closes the worker pool a payment webhook
 * opened, not only the request composition. @ranza/db is mocked: what is under
 * test is which clients the host closes, and that it closes them whichever of
 * the two was ever opened.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../apps/operator-workspace/node_modules/server-only", () => ({}));
vi.mock("../../apps/operator-workspace/src/server/telemetry", () => ({
  telemetry: () => ({ logger: { error: vi.fn() } }),
}));

const clients: { url: string; $disconnect: ReturnType<typeof vi.fn> }[] = [];
vi.mock(
  "../../apps/operator-workspace/node_modules/@ranza/db",
  async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    createPrismaClient: (url: string) => {
      const client = { url, $disconnect: vi.fn(async () => {}) };
      clients.push(client);
      return client;
    },
  }),
);

const { disconnectComposition, getPaymentWebhookHandler } =
  await import("../../apps/operator-workspace/src/server/composition");

const WORKER_URL = "postgresql://ranza_worker@worker.test/ranza";
const globals = globalThis as Record<string, unknown>;

beforeEach(() => {
  clients.length = 0;
  vi.stubEnv("WORKER_DATABASE_URL", WORKER_URL);
  vi.stubEnv("DATABASE_URL", "postgresql://ranza_app@app.test/ranza");
  vi.stubEnv("DIRECT_URL", "postgresql://owner@owner.test/ranza");
});

afterEach(async () => {
  await disconnectComposition();
  vi.unstubAllEnvs();
});

describe("disconnectComposition", () => {
  it("PG-S10-09: closes the worker pool a payment webhook opened, with no request composition ever built", async () => {
    getPaymentWebhookHandler();
    expect(clients.map((client) => client.url)).toEqual([WORKER_URL]);
    expect(globals.ranzaComposition).toBeUndefined();

    await disconnectComposition();

    expect(clients[0]?.$disconnect).toHaveBeenCalledTimes(1);
    expect(globals.ranzaPaymentWebhook).toBeUndefined();
    expect(globals.ranzaPaymentWebhookDb).toBeUndefined();
  });

  it("PG-S10-09: closes both pools when both were opened", async () => {
    const composed = { disconnect: vi.fn(async () => {}) };
    globals.ranzaComposition = composed;
    getPaymentWebhookHandler();

    await disconnectComposition();

    expect(composed.disconnect).toHaveBeenCalledTimes(1);
    expect(clients[0]?.$disconnect).toHaveBeenCalledTimes(1);
    expect(globals.ranzaComposition).toBeUndefined();
  });

  it("PG-S10-09: still closes the worker pool when the request composition fails to close, and says so", async () => {
    globals.ranzaComposition = {
      disconnect: vi.fn(async () => {
        throw new Error("pool already ended");
      }),
    };
    getPaymentWebhookHandler();

    await expect(disconnectComposition()).rejects.toThrow("pool already ended");
    expect(clients[0]?.$disconnect).toHaveBeenCalledTimes(1);
  });

  it("does nothing, and opens nothing, when neither pool was ever built", async () => {
    await expect(disconnectComposition()).resolves.toBeUndefined();
    expect(clients).toEqual([]);
  });

  it("reuses the one worker pool for every delivery, so there is one to close", () => {
    expect(getPaymentWebhookHandler()).toBe(getPaymentWebhookHandler());
    expect(clients).toHaveLength(1);
  });
});
