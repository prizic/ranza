import type { OutboundSms, SmsTransport, TransportOutcome } from "../contracts";
import {
  boundedFetch,
  DEFAULT_TIMEOUT_MS,
  failureFromStatus,
  type FetchLike,
} from "./http";

export interface TwilioSmsTransportOptions {
  accountSid: string;
  authToken: string;
  /** A number, or a messaging service sender, Twilio has registered to the account. */
  from: string;
  timeoutMs?: number;
  baseUrl?: string;
  fetch?: FetchLike;
}

/** Twilio's Messages resource: a form POST under basic auth, `201` and a `sid`. */
export function createTwilioSmsTransport(
  options: TwilioSmsTransportOptions,
): SmsTransport {
  const fetchImpl: FetchLike =
    options.fetch ?? ((url, init) => fetch(url, init));
  const baseUrl = options.baseUrl ?? "https://api.twilio.com";
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const credentials = Buffer.from(
    `${options.accountSid}:${options.authToken}`,
  ).toString("base64");

  return {
    async send(message: OutboundSms) {
      const result = await boundedFetch(
        fetchImpl,
        `${baseUrl}/2010-04-01/Accounts/${encodeURIComponent(options.accountSid)}/Messages.json`,
        {
          method: "POST",
          headers: {
            authorization: `Basic ${credentials}`,
            "content-type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({
            To: message.to,
            From: options.from,
            Body: message.text,
          }),
        },
        timeoutMs,
      );
      if (result.kind === "failed") return result.outcome;

      const { response } = result;
      if (!response.ok) return failureFromStatus(response);

      const body: unknown = await response.json().catch(() => null);
      const sid =
        typeof body === "object" &&
        body !== null &&
        "sid" in body &&
        typeof body.sid === "string"
          ? body.sid
          : null;
      return {
        outcome: "sent",
        providerStatus: String(response.status),
        providerMessageId: sid,
      };
    },
  };
}

export interface NetgsmSmsTransportOptions {
  usercode: string;
  password: string;
  /** The sender name Netgsm has approved for the account. */
  msgheader: string;
  timeoutMs?: number;
  baseUrl?: string;
  fetch?: FetchLike;
}

/** The leading code of an answer that means the message was taken. */
const NETGSM_ACCEPTED = new Set(["00", "01", "02"]);

/**
 * Netgsm's `sms/send/get`, which answers `200` with plain text: a two-digit
 * code, and for an accepted message a job id after it.
 *
 * NOT VERIFIED against a live account. Netgsm's response-code table could not be
 * read from its own documentation when this was written, so this treats only
 * `00`, `01` and `02` as accepted and every other code as permanent. That is the
 * safe direction to be wrong in: an unfamiliar answer is dead-lettered, where an
 * operator sees it and the provider is not hammered, instead of being retried
 * on a guess or reported as sent. The first run against a real account should
 * read what it answers and replace this with the table.
 */
export function createNetgsmSmsTransport(
  options: NetgsmSmsTransportOptions,
): SmsTransport {
  const fetchImpl: FetchLike =
    options.fetch ?? ((url, init) => fetch(url, init));
  const baseUrl = options.baseUrl ?? "https://api.netgsm.com.tr";
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  return {
    async send(message: OutboundSms): Promise<TransportOutcome> {
      const result = await boundedFetch(
        fetchImpl,
        `${baseUrl}/sms/send/get`,
        {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            usercode: options.usercode,
            password: options.password,
            gsmno: message.to,
            message: message.text,
            msgheader: options.msgheader,
            dil: message.locale === "tr" ? "TR" : "",
          }),
        },
        timeoutMs,
      );
      if (result.kind === "failed") return result.outcome;

      const { response } = result;
      if (!response.ok) return failureFromStatus(response);

      const [code = "", jobId] = (await response.text().catch(() => ""))
        .trim()
        .split(/\s+/);
      if (NETGSM_ACCEPTED.has(code)) {
        return {
          outcome: "sent",
          providerStatus: code,
          providerMessageId: jobId ?? null,
        };
      }
      return {
        outcome: "permanent",
        providerStatus: code.slice(0, 20) || "empty",
        summary: `the provider answered with code ${code.slice(0, 20) || "nothing"}`,
      };
    },
  };
}
