import {
  InventoryInputError,
  ITEM_UOMS,
  LIMITS,
  LOCATION_TYPES,
  type ItemUom,
  type LocationType,
} from "./contracts";

/**
 * The checks made before anything reaches the database. The database repeats
 * every one of them as a constraint, so these exist to answer a person in words
 * instead of with a constraint name, and to refuse a float before it is
 * rounded into something that looks right.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function uuid(value: string, field: string): string {
  if (!UUID.test(value)) {
    throw new InventoryInputError(`${field} is not an id`, field);
  }
  return value;
}

export function optionalUuid(
  value: string | undefined,
  field: string,
): string | null {
  return value === undefined ? null : uuid(value, field);
}

/** A whole number of milli-units, above zero. */
export function positiveMilli(value: number, field: string): number {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new InventoryInputError(
      `${field} is a whole number of milli-units above zero`,
      field,
    );
  }
  return value;
}

/** A whole number of milli-units, zero or more. */
export function milli(value: number, field: string): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new InventoryInputError(
      `${field} is a whole number of milli-units, not negative`,
      field,
    );
  }
  return value;
}

/** A whole number of minor currency units, zero or more. */
export function minor(value: number, field: string): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new InventoryInputError(
      `${field} is a whole number of minor units, not negative`,
      field,
    );
  }
  return value;
}

export function text(value: string, field: string, max: number): string {
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > max) {
    throw new InventoryInputError(
      `${field} is between one and ${max} characters`,
      field,
    );
  }
  return trimmed;
}

export function reason(value: string): string {
  const trimmed = value.trim();
  if (
    trimmed.length < LIMITS.reason.min ||
    trimmed.length > LIMITS.reason.max
  ) {
    throw new InventoryInputError(
      `a reason is between ${LIMITS.reason.min} and ${LIMITS.reason.max} characters`,
      "reason",
    );
  }
  return trimmed;
}

export function optionalNote(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  if (trimmed.length > LIMITS.note.max) {
    throw new InventoryInputError(
      `a note is at most ${LIMITS.note.max} characters`,
      "note",
    );
  }
  return trimmed === "" ? null : trimmed;
}

export function idempotencyKey(value: string | undefined): string | null {
  if (value === undefined) return null;
  if (value.length < 1 || value.length > LIMITS.idempotencyKey.max) {
    throw new InventoryInputError(
      `an idempotency key is between one and ${LIMITS.idempotencyKey.max} characters`,
      "idempotencyKey",
    );
  }
  return value;
}

export function currency(value: string): string {
  if (!/^[A-Z]{3}$/.test(value)) {
    throw new InventoryInputError(
      "a currency is three upper-case letters",
      "currency",
    );
  }
  return value;
}

export function uom(value: string): ItemUom {
  if (!(ITEM_UOMS as readonly string[]).includes(value)) {
    throw new InventoryInputError("that unit of measure is not known", "uom");
  }
  return value as ItemUom;
}

export function locationType(value: string): LocationType {
  if (!(LOCATION_TYPES as readonly string[]).includes(value)) {
    throw new InventoryInputError(
      "that kind of location is not known",
      "locationType",
    );
  }
  return value as LocationType;
}

export function sku(value: string): string {
  const trimmed = value.trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(trimmed)) {
    throw new InventoryInputError(
      "a SKU is letters, digits, dots, dashes and underscores",
      "sku",
    );
  }
  return trimmed;
}

export function locationCode(value: string): string {
  const upper = value.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_-]{0,31}$/.test(upper)) {
    throw new InventoryInputError(
      "a location code is letters, digits, dashes and underscores",
      "code",
    );
  }
  return upper;
}
