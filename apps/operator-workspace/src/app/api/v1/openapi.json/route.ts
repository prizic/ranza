import { openApiResponse } from "../../../../server/public-api-http";

/**
 * The public API described as OpenAPI 3.1.0 (ADR 0085). It is public: it states
 * what the API does and nothing about any Organization, so it needs no key.
 */
export const dynamic = "force-dynamic";

export function GET(request: Request): Response {
  return openApiResponse(request);
}
