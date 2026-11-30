/**
 * The queue, the worker's delivery and the password reset, against a real
 * database (ADR 0069).
 *
 * The pgTAP suite proves who may touch which row. This proves what a policy
 * cannot: that enqueueing the same invitation twice is one message under the
 * path an application really takes, that the worker sends it exactly once and
 * writes down what happened, that a failing provider ends in a dead letter
 * after the attempts it was allowed, and that a password can be reset by the
 * token the injected sender received and by nothing else.
 *
 * Messages are never deleted, so recipients carry this run's stamp and the
 * suite drains whatever earlier runs left before it begins.
 *
 * Each assertion was checked by breaking what it asserts — removing the
 * `on conflict do nothing`, recording the attempt outside the lease, letting the
 * sender be awaited — and watching it go red.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  queueStaffInvitationEmail,
  renderMessage,
} from "../../packages/adapters/ranza-notifications/src";
import {
  createAuthModule,
  type AuthEvent,
  type PasswordResetRequest,
} from "../../packages/auth/src";
import {
  createPrismaClient,
  withOrganizationContext,
} from "../../packages/db/src";
import {
  createMemorySinkEmailTransport,
  createNotificationDispatcher,
  enqueueMessageWithin,
  type NotificationDispatcher,
} from "../../packages/platform/notifications/src";

const ORG = "e7000002-0000-4000-8000-000000000001";
const STAFF = "e7000001-0000-4000-8000-000000000001";
const STAMP = Date.now();
const PASSWORD = "correct-horse-battery-staple";
const NEW_PASSWORD = "another-long-passphrase-9";

const prisma = createPrismaClient(process.env.DATABASE_URL!);
const workerDb = createPrismaClient(process.env.WORKER_DATABASE_URL!);
const authDb = createPrismaClient(process.env.AUTH_DATABASE_URL!);
const owner = createPrismaClient(process.env.DIRECT_URL!);

function dispatcherWith(
  email: ReturnType<typeof createMemorySinkEmailTransport> | undefined,
): NotificationDispatcher {
  return createNotificationDispatcher({
    db: workerDb,
    ...(email ? { emailTransport: email } : {}),
  });
}

/** Sends everything due, however many passes it takes. */
async function drain(dispatcher: NotificationDispatcher): Promise<void> {
  for (let pass = 0; pass < 50; pass += 1) {
    const { claimed } = await dispatcher.dispatch();
    if (claimed === 0) return;
  }
  throw new Error("the notification queue did not drain");
}

interface MessageRow {
  id: string;
  status: string;
  attempts: number;
  providerMessageId: string | null;
  sentAt: Date | null;
  maxAttempts: number;
  nextAttemptAt: Date;
}

async function messageTo(recipient: string): Promise<MessageRow | undefined> {
  const rows = await owner.$queryRawUnsafe<MessageRow[]>(
    `select id, status, attempts,
            provider_message_id as "providerMessageId",
            sent_at             as "sentAt",
            max_attempts        as "maxAttempts",
            next_attempt_at     as "nextAttemptAt"
       from notifications.messages where recipient = $1`,
    recipient,
  );
  return rows[0];
}

async function attemptsOf(messageId: string) {
  return owner.$queryRawUnsafe<
    { attemptNumber: number; outcome: string; providerStatus: string | null }[]
  >(
    `select attempt_number as "attemptNumber", outcome,
            provider_status as "providerStatus"
       from notifications.delivery_attempts
      where message_id = $1::uuid order by attempt_number`,
    messageId,
  );
}

/** One invitation, queued the way the Workspace queues it: as a Staff Member. */
function enqueueInvitation(recipient: string, acceptUrl: string) {
  return withOrganizationContext(prisma, { userId: STAFF }, (tx) =>
    queueStaffInvitationEmail(tx, {
      organizationId: ORG,
      locale: "en",
      recipientEmail: recipient,
      organizationName: "Notifications Integration",
      roleName: "Front desk",
      acceptUrl,
      expiresAt: "2026-12-31T00:00:00Z",
    }),
  );
}

