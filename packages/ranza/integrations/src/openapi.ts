import { API_KEY_SCOPES } from "./api-keys";

/**
 * The public API described as OpenAPI 3.1.0 (ADR 0085), served at
 * `/api/v1/openapi.json`. It is built from code and not kept as a file, so the
 * scopes and the status codes it states are the ones the routes use.
 */

type Json = Record<string, unknown>;

const uuid = { type: "string", format: "uuid" } as const;
const minor = {
  type: "integer",
  format: "int64",
  description: "An amount in the currency's minor unit (kuruş, cents, fils).",
} as const;
const date = { type: "string", format: "date" } as const;
const currency = { type: "string", pattern: "^[A-Z]{3}$" } as const;

function ref(name: string): Json {
  return { $ref: `#/components/schemas/${name}` };
}

function errorResponse(description: string, extraHeaders: Json = {}): Json {
  return {
    description,
    headers: {
      "x-request-id": { $ref: "#/components/headers/RequestId" },
      ...extraHeaders,
    },
    content: { "application/json": { schema: ref("Error") } },
  };
}

const COMMON_ERRORS: Json = {
  "401": errorResponse("The key is missing, unknown, revoked or expired."),
  "403": errorResponse(
    "The key does not hold the scope this call needs, or its Organization may not use the API.",
  ),
  "429": errorResponse("Too many calls this minute.", {
    "Retry-After": {
      description: "Seconds to wait before calling again.",
      schema: { type: "integer", minimum: 1 },
    },
  }),
};

function list(
  operationId: string,
  summary: string,
  scope: string,
  schema: string,
  parameters: Json[],
): Json {
  return {
    get: {
      operationId,
      summary,
      security: [{ bearerAuth: [scope] }],
      parameters,
      responses: {
        "200": {
          description: "The result.",
          headers: {
            "x-request-id": { $ref: "#/components/headers/RequestId" },
          },
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["data"],
                properties: { data: { type: "array", items: ref(schema) } },
              },
            },
          },
        },
        "400": errorResponse("A parameter is not acceptable."),
        ...COMMON_ERRORS,
      },
    },
  };
}

const propertyParameter: Json = {
  name: "propertyId",
  in: "query",
  required: false,
  schema: uuid,
  description:
    "Limit the result to one Property. A Property of another Organization is never returned.",
};
const limitParameter: Json = {
  name: "limit",
  in: "query",
  required: false,
  schema: { type: "integer", minimum: 1, maximum: 100, default: 50 },
};
const offsetParameter: Json = {
  name: "offset",
  in: "query",
  required: false,
  schema: { type: "integer", minimum: 0, default: 0 },
};

export interface OpenApiOptions {
  /** The origin the API is served from, without a trailing slash. */
  readonly serverUrl: string;
}

