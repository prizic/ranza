import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "../../packages/db/src";
import {
  NotificationInputError,
  createCircuitBreaker,
  createLogSinkEmailTransport,
  createMemorySinkEmailTransport,
  createNetgsmSmsTransport,
  createNotificationDispatcher,
  createResendEmailTransport,
  createTwilioSmsTransport,
  enqueueMessageWithin,
  listMessages,
  resolveEmailTransport,
  resolveSmsTransport,
  retryDelaySeconds,
  type EmailTransport,
  type EnqueueMessage,
  type NotificationReadClient,
  type TransportOutcome,
} from "../../packages/platform/notifications/src";

const ORG = "a2000000-0000-4000-8000-000000000001";
const MESSAGE = "a4000000-0000-4000-8000-000000000001";
const LEASE = "a6000000-0000-4000-8000-000000000001";

describe("retryDelaySeconds", () => {
  it("NT-S1-35: doubles from thirty seconds and is jittered between half and all of it", () => {
    expect(retryDelaySeconds(1, () => 0)).toBe(15);
    expect(retryDelaySeconds(1, () => 0.999999)).toBe(30);
    expect(retryDelaySeconds(2, () => 0.999999)).toBe(60);
    expect(retryDelaySeconds(4, () => 0.999999)).toBe(240);
    expect(retryDelaySeconds(4, () => 0)).toBe(120);
  });

  it("NT-S1-35: never exceeds six hours however many attempts have failed", () => {
    expect(retryDelaySeconds(50, () => 0.999999)).toBe(6 * 60 * 60);
    expect(retryDelaySeconds(Number.MAX_SAFE_INTEGER, () => 1)).toBe(
      6 * 60 * 60,
    );
  });

  it("NT-S1-35: spreads: two draws on the same attempt differ, so a recovery is not a burst", () => {
    expect(retryDelaySeconds(5, () => 0.1)).not.toBe(
      retryDelaySeconds(5, () => 0.9),
    );
  });

  it("NT-S1-35: is at least a second, even for an attempt that is zero or negative", () => {
    expect(retryDelaySeconds(0, () => 0)).toBeGreaterThanOrEqual(1);
    expect(retryDelaySeconds(-3, () => 0)).toBeGreaterThanOrEqual(1);
  });
});

describe("createCircuitBreaker", () => {
  function breaker() {
    let now = 1_000;
    const instance = createCircuitBreaker({
      failureThreshold: 3,
      cooldownMs: 60_000,
      now: () => now,
    });
    return {
      instance,
      advance(ms: number) {
        now += ms;
      },
    };
  }

  it("NT-S1-36: stays closed below the threshold and a success forgets the failures", () => {
    const { instance } = breaker();
    instance.recordFailure();
    instance.recordFailure();
    expect(instance.state()).toBe("closed");
    instance.recordSuccess();
    instance.recordFailure();
    instance.recordFailure();
    expect(instance.state()).toBe("closed");
  });

  it("NT-S1-36: opens on the run of failures and refuses attempts for the cooldown", () => {
    const { instance, advance } = breaker();
    for (let i = 0; i < 3; i += 1) instance.recordFailure();
    expect(instance.state()).toBe("open");
    expect(instance.allows()).toBe(false);
    advance(59_999);
    expect(instance.allows()).toBe(false);
  });

  it("NT-S1-36: lets exactly one probe through once the cooldown has passed", () => {
    const { instance, advance } = breaker();
    for (let i = 0; i < 3; i += 1) instance.recordFailure();
    advance(60_000);
    expect(instance.state()).toBe("half_open");
    expect(instance.allows()).toBe(true);
    expect(instance.allows()).toBe(false);
  });

  it("NT-S1-36: closes when the probe succeeds", () => {
    const { instance, advance } = breaker();
    for (let i = 0; i < 3; i += 1) instance.recordFailure();
    advance(60_000);
    instance.allows();
    instance.recordSuccess();
    expect(instance.state()).toBe("closed");
    expect(instance.allows()).toBe(true);
  });

  it("NT-S1-36: opens again for a whole new cooldown when the probe fails", () => {
    const { instance, advance } = breaker();
    for (let i = 0; i < 3; i += 1) instance.recordFailure();
    advance(60_000);
    instance.allows();
    instance.recordFailure();
    expect(instance.state()).toBe("open");
    advance(59_000);
    expect(instance.state()).toBe("open");
    advance(1_000);
    expect(instance.state()).toBe("half_open");
  });

  it("NT-S1-36: gives back a probe that was taken and never used", () => {
    const { instance, advance } = breaker();
    for (let i = 0; i < 3; i += 1) instance.recordFailure();
    advance(60_000);
    expect(instance.allows()).toBe(true);
    instance.cancelProbe();
    expect(instance.allows()).toBe(true);
  });
});

