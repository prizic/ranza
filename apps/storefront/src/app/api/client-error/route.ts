import { REQUEST_ID_HEADER, resolveRequestId } from "@ranza/observability";
import { telemetry } from "../../../server/telemetry";

/**
 * Where the page reports a failure it met. Public by necessity — a visitor has
 * no session — so it is small by design: a body over 2 KB is refused unread, one
 * address may report 30 times a minute, and only four short fields are kept. It
 * answers 204 whatever it did, so it tells a caller nothing to probe.
 */
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 2048;
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 30;
const seen = new Map<string, { since: number; count: number }>();

function allowed(address: string): boolean {
  const now = Date.now();
  const entry = seen.get(address);
  if (!entry || now - entry.since > WINDOW_MS) {
    // Bounded so a flood of distinct addresses cannot grow it without end.
    if (seen.size > 5_000) seen.clear();
    seen.set(address, { since: now, count: 1 });
    return true;
  }
  entry.count += 1;
  return entry.count <= MAX_PER_WINDOW;
}

const short = (value: unknown, max: number): string | undefined =>
  typeof value === "string" ? value.slice(0, max) : undefined;

export async function POST(request: Request): Promise<Response> {
  const { logger, metrics } = telemetry();
  const requestId = resolveRequestId(request.headers.get(REQUEST_ID_HEADER));
  const address =
    request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ?? "none";
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > MAX_BODY_BYTES || !allowed(address)) {
    return new Response(null, { status: 204 });
  }
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES)
      return new Response(null, { status: 204 });
    const body = JSON.parse(text) as Record<string, unknown>;
    metrics.incCounter("client.errors", {
      kind: short(body.kind, 40) ?? "unknown",
    });
    logger.warn("client.error", {
      requestId,
      meta: {
        kind: short(body.kind, 40),
        message: short(body.message, 300),
        digest: short(body.digest, 40),
        path: short(body.path, 200),
      },
    });
  } catch {
    metrics.incCounter("client.errors", { kind: "malformed" });
  }
  return new Response(null, { status: 204 });
}