export function buildOpenApiDocument({ serverUrl }: OpenApiOptions): Json {
  return {
    openapi: "3.1.0",
    info: {
      title: "Ranza public API",
      version: "1.0.0",
      description:
        "Read an Organization's Properties, availability, reservations, Folio balances and bookable resources, and place one reservation. A key belongs to one Organization and the Organization is never a parameter. Amounts are integers in minor units.",
    },
    servers: [{ url: serverUrl }],
    security: [{ bearerAuth: [] }],
    paths: {
      "/api/v1/openapi.json": {
        get: {
          operationId: "getOpenApiDocument",
          summary: "This document",
          security: [],
          responses: {
            "200": {
              description: "The OpenAPI 3.1 document.",
              content: { "application/json": { schema: { type: "object" } } },
            },
          },
        },
      },
      "/api/v1/properties": list(
        "listProperties",
        "The Organization's Properties",
        "properties:read",
        "Property",
        [],
      ),
      "/api/v1/availability": list(
        "searchAvailability",
        "Rooms a Property can sell over those nights, priced exactly",
        "availability:read",
        "AvailableUnit",
        [
          { ...propertyParameter, required: true },
          { name: "startsOn", in: "query", required: true, schema: date },
          { name: "endsOn", in: "query", required: true, schema: date },
          {
            name: "guests",
            in: "query",
            required: false,
            schema: { type: "integer", minimum: 1, maximum: 20, default: 1 },
          },
        ],
      ),
      "/api/v1/reservations": {
        ...list(
          "listReservations",
          "The Organization's reservations, newest first",
          "reservations:read",
          "Reservation",
          [propertyParameter, limitParameter, offsetParameter],
        ),
        post: {
          operationId: "createReservation",
          summary: "Place one confirmed reservation",
          description:
            "Repeating a request with the same Idempotency-Key answers with the reservation it made and creates nothing. The same key with different content is a 409.",
          security: [{ bearerAuth: ["reservations:write"] }],
          parameters: [
            {
              name: "Idempotency-Key",
              in: "header",
              required: true,
              schema: { type: "string", minLength: 8, maxLength: 120 },
            },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": { schema: ref("CreateReservation") },
            },
          },
          responses: {
            "201": {
              description: "The reservation was made.",
              headers: {
                "x-request-id": { $ref: "#/components/headers/RequestId" },
              },
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["data"],
                    properties: { data: ref("CreatedReservation") },
                  },
                },
              },
            },
            "200": {
              description:
                "The same request was made before; this is that reservation.",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["data"],
                    properties: { data: ref("CreatedReservation") },
                  },
                },
              },
            },
            "400": errorResponse("The request is not one this API takes."),
            "404": errorResponse("That Property or room is not found."),
            "409": errorResponse(
              "The room is no longer available, the price changed, or the Idempotency-Key was used for a different request.",
            ),
            ...COMMON_ERRORS,
          },
        },
      },
      "/api/v1/folios": list(
        "listFolios",
        "Folios with what was charged, settled and what is owed",
        "folios:read",
        "Folio",
        [propertyParameter, limitParameter, offsetParameter],
      ),
      "/api/v1/resources": list(
        "listResources",
        "Bookable resources, with the slots already taken in a window",
        "resources:read",
        "Resource",
        [
          propertyParameter,
          {
            name: "from",
            in: "query",
            required: false,
            schema: { type: "string", format: "date-time" },
          },
          {
            name: "to",
            in: "query",
            required: false,
            schema: { type: "string", format: "date-time" },
          },
        ],
      ),
    },
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          description: `A key issued in Integrations, \`rk_live_...\`. Scopes: ${API_KEY_SCOPES.join(", ")}.`,
        },
      },
      headers: {
        RequestId: {
          description: "Quote this when asking about a call.",
          schema: { type: "string" },
        },
      },
      schemas: {
        Error: {
          type: "object",
          required: ["error", "requestId"],
          properties: {
            error: {
              type: "object",
              required: ["code", "message"],
              properties: {
                code: { type: "string" },
                message: { type: "string" },
              },
            },
            requestId: { type: "string" },
          },
        },
        Property: {
          type: "object",
          required: ["propertyId", "name", "timezone", "currency", "status"],
          properties: {
            propertyId: uuid,
            name: { type: "string" },
            timezone: { type: "string" },
            currency,
            status: { type: "string" },
          },
        },
        AvailableUnit: {
          type: "object",
          required: [
            "unitId",
            "unitName",
            "unitType",
            "capacity",
            "nights",
            "nightlyMinor",
            "totalMinor",
            "currency",
          ],
          properties: {
            unitId: uuid,
            unitName: { type: "string" },
            unitType: { type: "string" },
            capacity: { type: "integer" },
            nights: { type: "integer" },
            nightlyMinor: minor,
            totalMinor: minor,
            currency,
          },
        },
        Reservation: {
          type: "object",
          required: [
            "reservationId",
            "propertyId",
            "guestId",
            "status",
            "startsOn",
            "endsOn",
            "adults",
            "children",
            "createdAt",
          ],
          properties: {
            reservationId: uuid,
            reference: { type: ["string", "null"] },
            propertyId: uuid,
            unitId: { type: ["string", "null"], format: "uuid" },
            guestId: uuid,
            status: { type: "string" },
            startsOn: date,
            endsOn: date,
            adults: { type: "integer" },
            children: { type: "integer" },
            nightlyMinor: { type: ["integer", "null"], format: "int64" },
            currency: { type: ["string", "null"] },
            createdAt: { type: "string", format: "date-time" },
          },
        },
        CreateReservation: {
          type: "object",
          required: [
            "propertyId",
            "unitId",
            "startsOn",
            "endsOn",
            "adults",
            "guest",
          ],
          properties: {
            propertyId: uuid,
            unitId: uuid,
            startsOn: date,
            endsOn: date,
            adults: { type: "integer", minimum: 1 },
            children: { type: "integer", minimum: 0, default: 0 },
            notes: { type: "string", maxLength: 500 },
            guest: {
              type: "object",
              required: ["firstName", "lastName", "email"],
              properties: {
                firstName: { type: "string" },
                lastName: { type: "string" },
                email: { type: "string", format: "email" },
                phone: { type: "string" },
              },
            },
          },
        },
        CreatedReservation: {
          type: "object",
          required: [
            "reservationId",
            "status",
            "startsOn",
            "endsOn",
            "nights",
            "nightlyMinor",
            "totalMinor",
            "currency",
            "replayed",
          ],
          properties: {
            reservationId: uuid,
            reference: { type: ["string", "null"] },
            status: { type: "string" },
            startsOn: date,
            endsOn: date,
            nights: { type: "integer" },
            nightlyMinor: minor,
            totalMinor: minor,
            currency,
            replayed: { type: "boolean" },
          },
        },
        Folio: {
          type: "object",
          required: [
            "folioId",
            "propertyId",
            "stayId",
            "currency",
            "status",
            "lineCount",
            "chargedMinor",
            "settledMinor",
            "balanceMinor",
          ],
          properties: {
            folioId: uuid,
            propertyId: uuid,
            stayId: uuid,
            currency,
            status: { type: "string" },
            lineCount: { type: "integer" },
            chargedMinor: minor,
            settledMinor: minor,
            balanceMinor: minor,
          },
        },
        Resource: {
          type: "object",
          required: [
            "resourceId",
            "propertyId",
            "code",
            "name",
            "resourceKind",
            "capacity",
            "hourlyRateMinor",
            "currency",
            "status",
            "bookedSlots",
          ],
          properties: {
            resourceId: uuid,
            propertyId: uuid,
            code: { type: "string" },
            name: { type: "string" },
            resourceKind: { type: "string" },
            capacity: { type: "integer" },
            hourlyRateMinor: minor,
            currency,
            status: { type: "string" },
            bookedSlots: {
              type: "array",
              items: {
                type: "object",
                required: ["startsAt", "endsAt"],
                properties: {
                  startsAt: { type: "string", format: "date-time" },
                  endsAt: { type: "string", format: "date-time" },
                },
              },
            },
          },
        },
      },
    },
  };
}
