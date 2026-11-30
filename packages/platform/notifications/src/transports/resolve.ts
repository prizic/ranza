import type { EmailTransport, SmsTransport } from "../contracts";
import { createResendEmailTransport } from "./resend";
import { createNetgsmSmsTransport, createTwilioSmsTransport } from "./sms";
import {
  createLogSinkEmailTransport,
  createLogSinkSmsTransport,
  type LogSinkOptions,
} from "./sink";

/**
 * Which transport a deployment gets, from what it was configured with.
 *
 * A pure function of plain values, because this module never reads the
 * environment: the host reads it once, in its composition root, and hands the
 * values here. What is decided here is the policy, so that three hosts (the
 * worker and the two applications that send a password reset) cannot each
 * decide it differently.
 *
 *   provider   a provider is configured: mail goes out.
 *   log_only   nothing is configured and this is not production: a message is
 *              logged as not sent, and recorded as handled so a developer's
 *              queue drains. Without it every invitation made on a laptop would
 *              sit queued for ever.
 *   disabled   nothing is configured and this IS production: there is no
 *              transport. A message is held, not lost and not marked sent, and
 *              goes out the day a key is supplied. Marking it sent would be a
 *              lie in the one table somebody consults to find out.
 *
 * Never throws for a missing key: an application must start without the
 * provider's credentials, and says so in `notice` instead. The one thing it
 * does throw for is asking to log message bodies in production, because that
 * is a request to write credentials into a log and not a missing setting.
 */
export type TransportMode = "provider" | "log_only" | "disabled";

export interface ResolvedTransport<T> {
  mode: TransportMode;
  transport: T | undefined;
  /** What an operator should read at startup, or null when nothing is wrong. */
  notice: string | null;
}

interface CommonConfig {
  /** True for a real deployment. */
  production: boolean;
  log: LogSinkOptions["log"];
  /** Writes message bodies to the log. Refused in production. */
  includeBody?: boolean | undefined;
  timeoutMs?: number | undefined;
}

function refuseBodiesInProduction(config: CommonConfig): void {
  if (config.production && config.includeBody) {
    throw new Error(
      "message bodies must not be logged in production: a body can carry a link that works as a credential",
    );
  }
}

function fallback<T>(
  config: CommonConfig,
  what: string,
  sink: (options: LogSinkOptions) => T,
  missing: string,
): ResolvedTransport<T> {
  const sinkOptions: LogSinkOptions = {
    log: config.log,
    ...(config.includeBody ? { includeBody: true } : {}),
  };
  if (config.production) {
    return {
      mode: "disabled",
      transport: undefined,
      notice: `${what} is not configured (${missing}): its messages are held in the queue, not sent, until it is`,
    };
  }
  return {
    mode: "log_only",
    transport: sink(sinkOptions),
    notice: `${what} is not configured (${missing}): messages are logged as not sent`,
  };
}

export function resolveEmailTransport(
  config: CommonConfig & {
    apiKey?: string | undefined;
    fromAddress?: string | undefined;
  },
): ResolvedTransport<EmailTransport> {
  refuseBodiesInProduction(config);
  if (config.apiKey && config.fromAddress) {
    return {
      mode: "provider",
      transport: createResendEmailTransport({
        apiKey: config.apiKey,
        fromAddress: config.fromAddress,
        ...(config.timeoutMs ? { timeoutMs: config.timeoutMs } : {}),
      }),
      notice: null,
    };
  }
  const missing = [
    config.apiKey ? null : "RESEND_API_KEY",
    config.fromAddress ? null : "EMAIL_FROM",
  ]
    .filter(Boolean)
    .join(" and ");
  return fallback(
    config,
    "Email",
    createLogSinkEmailTransport,
    `${missing} not set`,
  );
}

export function resolveSmsTransport(
  config: CommonConfig & {
    provider?: string | undefined;
    netgsm?: {
      usercode?: string | undefined;
      password?: string | undefined;
      msgheader?: string | undefined;
    };
    twilio?: {
      accountSid?: string | undefined;
      authToken?: string | undefined;
      from?: string | undefined;
    };
  },
): ResolvedTransport<SmsTransport> {
  refuseBodiesInProduction(config);
  const timeout = config.timeoutMs ? { timeoutMs: config.timeoutMs } : {};

  if (config.provider === "netgsm") {
    const { usercode, password, msgheader } = config.netgsm ?? {};
    if (usercode && password && msgheader) {
      return {
        mode: "provider",
        transport: createNetgsmSmsTransport({
          usercode,
          password,
          msgheader,
          ...timeout,
        }),
        notice: null,
      };
    }
    return fallback(
      config,
      "Sms",
      createLogSinkSmsTransport,
      "SMS_PROVIDER is netgsm but NETGSM_USERCODE, NETGSM_PASSWORD or NETGSM_MSGHEADER is not set",
    );
  }
  if (config.provider === "twilio") {
    const { accountSid, authToken, from } = config.twilio ?? {};
    if (accountSid && authToken && from) {
      return {
        mode: "provider",
        transport: createTwilioSmsTransport({
          accountSid,
          authToken,
          from,
          ...timeout,
        }),
        notice: null,
      };
    }
    return fallback(
      config,
      "Sms",
      createLogSinkSmsTransport,
      "SMS_PROVIDER is twilio but TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN or TWILIO_FROM is not set",
    );
  }
  return fallback(
    config,
    "Sms",
    createLogSinkSmsTransport,
    config.provider
      ? `SMS_PROVIDER ${config.provider} is not one of netgsm, twilio`
      : "SMS_PROVIDER not set",
  );
}