beforeAll(async () => {
  await owner.$executeRawUnsafe(
    `insert into public.users (id, email) values ($1,'notifications-staff@example.test')
     on conflict (id) do nothing`,
    STAFF,
  );
  await owner.$executeRawUnsafe(
    `insert into public.organizations (id, name, status)
     values ($1,'Notifications Integration Organization','active')
     on conflict (id) do nothing`,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.organization_memberships
       (organization_id, user_id, role, access_scope)
     values ($1,$2,'owner','organization_wide')
     on conflict (organization_id, user_id) do nothing`,
    ORG,
    STAFF,
  );
  await drain(dispatcherWith(createMemorySinkEmailTransport()));
});

afterAll(async () => {
  await owner.$disconnect();
  await workerDb.$disconnect();
  await authDb.$disconnect();
  await prisma.$disconnect();
});

describe("enqueueing", () => {
  it("NT-S1-58: queueing the same invitation twice is one message, the second time says so", async () => {
    const recipient = `idempotent-${STAMP}@example.test`;
    const url = `https://workspace.example.test/en/accept-invitation?token=idem-${STAMP}`;

    const first = await enqueueInvitation(recipient, url);
    const second = await enqueueInvitation(recipient, url);
    expect(first).toEqual({ enqueued: true });
    expect(second).toEqual({ enqueued: false });

    const rows = await owner.$queryRawUnsafe<{ count: bigint }[]>(
      "select count(*) as count from notifications.messages where recipient = $1",
      recipient,
    );
    expect(Number(rows[0]?.count)).toBe(1);
  });

  it("NT-S1-58: a renewed link is another message, because it is another link", async () => {
    const recipient = `renewed-${STAMP}@example.test`;
    await enqueueInvitation(
      recipient,
      `https://w.example.test/x?token=a-${STAMP}`,
    );
    await enqueueInvitation(
      recipient,
      `https://w.example.test/x?token=b-${STAMP}`,
    );
    const rows = await owner.$queryRawUnsafe<{ count: bigint }[]>(
      "select count(*) as count from notifications.messages where recipient = $1",
      recipient,
    );
    expect(Number(rows[0]?.count)).toBe(2);
  });

  it("NT-S1-58: somebody who is not a member cannot queue into the Organization", async () => {
    const stranger = "e7000001-0000-4000-8000-0000000000ff";
    await owner.$executeRawUnsafe(
      `insert into public.users (id, email) values ($1,'notifications-stranger@example.test')
       on conflict (id) do nothing`,
      stranger,
    );
    await expect(
      withOrganizationContext(prisma, { userId: stranger }, (tx) =>
        enqueueMessageWithin(tx, {
          organizationId: ORG,
          channel: "email",
          recipient: `stranger-${STAMP}@example.test`,
          locale: "en",
          templateKey: "staff_invitation",
          subject: "hello",
          bodyText: "hello",
          idempotencyKey: `stranger-${STAMP}`,
        }),
      ),
    ).rejects.toThrow();
    expect(await messageTo(`stranger-${STAMP}@example.test`)).toBeUndefined();
  });
});

