/**
 * What a message is, and what a transport promises about sending one.
 *
 * Nothing here knows who the message is for or why: a recipient is a string, a
 * template key is a token the sender chose, and a body is text that was already
 * rendered. What a message means belongs to whoever queued it (a host adapter),
 * which is what lets this module serve a product with a different vocabulary.
 */

export const CHANNELS = ["email", "sms", "in_app"] as const;
export type NotificationChannel = (typeof CHANNELS)[number];

export const LOCALES = ["tr", "en", "ar"] as const;
export type NotificationLocale = (typeof LOCALES)[number];

export const MESSAGE_STATUSES = [
  "queued",
  "sending",
  "sent",
  "failed",
  "dead_letter",
  "suppressed",
] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

/** A refusal at the boundary, before the database is asked. */
export class NotificationInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotificationInputError";
  }
}

/** What a sender hands over to be queued. */
export interface EnqueueMessage {
  /** Opaque tenancy scope. */
  organizationId: string;
  channel: NotificationChannel;
  /** An address, a telephone number, or whoever will see an in-app message. */
  recipient: string;
  locale: NotificationLocale;
  /** Lower case, digits and underscores, e.g. `password_reset`. */
  templateKey: string;
  /** Empty for a channel with no subject. */
  subject?: string;
  /** Rendered, in full. The worker sends exactly this. */
  bodyText: string;
  bodyHtml?: string | null;
  /**
   * Names this message, so asking twice enqueues once. A name and never a
   * secret: a request can read it back. Derive it from the thing that caused
   * the message (`staff_invitation:<invitation id>`), not from the time.
   */
  idempotencyKey: string;
}

/** A message as a screen may see it. There is no body here, on purpose. */
export interface MessageSummary {
  id: string;
  organizationId: string;
  channel: NotificationChannel;
  recipient: string;
  locale: NotificationLocale;
  templateKey: string;
  status: MessageStatus;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: Date;
  lastError: string | null;
  sentAt: Date | null;
  /** Set once the body was blanked because its link had lapsed (NT-DEF-13). */
  bodyRedactedAt: Date | null;
  createdAt: Date;
}

/** One email, as a transport receives it. */
export interface OutboundEmail {
  to: string;
  subject: string;
  text: string;
  html: string | null;
  locale: NotificationLocale;
  /**
   * Stable across every attempt at this message. A provider that supports it
   * answers a repeat with the first attempt's result, which is what turns "the
   * worker died after the provider accepted it" from a duplicate into a no-op.
   */
  idempotencyKey: string;
}

/** One text message, as a transport receives it. */
export interface OutboundSms {
  to: string;
  text: string;
  locale: NotificationLocale;
  idempotencyKey: string;
}

/**
 * What a transport reports. It reports, rather than throws, because the
 * difference between "try again" and "never again" is knowledge only the
 * transport has, and a thrown Error carries neither.
 *
 * `providerStatus` is a code or a word ("202", "timeout"), never a provider's
 * response body: a body can echo the message it refused.
 */
export type TransportOutcome =
  | {
      outcome: "sent";
      providerStatus: string;
      providerMessageId: string | null;
    }
  | {
      outcome: "retryable" | "permanent";
      providerStatus: string;
      /** What happened, in a sentence that carries no recipient and no body. */
      summary: string;
      /** The provider's own advice, in seconds, when it gave one. */
      retryAfterSeconds?: number;
    };

export interface EmailTransport {
  send(message: OutboundEmail): Promise<TransportOutcome>;
}

export interface SmsTransport {
  send(message: OutboundSms): Promise<TransportOutcome>;
}

const TEMPLATE_KEY = /^[a-z][a-z0-9_]*$/;
const MAX_RECIPIENT = 320;
const MAX_SUBJECT = 998;
const MAX_BODY_TEXT = 100_000;
const MAX_BODY_HTML = 200_000;
const MAX_KEY = 200;
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * The same limits the table enforces, said here first so a caller gets a
 * sentence naming the field instead of a constraint violation. The table stays
 * the authority: these are not a second source of truth, they are the courtesy
 * of failing early.
 */
export function assertEnqueueable(message: EnqueueMessage): void {
  if (!UUID.test(message.organizationId)) {
    throw new NotificationInputError("organizationId must be a uuid");
  }
  if (!CHANNELS.includes(message.channel)) {
    throw new NotificationInputError(`channel ${message.channel} is unknown`);
  }
  if (!LOCALES.includes(message.locale)) {
    throw new NotificationInputError(`locale ${message.locale} is unknown`);
  }
  if (!TEMPLATE_KEY.test(message.templateKey)) {
    throw new NotificationInputError(
      "templateKey is lower case letters, digits and underscores",
    );
  }
  if (
    message.recipient.trim() === "" ||
    message.recipient.length > MAX_RECIPIENT
  ) {
    throw new NotificationInputError("recipient is empty or too long");
  }
  if (
    message.bodyText.trim() === "" ||
    message.bodyText.length > MAX_BODY_TEXT
  ) {
    throw new NotificationInputError("bodyText is empty or too long");
  }
  if ((message.subject ?? "").length > MAX_SUBJECT) {
    throw new NotificationInputError("subject is too long");
  }
  if ((message.bodyHtml ?? "").length > MAX_BODY_HTML) {
    throw new NotificationInputError("bodyHtml is too long");
  }
  if (
    message.idempotencyKey.trim() === "" ||
    message.idempotencyKey.length > MAX_KEY
  ) {
    throw new NotificationInputError("idempotencyKey is empty or too long");
  }
  if (message.channel === "email" && (message.subject ?? "").trim() === "") {
    throw new NotificationInputError("an email needs a subject");
  }
}