function jsonResponse(body: unknown, status = 200, headers: HeadersInit = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

const EMAIL = {
  to: "someone@example.test",
  subject: "Subject",
  text: "Body",
  html: "<p>Body</p>",
  locale: "en" as const,
  idempotencyKey: MESSAGE,
};

describe("createResendEmailTransport", () => {
  function transport(
    fetchImpl: (url: string, init: RequestInit) => Promise<Response>,
  ) {
    return createResendEmailTransport({
      apiKey: "re_key",
      fromAddress: "Ranza <no-reply@example.test>",
      fetch: fetchImpl,
      timeoutMs: 50,
    });
  }

  it("NT-S1-37: posts the message once, with the key, the sender and the idempotency key", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ id: "re_123" }));
    const outcome = await transport(fetchImpl).send(EMAIL);

    expect(outcome).toEqual({
      outcome: "sent",
      providerStatus: "200",
      providerMessageId: "re_123",
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers.authorization).toBe("Bearer re_key");
    expect(headers["idempotency-key"]).toBe(MESSAGE);
    expect(JSON.parse(String(init.body))).toEqual({
      from: "Ranza <no-reply@example.test>",
      to: ["someone@example.test"],
      subject: "Subject",
      text: "Body",
      html: "<p>Body</p>",
    });
  });

  it("NT-S1-37: omits html when there is none", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ id: "x" }));
    await transport(fetchImpl).send({ ...EMAIL, html: null });
    const init = (
      fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    )[1];
    expect(JSON.parse(String(init.body))).not.toHaveProperty("html");
  });

  it("NT-S1-37: asks to wait, and says for how long, when it is rate limited", async () => {
    const outcome = await transport(async () =>
      jsonResponse({}, 429, { "retry-after": "17" }),
    ).send(EMAIL);
    expect(outcome).toMatchObject({
      outcome: "retryable",
      providerStatus: "429",
      retryAfterSeconds: 17,
    });
  });

  it("NT-S1-37: retries a provider fault, and gives up on a message it will never accept", async () => {
    expect(
      await transport(async () => jsonResponse({}, 503)).send(EMAIL),
    ).toMatchObject({
      outcome: "retryable",
    });
    expect(
      await transport(async () => jsonResponse({}, 422)).send(EMAIL),
    ).toMatchObject({
      outcome: "permanent",
      providerStatus: "422",
    });
  });

  it("NT-S1-37: does not dead-letter a message because the key is wrong", async () => {
    expect(
      await transport(async () => jsonResponse({}, 401)).send(EMAIL),
    ).toMatchObject({
      outcome: "retryable",
      providerStatus: "401",
    });
  });

  it("NT-S1-37: never puts the recipient or the body in what it reports", async () => {
    const outcome = await transport(async () =>
      jsonResponse({ message: "someone@example.test is not valid, Body" }, 422),
    ).send(EMAIL);
    expect(JSON.stringify(outcome)).not.toContain("someone@example.test");
    expect(JSON.stringify(outcome)).not.toContain("Body");
  });

  it("NT-S1-37: gives up waiting after its timeout and says the provider did not answer", async () => {
    const hang = (_url: string, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener("abort", () =>
          reject(init.signal?.reason),
        );
      });
    const started = Date.now();
    const outcome = await transport(hang).send(EMAIL);
    expect(outcome).toMatchObject({
      outcome: "retryable",
      providerStatus: "timeout",
    });
    expect(Date.now() - started).toBeLessThan(2_000);
  });

  it("NT-S1-37: reports an unreachable provider as retryable", async () => {
    const outcome = await transport(async () => {
      throw new TypeError("fetch failed");
    }).send(EMAIL);
    expect(outcome).toMatchObject({
      outcome: "retryable",
      providerStatus: "no_connection",
    });
  });

  it("NT-S1-37: bounds every request with a signal, so the default is ten seconds and not unbounded", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ id: "x" }));
    await createResendEmailTransport({
      apiKey: "k",
      fromAddress: "a@example.test",
      fetch: fetchImpl,
    }).send(EMAIL);
    const init = (
      fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    )[1];
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
});

