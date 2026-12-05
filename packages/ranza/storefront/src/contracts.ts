/**
 * What the public storefront says and asks, in the shapes its pages draw.
 *
 * Money is integer minor units of the Property's own currency, and a date is
 * the calendar date at the Property as `YYYY-MM-DD`: neither is ever a float or
 * an instant, which is why neither can drift by a day or a fraction.
 */

export const STOREFRONT_LOCALES = ["tr", "en", "ar"] as const;
export type StorefrontLocale = (typeof STOREFRONT_LOCALES)[number];

export const BOOKING_MODES = ["instant_confirmed", "request_only"] as const;
export type BookingMode = (typeof BOOKING_MODES)[number];

/** The bounds the database holds, published for the form (migration 20260916023200). */
export const STOREFRONT_BOUNDS = {
  nights: { min: 1, max: 30 },
  adults: { min: 1, max: 50 },
  children: { min: 0, max: 50 },
  guests: { min: 1, max: 100 },
  firstName: { max: 60 },
  lastName: { max: 59 },
  notes: { max: 2000 },
  message: { max: 2000 },
  headline: { max: 120 },
  description: { max: 2000 },
  cancellationPolicy: { max: 1000 },
  slug: { min: 3, max: 64 },
} as const;

/** A text in the three languages the product speaks; null where none was written. */
export type Localized = { [locale in StorefrontLocale]: string | null };

/**
 * The text in the visitor's language, or the nearest the Property wrote: the
 * visitor's own, then English, Turkish, Arabic. Null only when it wrote none.
 */
export function localizedText(
  value: Localized,
  locale: StorefrontLocale,
): string | null {
  for (const candidate of [locale, "en", "tr", "ar"] as const) {
    const text = value[candidate];
    if (text) return text;
  }
  return null;
}

/** A published Property's page, as drawn. Carries no identifier. */
export interface StorefrontPage {
  slug: string;
  propertyName: string;
  /** The brand the page is drawn under, null for the product's own. */
  brandName: string | null;
  accentColor: string | null;
  typographyPreset: string;
  /** The Organization's default language, for a visitor who has chosen none. */
  defaultLocale: StorefrontLocale;
  headline: Localized;
  description: Localized;
  cancellationPolicy: Localized;
  city: string | null;
  countryCode: string;
  checkInTime: string;
  checkOutTime: string;
  bookingMode: BookingMode;
  currency: string;
  /** Whether this page was reached at a verified custom domain. */
  onCustomDomain: boolean;
}

/** One entry in a company's list of its published Properties. */
export interface StorefrontListing {
  slug: string;
  propertyName: string;
  city: string | null;
  headline: Localized;
  accentColor: string | null;
}

export interface AvailabilitySearch {
  slug: string;
  startsOn: string;
  endsOn: string;
  guests: number;
}

/** A room that can be booked over the searched nights, with its exact price. */
export interface AvailabilityOffer {
  unitId: string;
  unitName: string;
  unitType: string;
  capacity: number;
  nights: number;
  nightlyMinor: number;
  totalMinor: number;
  currency: string;
}

export interface BookingRequest {
  slug: string;
  unitId: string;
  startsOn: string;
  endsOn: string;
  adults: number;
  children: number;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  notes: string | null;
  /**
   * The total the guest was shown. When given, a price that has since changed
   * is refused as `price_changed` instead of being booked at the new one. The
   * comparison is made by the database inside the booking's own transaction,
   * after a repeat of a booking already made has been answered and before
   * anything is written, so a rate edited between the quote and the click
   * cannot slip in between the two.
   */
  expectedTotalMinor?: number;
  /** The language of the page the guest booked from, so the confirmation is written in it. */
  locale?: StorefrontLocale;
  /** A key the page minted once for this booking, so a repeat is one booking. */
  idempotencyKey: string;
}

/** Who is asking, as the host knows them: never an identity, only what limits them. */
export interface Caller {
  /** The address the request came from, hashed by the host into a bucket. */
  ip: string | null;
  /** The anti-bot token the page carried, when the host configured one. */
  antiBotToken: string | null;
}

export interface BookingConfirmation {
  /** `booked` took the room; `requested` recorded a quote the desk will confirm. */
  kind: "booked" | "requested";
  /** True when this answers a key that had already made the booking. */
  replayed: boolean;
  confirmationCode: string;
  startsOn: string;
  endsOn: string;
  unitName: string;
  nights: number;
  nightlyMinor: number;
  totalMinor: number;
  currency: string;
  propertyName: string;
}

/** Every answer a person can be given other than a confirmation. */
export type BookingRefusal =
  | "not_found"
  | "unavailable"
  | "rate_limited"
  | "price_changed"
  | "idempotency_conflict"
  | "verification_failed";

export type BookingResult = BookingConfirmation | { kind: BookingRefusal };

export const LEAD_KINDS = ["platform_demo", "property_inquiry"] as const;
export type LeadKind = (typeof LEAD_KINDS)[number];

export interface LeadRequest {
  kind: LeadKind;
  /** The Property asked, for an inquiry. */
  slug: string | null;
  fullName: string;
  email: string;
  phone: string | null;
  companyName: string | null;
  propertyCount: number | null;
  locale: StorefrontLocale;
  message: string | null;
  /** The host the form was served from. */
  sourceHost: string | null;
}

export type LeadResult =
  | { kind: "accepted" }
  | { kind: "not_found" | "rate_limited" | "verification_failed" };

/** What a Staff Member sets on a Property's page. */
export interface ListingInput {
  propertyId: string;
  slug: string;
  isPublished: boolean;
  headline: Localized;
  description: Localized;
  cancellationPolicy: Localized;
  city: string | null;
  countryCode: string;
  checkInTime: string;
  checkOutTime: string;
  bookingMode: BookingMode;
  reason: string | null;
}

export interface Listing extends Omit<ListingInput, "reason" | "propertyId"> {
  propertyId: string;
}

export interface ListingSaved {
  slug: string;
  isPublished: boolean;
  changed: boolean;
}

/** What the Configuration card needs: the listing, and whether it may be published. */
export interface ListingSettings {
  listing: Listing | null;
  /** Whether Subscription, Entitlement and the Property's switch allow selling. */
  directBookingAvailable: boolean;
}