describe("delivery by the worker", () => {
  it("NT-S1-59: sends a queued invitation once, with the message id as the provider's idempotency key, and writes it down", async () => {
    const recipient = `delivered-${STAMP}@example.test`;
    await enqueueInvitation(
      recipient,
      `https://w.example.test/x?token=d-${STAMP}`,
    );

    const transport = createMemorySinkEmailTransport();
    const dispatcher = dispatcherWith(transport);
    await drain(dispatcher);
    await drain(dispatcher);

    const message = await messageTo(recipient);
    expect(message).toMatchObject({ status: "sent", attempts: 1 });
    expect(message?.sentAt).toBeInstanceOf(Date);
    expect(message?.providerMessageId).toBeTruthy();

    const sent = transport.sent.filter((each) => each.to === recipient);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.idempotencyKey).toBe(message?.id);
    expect(sent[0]?.text).toContain(`token=d-${STAMP}`);

    expect(await attemptsOf(message!.id)).toEqual([
      { attemptNumber: 1, outcome: "sent", providerStatus: expect.any(String) },
    ]);
  });

  it("NT-S1-60: a failing provider is retried after a backoff and ends in the dead letter after the attempts it was allowed", async () => {
    const recipient = `retried-${STAMP}@example.test`;
    await enqueueInvitation(
      recipient,
      `https://w.example.test/x?token=r-${STAMP}`,
    );
    await owner.$executeRawUnsafe(
      "update notifications.messages set max_attempts = 2 where recipient = $1",
      recipient,
    );

    const failing = createMemorySinkEmailTransport();
    failing.failWith({
      outcome: "retryable",
      providerStatus: "503",
      summary: "provider unavailable",
    });
    const dispatcher = dispatcherWith(failing);

    await drain(dispatcher);
    const waiting = await messageTo(recipient);
    expect(waiting).toMatchObject({ status: "failed", attempts: 1 });
    expect(waiting!.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());

    // Not due yet: another pass touches nothing.
    await drain(dispatcher);
    expect((await messageTo(recipient))?.attempts).toBe(1);

    await owner.$executeRawUnsafe(
      "update notifications.messages set next_attempt_at = now() where recipient = $1",
      recipient,
    );
    await drain(dispatcher);

    const dead = await messageTo(recipient);
    expect(dead).toMatchObject({ status: "dead_letter", attempts: 2 });
    expect(await attemptsOf(dead!.id)).toEqual([
      { attemptNumber: 1, outcome: "retryable", providerStatus: "503" },
      { attemptNumber: 2, outcome: "retryable", providerStatus: "503" },
    ]);
  });

  it("NT-S1-61: a message the provider will never accept is dead on the first attempt", async () => {
    const recipient = `refused-${STAMP}@example.test`;
    await enqueueInvitation(
      recipient,
      `https://w.example.test/x?token=p-${STAMP}`,
    );

    const refusing = createMemorySinkEmailTransport();
    refusing.failWith({
      outcome: "permanent",
      providerStatus: "422",
      summary: "invalid recipient",
    });
    await drain(dispatcherWith(refusing));

    const message = await messageTo(recipient);
    expect(message).toMatchObject({ status: "dead_letter", attempts: 1 });
    expect(await attemptsOf(message!.id)).toEqual([
      { attemptNumber: 1, outcome: "permanent", providerStatus: "422" },
    ]);
  });

  it("NT-S1-62: with no email transport a message is held, not sent and not spent", async () => {
    const recipient = `held-${STAMP}@example.test`;
    await enqueueInvitation(
      recipient,
      `https://w.example.test/x?token=h-${STAMP}`,
    );

    const dispatcher = dispatcherWith(undefined);
    await drain(dispatcher);

    expect(await messageTo(recipient)).toMatchObject({
      status: "queued",
      attempts: 0,
    });

    // The day a key is supplied it goes out, with nothing lost in between.
    const transport = createMemorySinkEmailTransport();
    await drain(dispatcherWith(transport));
    expect(await messageTo(recipient)).toMatchObject({ status: "sent" });
    expect(transport.sent.some((each) => each.to === recipient)).toBe(true);
  });

  it("NT-S1-63: two workers running together send a message once between them", async () => {
    const recipient = `raced-${STAMP}@example.test`;
    await enqueueInvitation(
      recipient,
      `https://w.example.test/x?token=c-${STAMP}`,
    );

    const sharedSink = createMemorySinkEmailTransport();
    const rival = createPrismaClient(process.env.WORKER_DATABASE_URL!);
    try {
      const a = dispatcherWith(sharedSink);
      const b = createNotificationDispatcher({
        db: rival,
        emailTransport: sharedSink,
      });
      await Promise.all([a.dispatch(), b.dispatch()]);
      await Promise.all([a.dispatch(), b.dispatch()]);
    } finally {
      await rival.$disconnect();
    }

    expect(
      sharedSink.sent.filter((each) => each.to === recipient),
    ).toHaveLength(1);
    expect(await messageTo(recipient)).toMatchObject({
      status: "sent",
      attempts: 1,
    });
  });
});