describe("sms transports", () => {
  const SMS = {
    to: "+905550000000",
    text: "Your instalment is overdue",
    locale: "tr" as const,
    idempotencyKey: MESSAGE,
  };

  it("NT-S1-38: sends through Twilio as a form under basic auth", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ sid: "SM1" }, 201));
    const outcome = await createTwilioSmsTransport({
      accountSid: "AC1",
      authToken: "token",
      from: "+15550000000",
      fetch: fetchImpl,
    }).send(SMS);

    expect(outcome).toEqual({
      outcome: "sent",
      providerStatus: "201",
      providerMessageId: "SM1",
    });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe(
      "https://api.twilio.com/2010-04-01/Accounts/AC1/Messages.json",
    );
    expect((init.headers as Record<string, string>).authorization).toBe(
      `Basic ${Buffer.from("AC1:token").toString("base64")}`,
    );
    expect(String(init.body)).toContain("Body=Your+instalment+is+overdue");
  });

  it("NT-S1-38: treats a Twilio refusal of the number as permanent", async () => {
    const outcome = await createTwilioSmsTransport({
      accountSid: "AC1",
      authToken: "t",
      from: "+1",
      fetch: async () => jsonResponse({ code: 21211 }, 400),
    }).send(SMS);
    expect(outcome).toMatchObject({
      outcome: "permanent",
      providerStatus: "400",
    });
  });

  function netgsm(answer: string, status = 200) {
    return createNetgsmSmsTransport({
      usercode: "u",
      password: "p",
      msgheader: "RANZA",
      fetch: async () => new Response(answer, { status }),
    });
  }

  it("NT-S1-38: treats only a 00, 01 or 02 answer from Netgsm as accepted", async () => {
    expect(await netgsm("00 123456789").send(SMS)).toEqual({
      outcome: "sent",
      providerStatus: "00",
      providerMessageId: "123456789",
    });
    expect(await netgsm("01").send(SMS)).toMatchObject({ outcome: "sent" });
  });

  it("NT-S1-38: dead-letters a Netgsm code it does not know instead of retrying it or calling it sent", async () => {
    expect(await netgsm("30").send(SMS)).toMatchObject({
      outcome: "permanent",
      providerStatus: "30",
    });
    expect(await netgsm("").send(SMS)).toMatchObject({
      outcome: "permanent",
      providerStatus: "empty",
    });
  });

  it("NT-S1-38: retries a Netgsm outage", async () => {
    expect(await netgsm("busy", 503).send(SMS)).toMatchObject({
      outcome: "retryable",
    });
  });
});

describe("sinks", () => {
  it("NT-S1-39: the memory sink records what it was handed and can be told to fail", async () => {
    const sink = createMemorySinkEmailTransport();
    expect((await sink.send(EMAIL)).outcome).toBe("sent");
    expect(sink.sent).toEqual([EMAIL]);

    sink.failWith({
      outcome: "retryable",
      providerStatus: "503",
      summary: "down",
    });
    expect((await sink.send(EMAIL)).outcome).toBe("retryable");
    expect(sink.sent).toHaveLength(1);

    sink.failWith(null);
    expect((await sink.send(EMAIL)).outcome).toBe("sent");
  });

  it("NT-S1-39: the log sink says a message would have gone and keeps the recipient and body out of the log", async () => {
    const log = vi.fn();
    await createLogSinkEmailTransport({ log }).send(EMAIL);
    const entry = JSON.stringify(log.mock.calls[0]?.[0]);
    expect(entry).toContain("notifications.email_not_sent");
    expect(entry).not.toContain("someone@example.test");
    expect(entry).not.toContain('"Body"');
  });

  it("NT-S1-39: the log sink writes the body only when asked to", async () => {
    const log = vi.fn();
    await createLogSinkEmailTransport({ log, includeBody: true }).send(EMAIL);
    expect(JSON.stringify(log.mock.calls[0]?.[0])).toContain("Body");
  });
});

