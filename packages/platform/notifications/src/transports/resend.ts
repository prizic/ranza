import type { EmailTransport, OutboundEmail } from "../contracts";
import {
  boundedFetch,
  DEFAULT_TIMEOUT_MS,
  failureFromStatus,
  type FetchLike,
} from "./http";

export interface ResendEmailTransportOptions {
  apiKey: string;
  /** `Name <address@domain>` or a bare address on a verified domain. */
  fromAddress: string;
  timeoutMs?: number;
  baseUrl?: string;
  /** For tests. Defaults to the platform's `fetch`. */
  fetch?: FetchLike;
}

/**
 * Resend's REST API, over the platform `fetch` and no SDK: one POST, and a
 * dependency that is one POST is not worth a package.
 *
 * `Idempotency-Key` is what makes a retry after "the provider accepted it and
 * the worker died before writing that down" return the first send's id instead
 * of sending a second email. Resend honours it for twenty-four hours, which is
 * longer than this module's whole retry schedule.
 */
export function createResendEmailTransport(
  options: ResendEmailTransportOptions,
): EmailTransport {
  const fetchImpl: FetchLike =
    options.fetch ?? ((url, init) => fetch(url, init));
  const baseUrl = options.baseUrl ?? "https://api.resend.com";
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  return {
    async send(message: OutboundEmail) {
      const result = await boundedFetch(
        fetchImpl,
        `${baseUrl}/emails`,
        {
          method: "POST",
          headers: {
            authorization: `Bearer ${options.apiKey}`,
            "content-type": "application/json",
            "idempotency-key": message.idempotencyKey,
          },
          body: JSON.stringify({
            from: options.fromAddress,
            to: [message.to],
            subject: message.subject,
            text: message.text,
            ...(message.html === null ? {} : { html: message.html }),
          }),
        },
        timeoutMs,
      );
      if (result.kind === "failed") return result.outcome;

      const { response } = result;
      if (!response.ok) return failureFromStatus(response);

      const body: unknown = await response.json().catch(() => null);
      const id =
        typeof body === "object" &&
        body !== null &&
        "id" in body &&
        typeof body.id === "string"
          ? body.id
          : null;
      return {
        outcome: "sent",
        providerStatus: String(response.status),
        providerMessageId: id,
      };
    },
  };
}
