import { getMailWebhookHandler } from "../../../../../server/composition";
import { telemetry } from "../../../../../server/telemetry";

/**
 * The mail provider's notice that an address bounced or complained (NT-DEF-13).
 *
 * `POST /api/webhooks/notifications/resend`. Public by necessity and trusted for
 * nothing: the body is read as text and verified against the endpoint's signing
 * secret (HMAC-SHA256, five minutes of tolerance) before it is believed, and the
 * only thing it can cause is suppressing an address of a message this
 * application sent: the database finds the Organization and the address from its
 * own record of that message, not from the body.
 *
 * The answer tells the provider whether to send it again and nothing about why:
 * 200 for anything verified (acted on or not, so the provider stops retrying),
 * 401 for a signature that does not hold, 400 for a body that is not JSON, and
 * 503 where the endpoint cannot vouch for anything yet, which the provider
 * retries once the secret is set.
 */
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 256 * 1024;

export async function POST(request: Request): Promise<Response> {
  const body = await request.text();
  if (body.length > MAX_BODY_BYTES) {
    return Response.json({ received: false }, { status: 400 });
  }

  try {
    const outcome = await getMailWebhookHandler()({
      headers: {
        id: request.headers.get("svix-id"),
        timestamp: request.headers.get("svix-timestamp"),
        signature: request.headers.get("svix-signature"),
      },
      body,
    });
    if (outcome.status !== "refused") {
      return Response.json({ received: true, outcome: outcome.status });
    }
    if (outcome.reason === "not_configured") {
      telemetry().logger.warn("notifications.webhook_not_configured", {});
      return Response.json({ received: false }, { status: 503 });
    }
    telemetry().logger.warn("notifications.webhook_refused", {
      meta: { reason: outcome.reason },
    });
    return Response.json(
      { received: false },
      { status: outcome.reason === "malformed_body" ? 400 : 401 },
    );
  } catch (error: unknown) {
    telemetry().logger.error("notifications.webhook_unavailable", { error });
    return Response.json({ received: false }, { status: 500 });
  }
}
