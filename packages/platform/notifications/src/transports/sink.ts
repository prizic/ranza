import type {
  EmailTransport,
  OutboundEmail,
  OutboundSms,
  SmsTransport,
  TransportOutcome,
} from "../contracts";

/**
 * Transports that send nothing, for a machine that must not reach the internet.
 *
 * The memory sink records what it was handed so a test can assert on it, and
 * can be told to fail so a test can watch a retry. The log sink is for a
 * development worker with no provider configured: it says a message would have
 * gone, and it says no more than that unless it is asked to, because a body
 * can carry a link that works as a credential and a log is read by more people
 * than a mailbox.
 */
export interface MemoryEmailSink extends EmailTransport {
  readonly sent: readonly OutboundEmail[];
  /** The next calls answer with this instead of accepting. */
  failWith(
    outcome: Exclude<TransportOutcome, { outcome: "sent" }> | null,
  ): void;
}

export interface MemorySmsSink extends SmsTransport {
  readonly sent: readonly OutboundSms[];
  failWith(
    outcome: Exclude<TransportOutcome, { outcome: "sent" }> | null,
  ): void;
}

export function createMemorySinkEmailTransport(): MemoryEmailSink {
  const sent: OutboundEmail[] = [];
  let failure: Exclude<TransportOutcome, { outcome: "sent" }> | null = null;
  return {
    sent,
    failWith(outcome) {
      failure = outcome;
    },
    async send(message) {
      if (failure) return failure;
      sent.push(message);
      return {
        outcome: "sent",
        providerStatus: "memory",
        providerMessageId: `memory:${sent.length}`,
      };
    },
  };
}

export function createMemorySinkSmsTransport(): MemorySmsSink {
  const sent: OutboundSms[] = [];
  let failure: Exclude<TransportOutcome, { outcome: "sent" }> | null = null;
  return {
    sent,
    failWith(outcome) {
      failure = outcome;
    },
    async send(message) {
      if (failure) return failure;
      sent.push(message);
      return {
        outcome: "sent",
        providerStatus: "memory",
        providerMessageId: `memory:${sent.length}`,
      };
    },
  };
}

export interface LogSinkOptions {
  log: (entry: Readonly<Record<string, unknown>>) => void;
  /** Writes the body into the log. For a development machine, never a deployment. */
  includeBody?: boolean;
}

export function createLogSinkEmailTransport(
  options: LogSinkOptions,
): EmailTransport {
  return {
    async send(message) {
      options.log({
        event: "notifications.email_not_sent",
        reason: "no email provider is configured",
        subject: message.subject,
        locale: message.locale,
        ...(options.includeBody ? { to: message.to, text: message.text } : {}),
      });
      return {
        outcome: "sent",
        providerStatus: "log_only",
        providerMessageId: null,
      };
    },
  };
}

export function createLogSinkSmsTransport(
  options: LogSinkOptions,
): SmsTransport {
  return {
    async send(message) {
      options.log({
        event: "notifications.sms_not_sent",
        reason: "no sms provider is configured",
        locale: message.locale,
        ...(options.includeBody ? { to: message.to, text: message.text } : {}),
      });
      return {
        outcome: "sent",
        providerStatus: "log_only",
        providerMessageId: null,
      };
    },
  };
}
