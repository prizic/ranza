/**
 * Why a food and beverage command did not happen.
 *
 * Two classes with a reason on each, so the host chooses the words in the
 * reader's language (ADR 0023) and this module writes none. An error that is
 * neither is a defect or an outage, and the host reports it.
 */

/** What the caller typed that cannot be used. */
export type FoodAndBeverageField =
  "value" | "reason" | "code" | "quantity" | "amount" | "dates" | "stock";

export class FoodAndBeverageInputError extends Error {
  constructor(readonly field: FoodAndBeverageField) {
    super(`${field} cannot be used`);
    this.name = "FoodAndBeverageInputError";
  }
}

export type FoodAndBeverageRefusalReason =
  /** A policy or a gate said no, or the row is out of reach or absent. One answer for all. */
  | "not_permitted"
  | "order_final"
  | "bad_kitchen_step"
  | "stock_unusable"
  | "folio_unusable"
  | "cannot_fire_or_settle"
  | "meal_not_included"
  | "key_reused"
  | "item_unavailable_here"
  | "already_exists"
  | "plans_overlap"
  | "insufficient_stock";

export class FoodAndBeverageRefusedError extends Error {
  constructor(readonly reason: FoodAndBeverageRefusalReason) {
    super(`refused: ${reason}`);
    this.name = "FoodAndBeverageRefusedError";
  }
}