const MESSAGE_INPUT: EnqueueMessage = {
  organizationId: ORG,
  channel: "email",
  recipient: "  someone@example.test ",
  locale: "ar",
  templateKey: "password_reset",
  subject: "Subject",
  bodyText: "Body",
  idempotencyKey: "staff_invitation:abc",
};

describe("enqueueMessageWithin", () => {
  it("NT-S1-47: writes one row, idempotently, and says it did", async () => {
    const tx = { $executeRawUnsafe: vi.fn(async () => 1) };
    expect(await enqueueMessageWithin(tx, MESSAGE_INPUT)).toEqual({
      enqueued: true,
    });
    const [sql, ...values] = tx.$executeRawUnsafe.mock.calls[0] as unknown as [
      string,
      ...unknown[],
    ];
    expect(sql).toContain(
      "on conflict (organization_id, idempotency_key) do nothing",
    );
    expect(values).toEqual([
      ORG,
      "email",
      "someone@example.test",
      "ar",
      "password_reset",
      "Subject",
      "Body",
      null,
      "staff_invitation:abc",
    ]);
  });

  it("NT-S1-47: says it queued nothing when the key was already there, and does not throw", async () => {
    const tx = { $executeRawUnsafe: vi.fn(async () => 0) };
    expect(await enqueueMessageWithin(tx, MESSAGE_INPUT)).toEqual({
      enqueued: false,
    });
  });

  it.each([
    ["an organization that is not a uuid", { organizationId: "nope" }],
    ["a template key with capitals", { templateKey: "PasswordReset" }],
    ["an unknown locale", { locale: "fr" as never }],
    ["an unknown channel", { channel: "fax" as never }],
    ["an empty body", { bodyText: "  " }],
    ["no recipient", { recipient: "" }],
    ["an email with no subject", { subject: "" }],
    ["no idempotency key", { idempotencyKey: "" }],
  ])(
    "NT-S1-47: refuses %s before the database is asked",
    async (_name, patch) => {
      const tx = { $executeRawUnsafe: vi.fn(async () => 1) };
      await expect(
        enqueueMessageWithin(tx, { ...MESSAGE_INPUT, ...patch }),
      ).rejects.toBeInstanceOf(NotificationInputError);
      expect(tx.$executeRawUnsafe).not.toHaveBeenCalled();
    },
  );

  it("NT-S1-47: lets an sms go without a subject", async () => {
    const tx = { $executeRawUnsafe: vi.fn(async () => 1) };
    await enqueueMessageWithin(tx, {
      ...MESSAGE_INPUT,
      channel: "sms",
      subject: "",
      recipient: "+905550000000",
    });
    expect(tx.$executeRawUnsafe).toHaveBeenCalledTimes(1);
  });
});

