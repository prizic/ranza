import type { PaymentMethod } from "@ranza/folios";

/** The ways a payment can be taken, in the order a desk reaches for them. */
export const PAYMENT_METHODS: readonly PaymentMethod[] = [
  "cash",
  "card",
  "bank_transfer",
  "other",
];
