/** Why the database refused a resource command, as a form can say it. */
export type ResourceRefusal =
  | "not_permitted"
  | "invalid"
  | "slot_taken"
  | "code_in_use"
  | "not_open_for_booking"
  | "no_open_folio"
  | "booking_state"
  | "stay_not_chargeable";

/** Matched on the SQLSTATE the database sent, never on the text of its message. */
export const RESOURCE_REFUSALS: readonly [
  sqlState: string,
  reason: ResourceRefusal,
][] = [
  ["42501", "not_permitted"],
  ["RZQ01", "invalid"],
  ["RZQ02", "slot_taken"],
  ["RZQ03", "code_in_use"],
  ["RZQ04", "not_open_for_booking"],
  ["RZQ05", "no_open_folio"],
  ["RZQ06", "booking_state"],
  ["RZQ07", "stay_not_chargeable"],
];

export class ResourceRefusedError extends Error {
  readonly reason: ResourceRefusal;

  constructor(reason: ResourceRefusal, options?: { cause?: unknown }) {
    super(`the resource command was refused: ${reason}`, options);
    this.name = "ResourceRefusedError";
    this.reason = reason;
  }
}

/** An argument no form this product draws would send. */
export class ResourceInputError extends Error {
  readonly field: string;

  constructor(field: string) {
    super(`${field} is not acceptable`);
    this.name = "ResourceInputError";
    this.field = field;
  }
}