describe("listMessages", () => {
  it("NT-S1-48: maps rows to summaries that carry no body", async () => {
    const created = new Date("2026-11-30T10:00:00Z");
    const tx: NotificationReadClient = {
      $executeRawUnsafe: vi.fn(),
      $queryRawUnsafe: vi.fn(async () => [
        {
          id: MESSAGE,
          organization_id: ORG,
          channel: "email",
          recipient: "someone@example.test",
          locale: "tr",
          template_key: "staff_invitation",
          status: "failed",
          attempts: 2,
          max_attempts: 6,
          next_attempt_at: created,
          last_error: "the provider could not take the message now (HTTP 503)",
          sent_at: null,
          created_at: created,
        },
      ]) as never,
    };
    const [summary] = await listMessages(tx, { organizationId: ORG });
    expect(summary).toMatchObject({
      id: MESSAGE,
      templateKey: "staff_invitation",
      status: "failed",
      attempts: 2,
    });
    expect(summary).not.toHaveProperty("bodyText");
  });

  it("NT-S1-48: bounds the page", async () => {
    const query = vi.fn(async () => []);
    const tx = { $executeRawUnsafe: vi.fn(), $queryRawUnsafe: query as never };
    await listMessages(tx, { organizationId: ORG, limit: 99_999 });
    expect(query.mock.calls[0]?.slice(1)).toEqual([ORG, null, 200]);
  });

  it("NT-S1-48: refuses a status that is not one", async () => {
    const tx = {
      $executeRawUnsafe: vi.fn(),
      $queryRawUnsafe: vi.fn() as never,
    };
    await expect(
      listMessages(tx, { organizationId: ORG, status: "lost" as never }),
    ).rejects.toBeInstanceOf(NotificationInputError);
  });
});

interface FakeDue {
  message_id: string;
  organization_id: string;
  channel: "email" | "sms";
}

interface FakeOptions {
  due?: FakeDue[];
  claim?: (id: string) => Record<string, unknown> | null;
  recordStatus?: string | null;
  recordThrows?: boolean;
}

/** The three SQL functions, as a script, with every call logged in order. */
function fakeDatabase(options: FakeOptions) {
  const log: string[] = [];
  const recorded: unknown[][] = [];
  const dueCalls: unknown[][] = [];

  const client = {
    $executeRawUnsafe: vi.fn(async (sql: string, ...values: unknown[]) => {
      if (sql.includes("set_worker_context"))
        log.push(`context:${String(values[1])}`);
      return 0;
    }),
    $queryRawUnsafe: vi.fn(async (sql: string, ...values: unknown[]) => {
      if (sql.includes("due_messages")) {
        log.push("due");
        dueCalls.push(values);
        return options.due ?? [];
      }
      if (sql.includes("claim_message")) {
        log.push("claim");
        const row = options.claim
          ? options.claim(String(values[0]))
          : defaultClaim("email");
        return row ? [row] : [];
      }
      if (sql.includes("record_attempt")) {
        log.push("record");
        if (options.recordThrows) throw new Error("connection lost");
        recorded.push(values);
        const status =
          options.recordStatus === undefined ? "sent" : options.recordStatus;
        return [{ status }];
      }
      throw new Error(`unexpected sql: ${sql}`);
    }),
    $transaction: vi.fn(async (run: (tx: unknown) => Promise<unknown>) =>
      run(client),
    ),
  };
  return { db: client as unknown as PrismaClient, log, recorded, dueCalls };
}

function defaultClaim(channel: "email" | "sms", attempt = 1) {
  return {
    channel,
    recipient: channel === "email" ? "someone@example.test" : "+905550000000",
    locale: "en",
    template_key: "staff_invitation",
    subject: "Subject",
    body_text: "Body",
    body_html: null,
    idempotency_key: "k",
    attempt,
    max_attempts: 6,
    lease_id: LEASE,
  };
}

function due(id: string, channel: "email" | "sms" = "email"): FakeDue {
  return { message_id: id, organization_id: ORG, channel };
}

