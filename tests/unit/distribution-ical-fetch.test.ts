/**
 * Reading a calendar feed a Staff Member typed the address of.
 *
 * The address rules are asserted to hold BEFORE a socket exists: a name that
 * resolves to a private address is pointed at a listener on this machine, and
 * the listener must see no connection. The same arrangement with loopback
 * allowed does connect, which is what shows the listener can see one.
 *
 * Timeouts, the size cap, retries and the breaker run against a feed served
 * over http on loopback, which the test-only `allowLoopbackHttp` lets through;
 * the sleep, the clock and the jitter are injected so nothing here waits.
 */
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { createServer as createTcpServer, type AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createDistributionModule,
  createIcalFeedAdapter,
  createSafeIcalFetch,
  DistributionRefusedError,
  IcalFetchError,
  isSafeFeedUrl,
  type IcalNameResolver,
} from "../../packages/ranza/distribution/src";

const servers: { close(): void }[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) server.close();
});

type Handler = (request: IncomingMessage, response: ServerResponse) => void;

/** A feed on loopback; `hits` counts requests that reached it. */
async function feed(handler: Handler) {
  const state = { hits: 0 };
  const server: Server = createServer((request, response) => {
    state.hits += 1;
    handler(request, response);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  servers.push({
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  });
  const { port } = server.address() as AddressInfo;
  return { state, url: `http://127.0.0.1:${port}/feed.ics`, port };
}

/** A bare TCP listener that counts connections, whatever protocol arrives. */
async function listener() {
  const state = { connections: 0 };
  const server = createTcpServer((socket) => {
    state.connections += 1;
    socket.destroy();
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  servers.push(server);
  return { state, port: (server.address() as AddressInfo).port };
}

const resolvingTo =
  (...addresses: string[]): IcalNameResolver =>
  () =>
    Promise.resolve(
      addresses.map((address) => ({
        address,
        family: address.includes(":") ? 6 : 4,
      })),
    );

async function failureOf(promise: Promise<unknown>): Promise<IcalFetchError> {
  const error: unknown = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(IcalFetchError);
  return error as IcalFetchError;
}

const instant = {
  sleep: () => Promise.resolve(),
  random: () => 0.5,
};

describe("a feed address that is not public is refused before anything is resolved", () => {
  it.each([
    "http://calendar.example.com/a.ics",
    "https://127.0.0.1/feed.ics",
    "https://169.254.169.254/latest/meta-data/",
    "https://localhost/a.ics",
    "https://[::1]/a.ics",
    "https://[::ffff:10.0.0.5]/a.ics",
    "https://10.0.0.5/a.ics",
    "https://cal.internal/a.ics",
    "https://printer.local/a.ics",
    "https://user:secret@calendar.example.com/a.ics",
    "ftp://calendar.example.com/a.ics",
    "not a url",
  ])("PG-S8-20: %s is refused as blocked", async (address) => {
    const resolveName = vi.fn(resolvingTo("93.184.216.34"));
    const fetchFeed = createSafeIcalFetch({ resolveName, ...instant });
    expect((await failureOf(fetchFeed(address))).reason).toBe("blocked");
    expect(resolveName).not.toHaveBeenCalled();
    expect(isSafeFeedUrl(address)).toBe(false);
  });

  it("PG-S8-20: a public https feed address is acceptable text", () => {
    expect(isSafeFeedUrl("https://calendar.example.com/a.ics")).toBe(true);
  });
});

describe("a name that resolves to a private address connects nowhere", () => {
  it.each([
    ["10.0.0.5"],
    ["::1"],
    ["127.0.0.1"],
    ["169.254.169.254"],
    ["93.184.216.34", "10.0.0.5"],
  ])(
    "PG-S8-21: a name resolving to %s is refused before connecting",
    async (...addresses) => {
      const target = await listener();
      const fetchFeed = createSafeIcalFetch({
        resolveName: resolvingTo(...addresses),
        maxRetries: 0,
        ...instant,
      });
      const failure = await failureOf(
        fetchFeed(`https://feed.example.test:${target.port}/a.ics`),
      );
      expect(failure.reason).toBe("blocked");
      expect(target.state.connections).toBe(0);
    },
  );

  it("PG-S8-21: the same name with loopback allowed does connect, so the listener can see one", async () => {
    const target = await listener();
    const fetchFeed = createSafeIcalFetch({
      allowLoopbackHttp: true,
      resolveName: resolvingTo("127.0.0.1"),
      maxRetries: 0,
      ...instant,
    });
    await failureOf(
      fetchFeed(`https://feed.example.test:${target.port}/a.ics`),
    );
    expect(target.state.connections).toBe(1);
  });
});

describe("what a feed may do once it answers", () => {
  it("PG-S8-22: a redirect is answered, never followed", async () => {
    const elsewhere = await feed((_request, response) => response.end("x"));
    const redirecting = await feed((_request, response) => {
      response.writeHead(302, { location: elsewhere.url });
      response.end();
    });
    const fetchFeed = createSafeIcalFetch({
      allowLoopbackHttp: true,
      ...instant,
    });
    const response = await fetchFeed(redirecting.url);
    expect(response.status).toBe(302);
    expect(elsewhere.state.hits).toBe(0);
  });

  it("PG-S8-22: a feed that does not answer in time is a timeout", async () => {
    const silent = await feed(() => undefined);
    const fetchFeed = createSafeIcalFetch({
      allowLoopbackHttp: true,
      timeoutMs: 50,
      maxRetries: 0,
      ...instant,
    });
    expect((await failureOf(fetchFeed(silent.url))).reason).toBe("timeout");
  });

  it("PG-S8-22: a feed declaring more than the cap is refused and not retried", async () => {
    const large = await feed((_request, response) => {
      response.writeHead(200, { "content-length": "2048" });
      response.end("x".repeat(2048));
    });
    const fetchFeed = createSafeIcalFetch({
      allowLoopbackHttp: true,
      maxBodyBytes: 1024,
      ...instant,
    });
    expect((await failureOf(fetchFeed(large.url))).reason).toBe("too_large");
    expect(large.state.hits).toBe(1);
  });

  it("PG-S8-22: a chunked feed is cut off once it passes the cap", async () => {
    const streaming = await feed((_request, response) => {
      response.writeHead(200);
      response.write("x".repeat(800));
      response.write("x".repeat(800));
      response.end();
    });
    const fetchFeed = createSafeIcalFetch({
      allowLoopbackHttp: true,
      maxBodyBytes: 1024,
      ...instant,
    });
    expect((await failureOf(fetchFeed(streaming.url))).reason).toBe(
      "too_large",
    );
  });
});

describe("retrying with full jitter", () => {
  function answering(...statuses: number[]) {
    return (_request: IncomingMessage, response: ServerResponse) => {
      response.writeHead(statuses.shift() ?? 200);
      response.end("BEGIN:VCALENDAR\nEND:VCALENDAR");
    };
  }

  it("PG-S8-23: a 5xx is tried twice more, each wait drawn below the doubling step", async () => {
    const flaky = await feed(answering(503, 502, 200));
    const waits: number[] = [];
    const fetchFeed = createSafeIcalFetch({
      allowLoopbackHttp: true,
      random: () => 0.5,
      sleep: (ms) => {
        waits.push(ms);
        return Promise.resolve();
      },
    });
    const response = await fetchFeed(flaky.url);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("BEGIN:VCALENDAR");
    expect(flaky.state.hits).toBe(3);
    expect(waits).toEqual([125, 250]);
  });

  it("PG-S8-23: a 429 is retried", async () => {
    const throttled = await feed(answering(429, 200));
    const fetchFeed = createSafeIcalFetch({
      allowLoopbackHttp: true,
      ...instant,
    });
    expect((await fetchFeed(throttled.url)).status).toBe(200);
    expect(throttled.state.hits).toBe(2);
  });

  it("PG-S8-23: a 4xx is never retried", async () => {
    const missing = await feed(answering(404));
    const fetchFeed = createSafeIcalFetch({
      allowLoopbackHttp: true,
      ...instant,
    });
    expect((await fetchFeed(missing.url)).status).toBe(404);
    expect(missing.state.hits).toBe(1);
  });

  it("PG-S8-23: after two retries the last 5xx is the answer", async () => {
    const down = await feed(answering(503, 503, 503, 200));
    const fetchFeed = createSafeIcalFetch({
      allowLoopbackHttp: true,
      ...instant,
    });
    expect((await fetchFeed(down.url)).status).toBe(503);
    expect(down.state.hits).toBe(3);
  });
});

describe("the circuit breaker, per host", () => {
  const unavailable = (_request: IncomingMessage, response: ServerResponse) => {
    response.writeHead(503);
    response.end();
  };

  it("PG-S8-24: five failures in a row rest the host for the cooldown, and other hosts are untouched", async () => {
    const down = await feed(unavailable);
    const up = await feed((_request, response) => response.end("ok"));
    let clock = 1_000;
    const fetchFeed = createSafeIcalFetch({
      allowLoopbackHttp: true,
      maxRetries: 0,
      now: () => clock,
      ...instant,
    });
    for (let call = 0; call < 5; call += 1) {
      expect((await fetchFeed(down.url)).status).toBe(503);
    }
    expect((await failureOf(fetchFeed(down.url))).reason).toBe("circuit_open");
    expect(down.state.hits).toBe(5);
    expect((await fetchFeed(up.url)).status).toBe(200);

    clock += 29_999;
    expect((await failureOf(fetchFeed(down.url))).reason).toBe("circuit_open");
    expect(down.state.hits).toBe(5);

    // Cooled down: one trial goes through, and failing it rests the host again.
    clock += 1;
    expect((await fetchFeed(down.url)).status).toBe(503);
    expect(down.state.hits).toBe(6);
    expect((await failureOf(fetchFeed(down.url))).reason).toBe("circuit_open");
  });

  it("PG-S8-24: a success clears the count", async () => {
    const statuses = [503, 503, 503, 503, 200, 503, 503, 503, 503];
    const recovering = await feed((_request, response) => {
      response.writeHead(statuses.shift() ?? 503);
      response.end();
    });
    const fetchFeed = createSafeIcalFetch({
      allowLoopbackHttp: true,
      maxRetries: 0,
      ...instant,
    });
    for (let call = 0; call < 9; call += 1) await fetchFeed(recovering.url);
    expect((await fetchFeed(recovering.url)).status).toBe(503);
    expect(recovering.state.hits).toBe(10);
  });

  it("PG-S8-24: a refused address does not count against the host", async () => {
    const fetchFeed = createSafeIcalFetch({
      resolveName: resolvingTo("10.0.0.5"),
      maxRetries: 0,
      breaker: { failureThreshold: 1 },
      ...instant,
    });
    for (let call = 0; call < 3; call += 1) {
      expect(
        (await failureOf(fetchFeed("https://feed.example.test/a.ics"))).reason,
      ).toBe("blocked");
    }
  });
});

describe("what the iCal adapter makes of a refused fetch", () => {
  const connection = {
    channelCode: "ical_feed" as const,
    externalPropertyId: "p",
  };

  it("PG-S8-25: a feed address that is not public is feed_not_public, without fetching", async () => {
    const fetchFeed = vi.fn();
    const adapter = createIcalFeedAdapter({ fetch: fetchFeed });
    await expect(
      adapter.pull({ ...connection, feedUrl: "https://127.0.0.1/a.ics" }),
    ).rejects.toMatchObject({ reason: "feed_not_public" });
    expect(fetchFeed).not.toHaveBeenCalled();
  });

  it("PG-S8-25: a name the fetch refused to connect to is feed_not_public", async () => {
    const adapter = createIcalFeedAdapter({
      fetch: createSafeIcalFetch({
        resolveName: resolvingTo("10.0.0.5"),
        ...instant,
      }),
    });
    await expect(
      adapter.pull({
        ...connection,
        feedUrl: "https://feed.example.test/a.ics",
      }),
    ).rejects.toMatchObject({ reason: "feed_not_public" });
  });

  it("PG-S8-25: a feed address that is not public is refused when the connection is saved", async () => {
    const distribution = createDistributionModule({
      db: {} as never,
      adapters: [],
    });
    await expect(
      distribution.saveConnection("user", "property", {
        id: null,
        channelCode: "ical_feed",
        externalPropertyId: "p",
        feedUrl: "https://169.254.169.254/latest/meta-data/",
        defaultRatePlanId: null,
        syncMode: "pull_only",
      }),
    ).rejects.toMatchObject({ reason: "feed_not_public" });
  });

  it("PG-S8-25: a feed that timed out is adapter_unavailable", async () => {
    const adapter = createIcalFeedAdapter({
      fetch: () =>
        Promise.reject(new IcalFetchError("timeout", "no feed in time")),
    });
    const refusal: unknown = await adapter
      .pull({ ...connection, feedUrl: "https://feed.example.test/a.ics" })
      .catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(DistributionRefusedError);
    expect(refusal).toMatchObject({ reason: "adapter_unavailable" });
  });
});
