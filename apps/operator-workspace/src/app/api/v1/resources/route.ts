import { getComposition } from "../../../../server/composition";
import {
  apiError,
  handleApiCall,
  jsonResponse,
  optionalUuid,
} from "../../../../server/public-api-http";

export const dynamic = "force-dynamic";

/** A query instant, null when it was not sent, undefined when it is not one. */
function instantOf(value: string | null): Date | null | undefined {
  if (value === null || value === "") return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

export function GET(request: Request): Promise<Response> {
  return handleApiCall(request, {
    scope: "resources:read",
    bucket: "read",
    run: async (keyHash, requestId) => {
      const params = new URL(request.url).searchParams;
      const propertyId = optionalUuid(params.get("propertyId"));
      const from = instantOf(params.get("from"));
      const to = instantOf(params.get("to"));
      if (propertyId === undefined || from === undefined || to === undefined) {
        return apiError(
          requestId,
          400,
          "bad_request",
          "propertyId is a UUID; from and to are ISO 8601 instants.",
        );
      }
      const data = await getComposition().publicApi.resources(keyHash, {
        propertyId,
        from,
        to,
      });
      return jsonResponse(requestId, 200, { data });
    },
  });
}