describe("createNotificationDispatcher", () => {
  it("NT-S1-49: leases under the Organization's context, sends outside any transaction, and records by the lease", async () => {
    const sink = createMemorySinkEmailTransport();
    const { db, log, recorded } = fakeDatabase({ due: [due(MESSAGE)] });

    const report = await createNotificationDispatcher({
      db,
      emailTransport: sink,
    }).dispatch();

    expect(log).toEqual([
      "due",
      "context:notifications.claim",
      "claim",
      "context:notifications.record",
      "record",
    ]);
    expect(report).toMatchObject({
      claimed: 1,
      sent: 1,
      retrying: 0,
      deadLettered: 0,
    });
    expect(sink.sent).toHaveLength(1);
    expect(sink.sent[0]).toMatchObject({
      to: "someone@example.test",
      subject: "Subject",
      idempotencyKey: MESSAGE,
    });
    expect(recorded[0]).toEqual([
      MESSAGE,
      LEASE,
      "sent",
      "memory",
      "memory:1",
      null,
      expect.any(Number),
      null,
    ]);
  });

  it("NT-S1-49: asks only for the channels it has a way to send", async () => {
    const { db, dueCalls } = fakeDatabase({});
    await createNotificationDispatcher({
      db,
      emailTransport: createMemorySinkEmailTransport(),
    }).dispatch();
    expect(dueCalls[0]?.[1]).toEqual(["email"]);
  });

  it("NT-S1-49: does not even ask what is due when no channel has a transport", async () => {
    const { db, log } = fakeDatabase({ due: [due(MESSAGE)] });
    const report = await createNotificationDispatcher({ db }).dispatch();
    expect(log).toEqual([]);
    expect(report.claimed).toBe(0);
  });

  it("NT-S1-49: schedules a retry with jitter, honouring the provider's longer advice", async () => {
    const failing: EmailTransport = {
      send: async (): Promise<TransportOutcome> => ({
        outcome: "retryable",
        providerStatus: "429",
        summary: "slow down",
        retryAfterSeconds: 600,
      }),
    };
    const { db, recorded } = fakeDatabase({
      due: [due(MESSAGE)],
      recordStatus: "failed",
    });

    const report = await createNotificationDispatcher({
      db,
      emailTransport: failing,
      random: () => 0,
    }).dispatch();

    expect(report).toMatchObject({ retrying: 1, sent: 0 });
    expect(recorded[0]?.slice(2, 6)).toEqual([
      "retryable",
      "429",
      null,
      "slow down",
    ]);
    expect(recorded[0]?.[7]).toBe(600);
  });

  it("NT-S1-49: uses its own backoff when the provider gave none", async () => {
    const failing: EmailTransport = {
      send: async (): Promise<TransportOutcome> => ({
        outcome: "retryable",
        providerStatus: "503",
        summary: "down",
      }),
    };
    const { db, recorded } = fakeDatabase({
      due: [due(MESSAGE)],
      claim: () => defaultClaim("email", 3),
      recordStatus: "failed",
    });
    await createNotificationDispatcher({
      db,
      emailTransport: failing,
      random: () => 0,
    }).dispatch();
    // Attempt three: 30 * 2^2 = 120 seconds, jittered to the bottom half.
    expect(recorded[0]?.[7]).toBe(60);
  });

  it("NT-S1-49: records a permanent refusal without a retry", async () => {
    const refusing: EmailTransport = {
      send: async (): Promise<TransportOutcome> => ({
        outcome: "permanent",
        providerStatus: "422",
        summary: "refused",
      }),
    };
    const { db, recorded } = fakeDatabase({
      due: [due(MESSAGE)],
      recordStatus: "dead_letter",
    });
    const report = await createNotificationDispatcher({
      db,
      emailTransport: refusing,
    }).dispatch();
    expect(report.deadLettered).toBe(1);
    expect(recorded[0]?.[2]).toBe("permanent");
    expect(recorded[0]?.[7]).toBeNull();
  });

  it("NT-S1-49: a failure that carries no reason is recorded with one, because the database refuses a failure that does not say why", async () => {
    const mute: EmailTransport = {
      send: async (): Promise<TransportOutcome> =>
        ({
          outcome: "permanent",
          providerStatus: "422",
        }) as unknown as TransportOutcome,
    };
    const { db, recorded } = fakeDatabase({
      due: [due(MESSAGE)],
      recordStatus: "dead_letter",
    });
    await createNotificationDispatcher({ db, emailTransport: mute }).dispatch();
    expect(recorded[0]?.[5]).toBe("the transport gave no reason");
  });

  it("NT-S1-49: treats a transport that throws as a retryable failure and keeps its message out of the record", async () => {
    const broken: EmailTransport = {
      send: async () => {
        throw new Error("could not parse someone@example.test");
      },
    };
    const { db, recorded } = fakeDatabase({
      due: [due(MESSAGE)],
      recordStatus: "failed",
    });
    await createNotificationDispatcher({
      db,
      emailTransport: broken,
    }).dispatch();
    expect(recorded[0]?.[2]).toBe("retryable");
    expect(recorded[0]?.[3]).toBe("transport_threw");
    expect(JSON.stringify(recorded[0])).not.toContain("someone@example.test");
  });

  it("NT-S1-49: does not report a message whose lease ended while it was being sent", async () => {
    const sink = createMemorySinkEmailTransport();
    const { db } = fakeDatabase({ due: [due(MESSAGE)], recordStatus: null });
    const report = await createNotificationDispatcher({
      db,
      emailTransport: sink,
    }).dispatch();
    expect(report.outcomes).toEqual([]);
    expect(report.sent).toBe(0);
  });

  it("NT-S1-49: reports an outcome it could not write down, and carries on", async () => {
    const sink = createMemorySinkEmailTransport();
    const { db } = fakeDatabase({
      due: [due(MESSAGE), due("a4000000-0000-4000-8000-000000000002")],
      recordThrows: true,
    });
    const report = await createNotificationDispatcher({
      db,
      emailTransport: sink,
    }).dispatch();
    expect(report.unrecorded).toHaveLength(2);
    expect(sink.sent).toHaveLength(2);
  });

  it("NT-S1-49: skips a message another worker already took", async () => {
    const sink = createMemorySinkEmailTransport();
    const { db } = fakeDatabase({ due: [due(MESSAGE)], claim: () => null });
    const report = await createNotificationDispatcher({
      db,
      emailTransport: sink,
    }).dispatch();
    expect(report.claimed).toBe(0);
    expect(sink.sent).toHaveLength(0);
  });

  describe("the circuit", () => {
    const failing: EmailTransport = {
      send: async (): Promise<TransportOutcome> => ({
        outcome: "retryable",
        providerStatus: "503",
        summary: "down",
      }),
    };

    it("NT-S1-50: stops leasing a channel mid-pass once it has failed enough, without spending the rest", async () => {
      const ids = [1, 2, 3, 4].map(
        (n) => `a4000000-0000-4000-8000-00000000000${n}`,
      );
      const { db, log } = fakeDatabase({
        due: ids.map((id) => due(id)),
        recordStatus: "failed",
      });
      const report = await createNotificationDispatcher({
        db,
        emailTransport: failing,
        circuitFailureThreshold: 2,
      }).dispatch();

      expect(report.claimed).toBe(2);
      expect(log.filter((entry) => entry === "claim")).toHaveLength(2);
      expect(report.pausedChannels).toEqual(["email"]);
    });

    it("NT-S1-50: does not ask what is due while the only channel is paused, and probes again after the cooldown", async () => {
      let now = 0;
      const sink = createMemorySinkEmailTransport();
      sink.failWith({
        outcome: "retryable",
        providerStatus: "503",
        summary: "down",
      });
      const { db, log } = fakeDatabase({
        due: [due(MESSAGE)],
        recordStatus: "failed",
      });
      const dispatcher = createNotificationDispatcher({
        db,
        emailTransport: sink,
        circuitFailureThreshold: 1,
        circuitCooldownMs: 60_000,
        now: () => now,
      });

      await dispatcher.dispatch();
      expect(log.filter((entry) => entry === "due")).toHaveLength(1);

      now = 30_000;
      const paused = await dispatcher.dispatch();
      expect(log.filter((entry) => entry === "due")).toHaveLength(1);
      expect(paused.pausedChannels).toEqual(["email"]);

      now = 60_000;
      sink.failWith(null);
      const recovered = await dispatcher.dispatch();
      expect(recovered.claimed).toBe(1);
      expect(log.filter((entry) => entry === "due")).toHaveLength(2);

      now = 60_001;
      await dispatcher.dispatch();
      expect(log.filter((entry) => entry === "due")).toHaveLength(3);
    });

    it("NT-S1-50: is per channel: a down email provider does not stop sms", async () => {
      const sms = {
        send: vi.fn(async (): Promise<TransportOutcome> => ({
          outcome: "sent",
          providerStatus: "201",
          providerMessageId: "SM1",
        })),
      };
      const { db } = fakeDatabase({
        due: [
          due("a4000000-0000-4000-8000-000000000001", "email"),
          due("a4000000-0000-4000-8000-000000000002", "email"),
          due("a4000000-0000-4000-8000-000000000003", "sms"),
        ],
        claim: (id) => defaultClaim(id.endsWith("3") ? "sms" : "email"),
        recordStatus: "failed",
      });
      await createNotificationDispatcher({
        db,
        emailTransport: failing,
        smsTransport: sms,
        circuitFailureThreshold: 1,
      }).dispatch();
      expect(sms.send).toHaveBeenCalledTimes(1);
    });

    it("NT-S1-50: does not count a message's own refusal against the provider", async () => {
      const refusing: EmailTransport = {
        send: async (): Promise<TransportOutcome> => ({
          outcome: "permanent",
          providerStatus: "422",
          summary: "refused",
        }),
      };
      const ids = [1, 2, 3].map(
        (n) => `a4000000-0000-4000-8000-00000000000${n}`,
      );
      const { db } = fakeDatabase({
        due: ids.map((id) => due(id)),
        recordStatus: "dead_letter",
      });
      const report = await createNotificationDispatcher({
        db,
        emailTransport: refusing,
        circuitFailureThreshold: 2,
      }).dispatch();
      expect(report.claimed).toBe(3);
      expect(report.pausedChannels).toEqual([]);
    });
  });
});

