import type { KvkkRecordCategory, KvkkRequestType } from "@ranza/turkey-pack";

/**
 * The choices the compliance forms offer, in the order they are listed. The
 * module's own lists are the authority; these are the screen's copy of the
 * order because a component may not import a module (blueprint 9.8), and a
 * value the database does not know is refused there.
 */
export const RECORD_CATEGORIES: readonly KvkkRecordCategory[] = [
  "guest_identity",
  "folio_and_fiscal",
  "reservation_history",
  "communication",
  "hr_records",
  "audit_and_security",
];

export const REQUEST_TYPES: readonly KvkkRequestType[] = [
  "access",
  "rectification",
  "erasure",
  "objection",
  "portability",
];
