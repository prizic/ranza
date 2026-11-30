import {
  LIMITS,
  ProcurementInputError,
  SUPPLIER_STATUSES,
  type SupplierStatus,
} from "./contracts";

/**
 * The checks made before anything reaches the database. The database repeats
 * every one of them as a constraint, so these exist to answer a person in words
 * instead of with a constraint name, and to refuse a float before it is
 * rounded into something that looks right.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function uuid(value: string, field: string): string {
  if (!UUID.test(value)) {
    throw new ProcurementInputError(`${field} is not an id`, field);
  }
  return value;
}

export function optionalUuid(
  value: string | undefined,
  field: string,
): string | null {
  return value === undefined ? null : uuid(value, field);
}

/** A whole number of milli-units above zero, within what a document may hold. */
export function quantityMilli(value: number, field: string): number {
  if (
    !Number.isSafeInteger(value) ||
    value <= 0 ||
    value > LIMITS.quantityMilli.max
  ) {
    throw new ProcurementInputError(
      `${field} is a whole number of milli-units above zero`,
      field,
    );
  }
  return value;
}

/** A whole number of minor currency units, zero or more. */
export function minor(value: number, field: string, max?: number): number {
  if (!Number.isSafeInteger(value) || value < 0 || (max && value > max)) {
    throw new ProcurementInputError(
      `${field} is a whole number of minor units, not negative`,
      field,
    );
  }
  return value;
}

export function basisPoints(
  value: number,
  field: string,
  max: number,
): number {
  if (!Number.isSafeInteger(value) || value < 0 || value > max) {
    throw new ProcurementInputError(
      `${field} is a whole number of basis points up to ${max}`,
      field,
    );
  }
  return value;
}

export function text(value: string, field: string, max: number): string {
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > max) {
    throw new ProcurementInputError(
      `${field} is between one and ${max} characters`,
      field,
    );
  }
  return trimmed;
}

export function optionalText(
  value: string | undefined,
  field: string,
  max: number,
): string | null {
  if (value === undefined || value.trim() === "") return null;
  return text(value, field, max);
}

export function reason(value: string): string {
  const trimmed = value.trim();
  if (
    trimmed.length < LIMITS.reason.min ||
    trimmed.length > LIMITS.reason.max
  ) {
    throw new ProcurementInputError(
      `a reason is between ${LIMITS.reason.min} and ${LIMITS.reason.max} characters`,
      "reason",
    );
  }
  return trimmed;
}

export function optionalReason(value: string | undefined): string | null {
  return value === undefined || value.trim() === "" ? null : reason(value);
}

export function optionalNote(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  if (trimmed.length > LIMITS.note.max) {
    throw new ProcurementInputError(
      `a note is at most ${LIMITS.note.max} characters`,
      "notes",
    );
  }
  return trimmed === "" ? null : trimmed;
}

export function idempotencyKey(value: string | undefined): string | null {
  if (value === undefined) return null;
  if (value.length < 1 || value.length > LIMITS.idempotencyKey.max) {
    throw new ProcurementInputError(
      `an idempotency key is between one and ${LIMITS.idempotencyKey.max} characters`,
      "idempotencyKey",
    );
  }
  return value;
}

export function currency(value: string): string {
  if (!/^[A-Z]{3}$/.test(value)) {
    throw new ProcurementInputError(
      "a currency is three upper-case letters",
      "currency",
    );
  }
  return value;
}

export function supplierCode(value: string): string {
  const upper = value.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9._-]{0,31}$/.test(upper)) {
    throw new ProcurementInputError(
      "a supplier code is letters, digits, dots, dashes and underscores",
      "code",
    );
  }
  return upper;
}

export function supplierStatus(value: string): SupplierStatus {
  if (!(SUPPLIER_STATUSES as readonly string[]).includes(value)) {
    throw new ProcurementInputError(
      "that supplier status is not known",
      "status",
    );
  }
  return value as SupplierStatus;
}

export function paymentTerms(value: number): number {
  if (
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value > LIMITS.paymentTermsDays.max
  ) {
    throw new ProcurementInputError(
      `payment terms are a whole number of days up to ${LIMITS.paymentTermsDays.max}`,
      "paymentTermsDays",
    );
  }
  return value;
}

/** A calendar date as YYYY-MM-DD that exists. */
export function isoDate(value: string, field: string): string {
  const real =
    DATE.test(value) &&
    new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);
  if (!real) {
    throw new ProcurementInputError(`${field} is a date as YYYY-MM-DD`, field);
  }
  return value;
}

export function optionalDate(
  value: string | undefined,
  field: string,
): string | null {
  return value === undefined ? null : isoDate(value, field);
}

/** Between one and two hundred lines. */
export function lineCount<T>(lines: readonly T[]): readonly T[] {
  if (lines.length < LIMITS.lines.min || lines.length > LIMITS.lines.max) {
    throw new ProcurementInputError(
      `a document has between ${LIMITS.lines.min} and ${LIMITS.lines.max} lines`,
      "lines",
    );
  }
  return lines;
}
