import { createHash } from "node:crypto";
import {
  BOOKING_MODES,
  LEAD_KINDS,
  STOREFRONT_BOUNDS,
  STOREFRONT_LOCALES,
  type AvailabilitySearch,
  type BookingRequest,
  type LeadRequest,
  type Localized,
  type ListingInput,
  type StorefrontLocale,
} from "./contracts";
import { StorefrontInputError } from "./errors";

/**
 * The same rules the database holds (migration 20260916023200), applied first
 * so a person is told which field and why before any statement runs. The
 * database is still the boundary: a defect here cannot store what a constraint
 * would have refused.
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL = /^[a-z0-9._%+'-]{1,64}@[a-z0-9.-]+\.[a-z]{2,}$/;
const PHONE = /^[0-9+()./ -]{5,40}$/;
// A name carries no angle bracket and no control character.
const PLAIN = /^[^<>\p{Cc}]+$/u;

/**
 * Free text may hold a newline and a tab and no other control character, which
 * is what the database's own check admits (20260916023200).
 */
function hasControlCharacter(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    if (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) {
      return true;
    }
  }
  return false;
}
const SLUG = /^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/;
const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{16,64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CLOCK_TIME = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const COUNTRY = /^[A-Z]{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

function length(value: string): number {
  return [...value].length;
}

function fail(field: string, reason: "invalid" | "required" | "range"): never {
  throw new StorefrontInputError({ field, reason });
}

function text(value: unknown, field: string): string {
  if (typeof value !== "string") return fail(field, "required");
  return value.trim();
}

function optionalText(value: unknown, field: string): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") return fail(field, "invalid");
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function integer(value: unknown, field: string, min: number, max: number) {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    return fail(field, "invalid");
  }
  if (value < min || value > max) return fail(field, "range");
  return value;
}

/** A calendar date, which is valid only if the calendar says so (no 31 February). */
export function requireDate(value: unknown, field: string): string {
  if (typeof value !== "string" || !ISO_DATE.test(value)) {
    return fail(field, "invalid");
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value
  ) {
    return fail(field, "invalid");
  }
  return value;
}

export function nightsBetween(startsOn: string, endsOn: string): number {
  return Math.round(
    (Date.parse(`${endsOn}T00:00:00Z`) - Date.parse(`${startsOn}T00:00:00Z`)) /
      DAY_MS,
  );
}

function requireNights(startsOn: string, endsOn: string): void {
  const nights = nightsBetween(startsOn, endsOn);
  if (nights < STOREFRONT_BOUNDS.nights.min) fail("endsOn", "range");
  if (nights > STOREFRONT_BOUNDS.nights.max) fail("endsOn", "range");
}

function requireEmail(value: unknown): string {
  const email = text(value, "email").toLowerCase();
  if (email.length > 254 || !EMAIL.test(email)) return fail("email", "invalid");
  return email;
}

function requireLocale(value: unknown): StorefrontLocale {
  if (!(STOREFRONT_LOCALES as readonly string[]).includes(String(value))) {
    fail("locale", "invalid");
  }
  return value as StorefrontLocale;
}

function requireSlug(value: unknown, field = "slug"): string {
  const slug = text(value, field).toLowerCase();
  if (!SLUG.test(slug)) return fail(field, "invalid");
  return slug;
}

export function requireSearch(raw: AvailabilitySearch): AvailabilitySearch {
  const startsOn = requireDate(raw.startsOn, "startsOn");
  const endsOn = requireDate(raw.endsOn, "endsOn");
  requireNights(startsOn, endsOn);
  return {
    slug: requireSlug(raw.slug),
    startsOn,
    endsOn,
    guests: integer(
      raw.guests,
      "guests",
      STOREFRONT_BOUNDS.guests.min,
      STOREFRONT_BOUNDS.guests.max,
    ),
  };
}

export function requireBooking(raw: BookingRequest): BookingRequest {
  const startsOn = requireDate(raw.startsOn, "startsOn");
  const endsOn = requireDate(raw.endsOn, "endsOn");
  requireNights(startsOn, endsOn);

  const firstName = text(raw.firstName, "firstName");
  const lastName = text(raw.lastName, "lastName");
  if (
    firstName === "" ||
    length(firstName) > STOREFRONT_BOUNDS.firstName.max ||
    !PLAIN.test(firstName)
  ) {
    fail("firstName", "invalid");
  }
  if (
    lastName === "" ||
    length(lastName) > STOREFRONT_BOUNDS.lastName.max ||
    !PLAIN.test(lastName)
  ) {
    fail("lastName", "invalid");
  }

  const phone = optionalText(raw.phone, "phone");
  if (phone !== null && !PHONE.test(phone)) fail("phone", "invalid");

  const notes = optionalText(raw.notes, "notes");
  if (
    notes !== null &&
    (length(notes) > STOREFRONT_BOUNDS.notes.max || hasControlCharacter(notes))
  ) {
    fail("notes", "invalid");
  }

  if (typeof raw.unitId !== "string" || !UUID.test(raw.unitId)) {
    fail("unitId", "invalid");
  }
  if (
    typeof raw.idempotencyKey !== "string" ||
    !IDEMPOTENCY_KEY.test(raw.idempotencyKey)
  ) {
    fail("idempotencyKey", "invalid");
  }

  return {
    slug: requireSlug(raw.slug),
    unitId: raw.unitId.toLowerCase(),
    startsOn,
    endsOn,
    adults: integer(
      raw.adults,
      "adults",
      STOREFRONT_BOUNDS.adults.min,
      STOREFRONT_BOUNDS.adults.max,
    ),
    children: integer(
      raw.children,
      "children",
      STOREFRONT_BOUNDS.children.min,
      STOREFRONT_BOUNDS.children.max,
    ),
    firstName,
    lastName,
    email: requireEmail(raw.email),
    phone,
    notes,
    ...(raw.expectedTotalMinor === undefined
      ? {}
      : {
          expectedTotalMinor: integer(
            raw.expectedTotalMinor,
            "expectedTotalMinor",
            0,
            Number.MAX_SAFE_INTEGER,
          ),
        }),
    ...(raw.locale === undefined ? {} : { locale: requireLocale(raw.locale) }),
    idempotencyKey: raw.idempotencyKey,
  };
}

export function requireLead(raw: LeadRequest): LeadRequest {
  if (!(LEAD_KINDS as readonly string[]).includes(raw.kind)) {
    fail("kind", "invalid");
  }
  if (!(STOREFRONT_LOCALES as readonly string[]).includes(raw.locale)) {
    fail("locale", "invalid");
  }
  const fullName = text(raw.fullName, "fullName");
  if (length(fullName) < 2 || length(fullName) > 120 || !PLAIN.test(fullName)) {
    fail("fullName", "invalid");
  }
  const phone = optionalText(raw.phone, "phone");
  if (phone !== null && !PHONE.test(phone)) fail("phone", "invalid");
  const companyName = optionalText(raw.companyName, "companyName");
  if (
    companyName !== null &&
    (length(companyName) < 2 ||
      length(companyName) > 120 ||
      !PLAIN.test(companyName))
  ) {
    fail("companyName", "invalid");
  }
  const message = optionalText(raw.message, "message");
  if (
    message !== null &&
    (length(message) < 2 ||
      length(message) > STOREFRONT_BOUNDS.message.max ||
      hasControlCharacter(message))
  ) {
    fail("message", "invalid");
  }
  const propertyCount =
    raw.propertyCount === null || raw.propertyCount === undefined
      ? null
      : integer(raw.propertyCount, "propertyCount", 1, 10_000);
  const sourceHost = optionalText(raw.sourceHost, "sourceHost");
  const slug = raw.kind === "property_inquiry" ? requireSlug(raw.slug) : null;
  return {
    kind: raw.kind,
    slug,
    fullName,
    email: requireEmail(raw.email),
    phone,
    companyName,
    propertyCount,
    locale: raw.locale,
    message,
    sourceHost: sourceHost === null ? null : sourceHost.toLowerCase(),
  };
}

function localized(
  value: Localized,
  field: string,
  max: number,
  min: number,
  multiline: boolean,
): Localized {
  const out: Localized = { tr: null, en: null, ar: null };
  for (const locale of STOREFRONT_LOCALES) {
    const raw = optionalText(value[locale], `${field}.${locale}`);
    if (raw === null) continue;
    const bad = multiline
      ? hasControlCharacter(raw) || /[<>]/.test(raw)
      : !PLAIN.test(raw);
    if (length(raw) < min || length(raw) > max || bad) {
      fail(`${field}.${locale}`, "invalid");
    }
    out[locale] = raw;
  }
  return out;
}

export function requireListing(raw: ListingInput): ListingInput {
  if (typeof raw.propertyId !== "string" || !UUID.test(raw.propertyId)) {
    fail("propertyId", "invalid");
  }
  if (!(BOOKING_MODES as readonly string[]).includes(raw.bookingMode)) {
    fail("bookingMode", "invalid");
  }
  const checkInTime = text(raw.checkInTime, "checkInTime");
  const checkOutTime = text(raw.checkOutTime, "checkOutTime");
  if (!CLOCK_TIME.test(checkInTime)) fail("checkInTime", "invalid");
  if (!CLOCK_TIME.test(checkOutTime)) fail("checkOutTime", "invalid");
  const countryCode = text(raw.countryCode, "countryCode").toUpperCase();
  if (!COUNTRY.test(countryCode)) fail("countryCode", "invalid");
  const city = optionalText(raw.city, "city");
  if (
    city !== null &&
    (length(city) < 2 || length(city) > 80 || !PLAIN.test(city))
  ) {
    fail("city", "invalid");
  }
  const reason = optionalText(raw.reason, "reason");
  if (reason !== null && (length(reason) < 3 || length(reason) > 2000)) {
    fail("reason", "invalid");
  }
  return {
    propertyId: raw.propertyId.toLowerCase(),
    slug: requireSlug(raw.slug),
    isPublished: raw.isPublished === true,
    headline: localized(
      raw.headline,
      "headline",
      STOREFRONT_BOUNDS.headline.max,
      2,
      false,
    ),
    description: localized(
      raw.description,
      "description",
      STOREFRONT_BOUNDS.description.max,
      2,
      true,
    ),
    cancellationPolicy: localized(
      raw.cancellationPolicy,
      "cancellationPolicy",
      STOREFRONT_BOUNDS.cancellationPolicy.max,
      2,
      true,
    ),
    city,
    countryCode,
    checkInTime,
    checkOutTime,
    bookingMode: raw.bookingMode,
    reason,
  };
}

/**
 * The bucket a caller is counted in: a hash of their address, so the database
 * holds a stable key and never the address itself (KVKK). The host's salt keeps
 * the key from being reversed by trying every address. Without an address every
 * such caller shares one bucket, which is the safe direction.
 */
export function callerKeyOf(ip: string | null, salt = ""): string {
  const digest = createHash("sha256")
    .update(`${salt}|${ip ?? "unknown"}`)
    .digest("hex")
    .slice(0, 32);
  return `ip:${digest}`;
}
