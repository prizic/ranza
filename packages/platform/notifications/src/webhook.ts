import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * What a mail provider tells us after it has accepted a message (NT-DEF-13).
 *
 * A hard bounce or a spam complaint is the provider saying the address must not
 * be written to again, and continuing to send is what damages the sending
 * domain's reputation for every other message it carries. This module checks
 * that the notice is the provider's, picks out the two that matter, and hands
 * the database the provider's own message id: which message, and so which
 * Organization and which address, is decided there, from the row this
 * application wrote when it sent it, never from anything in the body.
 *
 * Signatures follow the Svix scheme Resend uses: the signed content is
 * `<svix-id>.<svix-timestamp>.<raw body>`, the key is the base64 text after
 * `whsec_`, the signature is HMAC-SHA256 in base64, and the header carries one
 * or more space-separated `v1,<signature>` entries (more than one while a secret
 * is being rotated). A timestamp more than five minutes from now in either
 * direction is refused, so a captured delivery cannot be replayed later.
 */

export const WEBHOOK_TOLERANCE_SECONDS = 300;

export type WebhookRefusal =
  | "not_configured"
  | "missing_headers"
  | "stale_timestamp"
  | "bad_signature"
  | "malformed_body";

export interface WebhookHeaders {
  id: string | null;
  timestamp: string | null;
  signature: string | null;
}

function keyOf(secret: string): Buffer {
  return Buffer.from(secret.replace(/^whsec_/, ""), "base64");
}

/** The signature Svix would send for this delivery, as one `v1,` entry. */
export function signWebhook(
  secret: string,
  id: string,
  timestamp: string,
  body: string,
): string {
  const digest = createHmac("sha256", keyOf(secret))
    .update(`${id}.${timestamp}.${body}`)
    .digest("base64");
  return `v1,${digest}`;
}

export function verifyWebhookSignature(input: {
  secret: string;
  headers: WebhookHeaders;
  body: string;
  nowSeconds: number;
}): { ok: true } | { ok: false; reason: WebhookRefusal } {
  const { id, timestamp, signature } = input.headers;
  if (!id || !timestamp || !signature) {
    return { ok: false, reason: "missing_headers" };
  }
  if (!/^\d{1,12}$/.test(timestamp)) {
    return { ok: false, reason: "stale_timestamp" };
  }
  if (
    Math.abs(input.nowSeconds - Number(timestamp)) > WEBHOOK_TOLERANCE_SECONDS
  ) {
    return { ok: false, reason: "stale_timestamp" };
  }

  const expected = Buffer.from(
    signWebhook(input.secret, id, timestamp, input.body),
  );
  const matches = signature.split(" ").some((candidate) => {
    const given = Buffer.from(candidate);
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
  return matches ? { ok: true } : { ok: false, reason: "bad_signature" };
}

export type SuppressionReason = "hard_bounce" | "spam_complaint";

export interface SuppressionNotice {
  providerMessageId: string;
  reason: SuppressionReason;
}

/**
 * The only two events that mean "stop writing to this address". A temporary
 * bounce (a full mailbox, a greylist) is the provider retrying and says nothing
 * of the address; everything else is a delivery milestone and is ignored.
 */
export function suppressionNoticeOf(body: unknown): SuppressionNotice | null {
  if (typeof body !== "object" || body === null) return null;
  const event = body as {
    type?: unknown;
    data?: { email_id?: unknown; bounce?: { type?: unknown } };
  };
  const messageId = event.data?.email_id;
  if (typeof messageId !== "string" || messageId === "") return null;

  if (event.type === "email.complained") {
    return { providerMessageId: messageId, reason: "spam_complaint" };
  }
  if (
    event.type === "email.bounced" &&
    event.data?.bounce?.type === "Permanent"
  ) {
    return { providerMessageId: messageId, reason: "hard_bounce" };
  }
  return null;
}

export interface WebhookDatabase {
  $queryRaw<T>(query: TemplateStringsArray, ...values: unknown[]): Promise<T>;
}

export interface MailWebhookHandlerDeps {
  /** `ranza_worker`: the only role `record_suppression` is granted to. */
  db: WebhookDatabase;
  /** Absent means the endpoint cannot vouch for anything, and says so. */
  secret: string | undefined;
  now?: () => number;
}

export type MailWebhookOutcome =
  | { status: "recorded" | "ignored" }
  | { status: "refused"; reason: WebhookRefusal };

export function createMailWebhookHandler(deps: MailWebhookHandlerDeps) {
  const now = deps.now ?? Date.now;

  return async function handle(input: {
    headers: WebhookHeaders;
    body: string;
  }): Promise<MailWebhookOutcome> {
    if (deps.secret === undefined) {
      return { status: "refused", reason: "not_configured" };
    }
    const verdict = verifyWebhookSignature({
      secret: deps.secret,
      headers: input.headers,
      body: input.body,
      nowSeconds: Math.floor(now() / 1000),
    });
    if (!verdict.ok) return { status: "refused", reason: verdict.reason };

    let parsed: unknown;
    try {
      parsed = JSON.parse(input.body);
    } catch {
      return { status: "refused", reason: "malformed_body" };
    }

    const notice = suppressionNoticeOf(parsed);
    if (notice === null) return { status: "ignored" };

    const [row] = await deps.db.$queryRaw<{ recorded: boolean }[]>`
      select notifications.record_suppression(
        ${notice.providerMessageId}::text,
        ${notice.reason}::text,
        ${input.headers.id}::text) as recorded
    `;
    return { status: row?.recorded === true ? "recorded" : "ignored" };
  };
}

export type MailWebhookHandler = ReturnType<typeof createMailWebhookHandler>;
