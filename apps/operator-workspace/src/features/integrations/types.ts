/**
 * What the Integrations screen needs at run time from `@ranza/integrations`.
 *
 * Restated rather than imported: nothing outside `src/server/` may import a
 * Ranza domain module (ADR 0007), as doing so risks importing server and Prisma
 * code into the browser bundle. `tests/unit/integrations-view.test.tsx` fails
 * if this list and the module's drift apart.
 */
export const WEBHOOK_EVENT_TYPES = [
  "reservation.created",
  "reservation.cancelled",
  "reservation.no_show",
  "stay.checked_in",
  "stay.checked_out",
  "folio.line_posted",
] as const;

export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number];

/** The codes a delivery failure is said with; anything else is shown as it was written. */
export const DELIVERY_FAILURES = [
  "http_error",
  "timeout",
  "connection_failed",
  "tls_failed",
  "blocked_address",
  "invalid_target",
  "redirect_refused",
  "source_mismatch",
  "secret_unreadable",
] as const;

export type DeliveryFailureCode = (typeof DELIVERY_FAILURES)[number];

export function isDeliveryFailure(code: string): code is DeliveryFailureCode {
  return (DELIVERY_FAILURES as readonly string[]).includes(code);
}

export function isWebhookEventType(type: string): type is WebhookEventType {
  return (WEBHOOK_EVENT_TYPES as readonly string[]).includes(type);
}

/**
 * The key an event type is said with. next-intl reads a dot in a key as
 * nesting, so `stay.checked_in` is `stay_checked_in` in the catalogue.
 */
export function eventKey(type: WebhookEventType) {
  return type.replace(".", "_") as EventKey;
}

export type EventKey =
  | "reservation_created"
  | "reservation_cancelled"
  | "reservation_no_show"
  | "stay_checked_in"
  | "stay_checked_out"
  | "folio_line_posted";

/**
 * What an API key may be allowed to do, as the database accepts it. Restated
 * for the same reason as the event types above;
 * `tests/unit/loyalty-resources-view.test.tsx` fails if this list and the
 * module's drift apart.
 */
export const API_SCOPES = [
  "properties:read",
  "availability:read",
  "reservations:read",
  "reservations:write",
  "folios:read",
  "resources:read",
] as const;

export type ApiScope = (typeof API_SCOPES)[number];

export function isApiScope(scope: string): scope is ApiScope {
  return (API_SCOPES as readonly string[]).includes(scope);
}

/** The key a scope is said with: next-intl reads a dot as nesting, and `:` is not welcome either. */
export function scopeKey(scope: ApiScope) {
  return scope.replace(":", "_") as ScopeKey;
}

export type ScopeKey =
  | "properties_read"
  | "availability_read"
  | "reservations_read"
  | "reservations_write"
  | "folios_read"
  | "resources_read";

/** Refusals the API key commands answer with; any other is said as "refused". */
export const API_KEY_REFUSALS = [
  "not_permitted",
  "invalid",
  "duplicate",
  "too_many_keys",
] as const;
export type ApiKeyRefusal = (typeof API_KEY_REFUSALS)[number];

export function isApiKeyRefusal(reason: string): reason is ApiKeyRefusal {
  return (API_KEY_REFUSALS as readonly string[]).includes(reason);
}

export const API_KEY_FIELDS = ["name", "scopes", "expiresAt"] as const;
export type ApiKeyField = (typeof API_KEY_FIELDS)[number];

export function isApiKeyField(field: string): field is ApiKeyField {
  return (API_KEY_FIELDS as readonly string[]).includes(field);
}
