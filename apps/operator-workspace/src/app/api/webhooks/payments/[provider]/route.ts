import { getPaymentWebhookHandler } from "../../../../../server/composition";

/**
 * A payment provider's notification (blueprint 5.9, ADR 0084).
 *
 * `POST /api/webhooks/payments/<stripe|iyzico>?gateway=<gateway id>`. The
 * gateway id names which Property's keys verify it; the provider segment must
 * agree with that gateway's own provider, so a delivery cannot be replayed at
 * a gateway of the other one.
 *
 * Public by necessity and trusted for nothing: the body is read as bytes,
 * verified against the gateway's own secret before it is believed, and acted on
 * only inside a worker transaction scoped to that gateway's Organization. The
 * answer says whether the provider should send it again (a 5xx) and nothing
 * about why it was refused beyond that.
 */
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROVIDERS = new Set(["stripe", "iyzico"]);
const MAX_BODY_BYTES = 256 * 1024;

export async function POST(
  request: Request,
  context: { params: Promise<{ provider: string }> },
): Promise<Response> {
  const { provider } = await context.params;
  const gateway = new URL(request.url).searchParams.get("gateway") ?? "";
  if (!PROVIDERS.has(provider) || !UUID.test(gateway)) {
    return Response.json({ received: false }, { status: 404 });
  }

  const rawBody = await request.text();
  if (rawBody.length > MAX_BODY_BYTES) {
    return Response.json({ received: false }, { status: 400 });
  }

  let result;
  try {
    result = await getPaymentWebhookHandler()({
      gatewayConfigId: gateway,
      provider,
      rawBody,
      headers: request.headers,
    });
  } catch (error: unknown) {
    console.error("payments.webhook_unavailable", {
      provider,
      error: error instanceof Error ? error.message : String(error),
    });
    return Response.json({ received: false }, { status: 500 });
  }
  return Response.json(
    { received: result.httpStatus === 200 },
    { status: result.httpStatus },
  );
}
