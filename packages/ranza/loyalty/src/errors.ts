/** Why the database refused a loyalty or upsell command, as a form can say it. */
export type LoyaltyRefusal =
  | "not_permitted"
  | "invalid"
  | "insufficient_points"
  | "tier_threshold_taken"
  | "key_conflict"
  | "order_state"
  | "no_open_folio"
  | "offer_unavailable"
  | "history_is_immutable";

/** Matched on the SQLSTATE the database sent, never on the text of its message. */
export const LOYALTY_REFUSALS: readonly [
  sqlState: string,
  reason: LoyaltyRefusal,
][] = [
  ["42501", "not_permitted"],
  ["RZY01", "invalid"],
  ["RZY02", "insufficient_points"],
  ["RZY03", "tier_threshold_taken"],
  ["RZY04", "key_conflict"],
  ["RZY05", "order_state"],
  ["RZY06", "no_open_folio"],
  ["RZY07", "offer_unavailable"],
  ["RZY08", "history_is_immutable"],
];

export class LoyaltyRefusedError extends Error {
  readonly reason: LoyaltyRefusal;

  constructor(reason: LoyaltyRefusal, options?: { cause?: unknown }) {
    super(`the loyalty command was refused: ${reason}`, options);
    this.name = "LoyaltyRefusedError";
    this.reason = reason;
  }
}

/** An argument no form this product draws would send. */
export class LoyaltyInputError extends Error {
  readonly field: string;

  constructor(field: string) {
    super(`${field} is not acceptable`);
    this.name = "LoyaltyInputError";
    this.field = field;
  }
}
