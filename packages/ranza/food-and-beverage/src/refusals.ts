import {
  type FoodAndBeverageField,
  FoodAndBeverageInputError,
  type FoodAndBeverageRefusalReason,
  FoodAndBeverageRefusedError,
} from "./errors";

/**
 * What the database says when it refuses a write, turned into this module's
 * errors. SQLSTATE `RZN__` is food and beverage, a class of our own; each code
 * means one thing. `23505`, `23514` and `23P01` are Postgres's own, for a
 * duplicate, a check and an exclusion, and `RZI01` is the stock ledger's
 * refusal to issue what is not on the shelf.
 */

function raised(error: unknown, code: string): boolean {
  if (typeof error !== "object" || error === null) return false;
  const {
    meta,
    message,
    code: ownCode,
  } = error as {
    meta?: { driverAdapterError?: { cause?: { code?: unknown } } };
    message?: unknown;
    code?: unknown;
  };
  return (
    ownCode === code ||
    meta?.driverAdapterError?.cause?.code === code ||
    (typeof message === "string" && message.includes(code))
  );
}

const INPUT: Readonly<Record<string, FoodAndBeverageField>> = {
  RZN01: "value",
  RZN02: "reason",
  "23514": "value",
};

const REFUSED: Readonly<Record<string, FoodAndBeverageRefusalReason>> = {
  "42501": "not_permitted",
  RZN03: "order_final",
  RZN04: "bad_kitchen_step",
  RZN05: "stock_unusable",
  RZN06: "folio_unusable",
  RZN07: "cannot_fire_or_settle",
  RZN08: "meal_not_included",
  RZN09: "key_reused",
  RZN10: "item_unavailable_here",
  RZI01: "insufficient_stock",
  "23505": "already_exists",
  "23P01": "plans_overlap",
};

/** The error a failed statement stands for; anything not named is rethrown as it was. */
export function refusal(error: unknown): unknown {
  if (error instanceof FoodAndBeverageInputError) return error;
  if (error instanceof FoodAndBeverageRefusedError) return error;
  for (const [code, reason] of Object.entries(REFUSED)) {
    if (raised(error, code)) return new FoodAndBeverageRefusedError(reason);
  }
  for (const [code, field] of Object.entries(INPUT)) {
    if (raised(error, code)) return new FoodAndBeverageInputError(field);
  }
  return error;
}
