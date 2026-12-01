import { buildOpenApiDocument } from "@ranza/integrations";
import { jsonResponse, requestIdOf } from "../../../../server/public-api-http";

/**
 * The public API described as OpenAPI 3.1.0 (ADR 0085). It is public: it states
 * what the API does and nothing about any Organization, so it needs no key.
 */
export const dynamic = "force-dynamic";

export function GET(request: Request): Response {
  return jsonResponse(
    requestIdOf(request),
    200,
    buildOpenApiDocument({ serverUrl: new URL(request.url).origin }),
    { "Cache-Control": "public, max-age=300" },
  );
}
