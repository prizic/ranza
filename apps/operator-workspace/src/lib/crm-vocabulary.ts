/**
 * The words the Customers screen offers in its forms and counts in its tables.
 *
 * Client components may not import a Ranza module (ADR 0007: a module is
 * reached only through the server funnel), so the lists a form needs live here
 * as plain data, the way `payment-methods.ts` does. `tests/unit/crm-module.test.ts`
 * pins each list to the module's own, so a value added to the database and the
 * module cannot be missing from a form.
 */

export const ACCOUNT_TYPES = [
  "corporate",
  "travel_agency",
  "university",
  "partner",
] as const;

export const ACCOUNT_STATUSES = ["active", "suspended", "archived"] as const;

export const CONSENT_CHANNELS = ["email", "sms"] as const;

export const INTERACTION_KINDS = [
  "call",
  "email",
  "meeting",
  "contract",
  "note",
] as const;

export const FEEDBACK_CATEGORIES = [
  "overall",
  "cleanliness",
  "service",
  "value",
  "facilities",
] as const;

export const GUEST_TYPES = ["guest", "resident"] as const;

/** In the order a campaign's counts are read: written to, then each way of not being. */
export const AUDIENCE_BUCKETS = [
  "dispatched",
  "failed",
  "skipped_no_consent",
  "skipped_anonymized",
] as const;
