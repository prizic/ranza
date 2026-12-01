import {
  PublicApiRefusedError,
  bearerKeyOf,
  buildOpenApiDocument,
  hashApiKey,
  type RateBucket,
} from "@ranza/integrations";
import { REQUEST_ID_HEADER, resolveRequestId } from "@ranza/observability";
import { getComposition } from "./composition";
import { telemetry } from "./telemetry";

/**
 * What every `/api/v1` route does before it answers (ADR 0085).
 *
 * It reads the key from `Authorization: Bearer`, hashes it, and asks the
 * database whether that key may make this call now, in a statement of its own so
 * the count a refused call adds is kept. Only then does the route's reader run,
 * handed the hash and nothing else: no Organization is read from the request,
 * because the key already names one.
 *
 * 401 is a key that is missing, unknown, revoked or expired, said the same way
 * for each so the answer teaches nobody which. 403 is a key that may not do this
 * (its scope, or its Organization). 429 says when to come back. A fault in the
 * database is reported with the request id and answered 500 with the same id, so
 * the caller can quote the one the log holds.
 */

export interface ApiCall {
  readonly scope: string;
  readonly bucket: RateBucket;
  /** The route's work, given the key's hash and the request id. */
  readonly run: (keyHash: string, requestId: string) => Promise<Response>;
}

export function requestIdOf(request: Request): string {
  return resolveRequestId(request.headers.get(REQUEST_ID_HEADER));
}

export function jsonResponse(
  requestId: string,
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): Response {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      [REQUEST_ID_HEADER]: requestId,
      ...headers,
    },
  });
}

export function apiError(
  requestId: string,
  status: number,
  code: string,
  message: string,
  headers: Record<string, string> = {},
): Response {
  return jsonResponse(
    requestId,
    status,
    { error: { code, message }, requestId },
    headers,
  );
}

/**
 * The OpenAPI document. It names the address it was fetched from as its
 * server, so it is never cached: a shared cache would otherwise keep one
 * caller's host and hand it to the next.
 */
export function openApiResponse(request: Request): Response {
  return jsonResponse(
    requestIdOf(request),
    200,
    buildOpenApiDocument({ serverUrl: new URL(request.url).origin }),
  );
}

export async function handleApiCall(
  request: Request,
  call: ApiCall,
): Promise<Response> {
  const requestId = requestIdOf(request);
  const rawKey = bearerKeyOf(request.headers.get("authorization"));
  if (rawKey === null) {
    return apiError(
      requestId,
      401,
      "unauthorized",
      "Send the key as Authorization: Bearer rk_live_...",
      { "WWW-Authenticate": "Bearer" },
    );
  }
  const keyHash = hashApiKey(rawKey);
  const { publicApi } = getComposition();

  try {
    const authentication = await publicApi.authenticate(
      keyHash,
      call.scope,
      call.bucket,
    );
    switch (authentication.outcome) {
      case "invalid":
        return apiError(
          requestId,
          401,
          "unauthorized",
          "The key is not valid.",
          { "WWW-Authenticate": "Bearer" },
        );
      case "forbidden_scope":
        return apiError(
          requestId,
          403,
          "forbidden",
          `The key does not hold the ${call.scope} scope.`,
        );
      case "forbidden_organization":
        return apiError(
          requestId,
          403,
          "forbidden",
          "The key's Organization may not use the API.",
        );
      case "rate_limited":
        return apiError(
          requestId,
          429,
          "rate_limited",
          "Too many calls this minute.",
          { "Retry-After": String(authentication.retryAfterSeconds ?? 60) },
        );
      case "ok":
        break;
    }
    return await call.run(keyHash, requestId);
  } catch (error: unknown) {
    if (error instanceof PublicApiRefusedError) {
      return error.reason === "key_refused"
        ? apiError(requestId, 401, "unauthorized", "The key is not valid.", {
            "WWW-Authenticate": "Bearer",
          })
        : apiError(
            requestId,
            400,
            "bad_request",
            "The request is not one this API takes.",
          );
    }
    telemetry().logger.error("public_api.call_failed", {
      requestId,
      operation: call.scope,
      error,
    });
    return apiError(
      requestId,
      500,
      "internal_error",
      "Something went wrong on our side.",
    );
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A query value that is a UUID, null when it was not sent, and `undefined` when it is not one. */
export function optionalUuid(value: string | null): string | null | undefined {
  if (value === null || value === "") return null;
  return UUID.test(value) ? value : undefined;
}

export function requiredUuid(value: unknown): string | null {
  return typeof value === "string" && UUID.test(value) ? value : null;
}

export function isoDate(value: unknown): string | null {
  if (typeof value !== "string" || !DATE.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value
    ? null
    : value;
}

export function wholeNumber(
  value: string | null,
  fallback: number,
  min: number,
  max: number,
): number | null {
  if (value === null || value === "") return fallback;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= min && parsed <= max
    ? parsed
    : null;
}