describe("resolving a transport from what a deployment was given", () => {
  const log = vi.fn();

  it("NT-S1-51: uses the provider when it is configured, and says nothing", () => {
    const resolved = resolveEmailTransport({
      production: true,
      log,
      apiKey: "re_key",
      fromAddress: "Ranza <no-reply@example.test>",
    });
    expect(resolved).toMatchObject({ mode: "provider", notice: null });
    expect(resolved.transport).toBeDefined();
  });

  it("NT-S1-51: logs and carries on when nothing is configured outside production", async () => {
    const resolved = resolveEmailTransport({ production: false, log });
    expect(resolved.mode).toBe("log_only");
    expect(resolved.notice).toContain("RESEND_API_KEY and EMAIL_FROM not set");
    expect(await resolved.transport?.send(EMAIL)).toMatchObject({
      outcome: "sent",
      providerStatus: "log_only",
    });
  });

  it("NT-S1-51: has no transport at all in production with nothing configured, so nothing is marked sent that was not", () => {
    const resolved = resolveEmailTransport({ production: true, log });
    expect(resolved).toMatchObject({ mode: "disabled", transport: undefined });
    expect(resolved.notice).toContain("held in the queue");
  });

  it("NT-S1-51: names the one variable that is missing when the other is set", () => {
    expect(
      resolveEmailTransport({ production: true, log, apiKey: "k" }).notice,
    ).toContain("EMAIL_FROM not set");
  });

  it("NT-S1-51: refuses to write message bodies into a production log", () => {
    expect(() =>
      resolveEmailTransport({ production: true, log, includeBody: true }),
    ).toThrow(/must not be logged in production/);
    expect(() =>
      resolveSmsTransport({ production: true, log, includeBody: true }),
    ).toThrow(/must not be logged in production/);
  });

  it("NT-S1-51: chooses the sms provider by name and says which of its settings is absent", () => {
    expect(
      resolveSmsTransport({
        production: true,
        log,
        provider: "netgsm",
        netgsm: { usercode: "u", password: "p", msgheader: "RANZA" },
      }).mode,
    ).toBe("provider");
    expect(
      resolveSmsTransport({
        production: true,
        log,
        provider: "twilio",
        twilio: { accountSid: "AC1", authToken: "t", from: "+1" },
      }).mode,
    ).toBe("provider");
    expect(
      resolveSmsTransport({ production: true, log, provider: "netgsm" }).notice,
    ).toContain("NETGSM_USERCODE");
    expect(
      resolveSmsTransport({
        production: false,
        log,
        provider: "carrier-pigeon",
      }).notice,
    ).toContain("is not one of netgsm, twilio");
  });
});
