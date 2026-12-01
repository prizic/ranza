import { getComposition } from "../../../../server/composition";
import {
  apiError,
  handleApiCall,
  isoDate,
  jsonResponse,
  optionalUuid,
  requiredUuid,
  wholeNumber,
} from "../../../../server/public-api-http";

export const dynamic = "force-dynamic";

export function GET(request: Request): Promise<Response> {
  return handleApiCall(request, {
    scope: "reservations:read",
    bucket: "read",
    run: async (keyHash, requestId) => {
      const params = new URL(request.url).searchParams;
      const propertyId = optionalUuid(params.get("propertyId"));
      const limit = wholeNumber(params.get("limit"), 50, 1, 100);
      const offset = wholeNumber(params.get("offset"), 0, 0, 1_000_000);
      if (propertyId === undefined || limit === null || offset === null) {
        return apiError(
          requestId,
          400,
          "bad_request",
          "propertyId is a UUID, limit is 1 to 100 and offset is 0 or more.",
        );
      }
      const data = await getComposition().publicApi.reservations(keyHash, {
        propertyId,
        limit,
        offset,
      });
      return jsonResponse(requestId, 200, { data });
    },
  });
}

const MAX_BODY_BYTES = 8_192;

interface Body {
  propertyId?: unknown;
  unitId?: unknown;
  startsOn?: unknown;
  endsOn?: unknown;
  adults?: unknown;
  children?: unknown;
  notes?: unknown;
  guest?: {
    firstName?: unknown;
    lastName?: unknown;
    email?: unknown;
    phone?: unknown;
  };
}

const asText = (value: unknown, max: number): string | null =>
  typeof value === "string" && value.trim() !== "" && value.length <= max
    ? value.trim()
    : null;

const asCount = (value: unknown, min: number, max: number): number | null =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= min &&
  value <= max
    ? value
    : null;

export function POST(request: Request): Promise<Response> {
  return handleApiCall(request, {
    scope: "reservations:write",
    bucket: "write",
    run: async (keyHash, requestId) => {
      const idempotencyKey =
        request.headers.get("idempotency-key")?.trim() ?? "";
      if (idempotencyKey.length < 8 || idempotencyKey.length > 120) {
        return apiError(
          requestId,
          400,
          "bad_request",
          "Send an Idempotency-Key header of 8 to 120 characters.",
        );
      }
      const raw = await request.text();
      if (raw.length > MAX_BODY_BYTES) {
        return apiError(
          requestId,
          400,
          "bad_request",
          "The body is too large.",
        );
      }
      let body: Body;
      try {
        body = JSON.parse(raw) as Body;
      } catch {
        return apiError(requestId, 400, "bad_request", "The body is not JSON.");
      }

      const propertyId = requiredUuid(body.propertyId);
      const unitId = requiredUuid(body.unitId);
      const startsOn = isoDate(body.startsOn);
      const endsOn = isoDate(body.endsOn);
      const adults = asCount(body.adults, 1, 20);
      const children =
        body.children === undefined ? 0 : asCount(body.children, 0, 20);
      const firstName = asText(body.guest?.firstName, 60);
      const lastName = asText(body.guest?.lastName, 60);
      const email = asText(body.guest?.email, 254);
      const phone =
        body.guest?.phone === undefined ? null : asText(body.guest.phone, 40);
      const notes = body.notes === undefined ? null : asText(body.notes, 500);
      if (
        !propertyId ||
        !unitId ||
        !startsOn ||
        !endsOn ||
        adults === null ||
        children === null ||
        !firstName ||
        !lastName ||
        !email ||
        (body.guest?.phone !== undefined && phone === null) ||
        (body.notes !== undefined && notes === null)
      ) {
        return apiError(
          requestId,
          400,
          "bad_request",
          "propertyId, unitId, startsOn, endsOn, adults and guest.firstName, lastName and email are required.",
        );
      }

      const result = await getComposition().publicApi.createReservation(
        keyHash,
        {
          propertyId,
          unitId,
          startsOn,
          endsOn,
          adults,
          children,
          guestFirstName: firstName,
          guestLastName: lastName,
          guestEmail: email,
          guestPhone: phone,
          notes,
          idempotencyKey,
        },
      );

      switch (result.outcome) {
        case "booked": {
          return jsonResponse(requestId, result.replayed ? 200 : 201, {
            data: {
              replayed: result.replayed,
              reservationId: result.reservationId,
              reference: result.reference,
              status: result.status,
              startsOn: result.startsOn,
              endsOn: result.endsOn,
              nights: result.nights,
              nightlyMinor: result.nightlyMinor,
              totalMinor: result.totalMinor,
              currency: result.currency,
            },
          });
        }
        case "not_found":
          return apiError(
            requestId,
            404,
            "not_found",
            "That Property or room is not found.",
          );
        case "unavailable":
          return apiError(
            requestId,
            409,
            "unavailable",
            "That room is no longer available for those nights.",
          );
        case "price_changed":
          return apiError(
            requestId,
            409,
            "price_changed",
            "The price changed while the request was made.",
          );
        case "idempotency_conflict":
          return apiError(
            requestId,
            409,
            "idempotency_conflict",
            "That Idempotency-Key was used for a different request.",
          );
      }
    },
  });
}