describe("resetting a password", () => {
  function moduleWith(
    send: ((request: PasswordResetRequest) => Promise<void>) | undefined,
    events: AuthEvent[] = [],
    rateLimit = false,
  ) {
    return createAuthModule({
      db: authDb,
      secret:
        process.env.BETTER_AUTH_SECRET ?? "test-secret-not-used-in-production",
      baseURL: "http://localhost:3000",
      rateLimit,
      ...(send ? { sendResetPassword: send } : {}),
      report: (event) => events.push(event),
    });
  }

  async function signedUp(email: string) {
    const { auth } = moduleWith(async () => {});
    await auth.api.signUpEmail({
      body: { email, password: PASSWORD, name: "Reset Tester" },
    });
  }

  const emails: string[] = [];
  afterAll(async () => {
    await owner.$executeRawUnsafe(
      "delete from public.auth_user where email = any($1::text[])",
      emails,
    );
    await owner.$executeRawUnsafe(
      `delete from public.auth_identities
        where user_id in (select id from public.users where email = any($1::text[]))`,
      emails,
    );
    await owner.$executeRawUnsafe(
      "delete from public.users where email = any($1::text[])",
      emails,
    );
    await owner.$executeRawUnsafe("delete from public.auth_rate_limit");
  });

  it("NT-S1-64: the token the sender received resets the password, once, and the old password stops working", async () => {
    const email = `reset-${STAMP}@example.test`;
    emails.push(email);
    await signedUp(email);

    const received: PasswordResetRequest[] = [];
    const { auth } = moduleWith(async (request) => {
      received.push(request);
    });

    const answer = await auth.api.requestPasswordReset({
      body: { email, redirectTo: "/ar/reset-password" },
    });
    expect(answer.status).toBe(true);
    await vi.waitFor(() => expect(received).toHaveLength(1));
    expect(received[0]?.email).toBe(email);
    expect(new URL(received[0]!.url).searchParams.get("callbackURL")).toBe(
      "/ar/reset-password",
    );

    await auth.api.resetPassword({
      body: { newPassword: NEW_PASSWORD, token: received[0]!.token },
    });

    await expect(
      auth.api.signInEmail({ body: { email, password: NEW_PASSWORD } }),
    ).resolves.toMatchObject({ user: { email } });
    await expect(
      auth.api.signInEmail({ body: { email, password: PASSWORD } }),
    ).rejects.toThrow();

    await expect(
      auth.api.resetPassword({
        body: {
          newPassword: "a-third-passphrase-77",
          token: received[0]!.token,
        },
      }),
    ).rejects.toThrow(/token/i);
  });

  it("NT-S1-65: an address with no account is answered exactly as one with an account, and nothing is sent", async () => {
    const email = `known-${STAMP}@example.test`;
    emails.push(email);
    await signedUp(email);

    const sent = vi.fn(async () => {});
    const { auth } = moduleWith(sent);

    const known = await auth.api.requestPasswordReset({ body: { email } });
    const unknown = await auth.api.requestPasswordReset({
      body: { email: `nobody-${STAMP}@example.test` },
    });
    expect(unknown).toEqual(known);
    await vi.waitFor(() => expect(sent).toHaveBeenCalledTimes(1));
  });

  it("NT-S1-66: a reset ends every session the account had", async () => {
    const email = `sessions-${STAMP}@example.test`;
    emails.push(email);
    await signedUp(email);

    const received: PasswordResetRequest[] = [];
    const { auth } = moduleWith(async (request) => {
      received.push(request);
    });
    await auth.api.signInEmail({ body: { email, password: PASSWORD } });
    await auth.api.signInEmail({ body: { email, password: PASSWORD } });

    const sessions = () =>
      owner
        .$queryRawUnsafe<{ count: bigint }[]>(
          `select count(*) as count from public.auth_session
            where "userId" = (select id from public.auth_user where email = $1)`,
          email,
        )
        .then((rows) => Number(rows[0]?.count));
    expect(await sessions()).toBeGreaterThanOrEqual(2);

    await auth.api.requestPasswordReset({ body: { email } });
    await vi.waitFor(() => expect(received).toHaveLength(1));
    await auth.api.resetPassword({
      body: { newPassword: NEW_PASSWORD, token: received[0]!.token },
    });

    expect(await sessions()).toBe(0);
  });

  it("NT-S1-67: a sender that fails is reported and the person is told nothing different", async () => {
    const email = `failing-${STAMP}@example.test`;
    emails.push(email);
    await signedUp(email);

    const events: AuthEvent[] = [];
    const { auth } = moduleWith(async () => {
      throw new TypeError("the provider said alice@example.test is invalid");
    }, events);

    const answer = await auth.api.requestPasswordReset({ body: { email } });
    expect(answer.status).toBe(true);
    await vi.waitFor(() => expect(events).toHaveLength(1));
    expect(events[0]).toMatchObject({
      name: "auth.password_reset_email_failed",
      reason: "TypeError",
    });
    expect(JSON.stringify(events)).not.toContain("alice@example.test");
  });

  it("NT-S1-67: the answer does not wait for the email to be sent", async () => {
    const email = `slow-${STAMP}@example.test`;
    emails.push(email);
    await signedUp(email);

    const { auth } = moduleWith(
      () => new Promise((resolve) => setTimeout(resolve, 1500)),
    );
    const started = Date.now();
    await auth.api.requestPasswordReset({ body: { email } });
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it("NT-S1-68: a host that cannot send says resetting is not enabled instead of promising an email", async () => {
    const { auth } = moduleWith(undefined);
    await expect(
      auth.api.requestPasswordReset({
        body: { email: `none-${STAMP}@example.test` },
      }),
    ).rejects.toMatchObject({ body: { code: "RESET_PASSWORD_DISABLED" } });
  });

  it("NT-S1-69: asking for links is limited to three in ten minutes from one place, and the limit is shared", async () => {
    await owner.$executeRawUnsafe("delete from public.auth_rate_limit");
    const send = vi.fn(async () => {});
    const { auth } = moduleWith(send, [], true);
    const ask = () =>
      auth
        .handler(
          new Request("http://localhost:3000/api/auth/request-password-reset", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              origin: "http://localhost:3000",
              "x-forwarded-for": "203.0.113.77",
            },
            body: JSON.stringify({ email: `limit-${STAMP}@example.test` }),
          }),
        )
        .then((response) => response.status);

    const seen: number[] = [];
    for (let i = 0; i < 6; i += 1) seen.push(await ask());
    expect(seen.slice(0, 3)).toEqual([200, 200, 200]);
    expect(seen.slice(3)).toEqual([429, 429, 429]);
  });

  it("NT-S1-57: the sender renders the reset email in the language the request named, and Arabic is right-to-left", () => {
    const message = renderMessage("password_reset", "ar", {
      resetUrl: "https://workspace.example.test/ar/reset-password?token=t",
      expiresInMinutes: 60,
    });
    expect(message.bodyHtml).toContain('dir="rtl"');
  });
});
