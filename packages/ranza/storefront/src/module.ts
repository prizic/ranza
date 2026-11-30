import { withOrganizationContext } from "@ranza/db";
import {
  type AvailabilityOffer,
  type AvailabilitySearch,
  type BookingMode,
  type BookingRequest,
  type BookingResult,
  type BookingRefusal,
  type Caller,
  type LeadRequest,
  type LeadResult,
  type Listing,
  type ListingInput,
  type ListingSaved,
  type ListingSettings,
  type StorefrontListing,
  type StorefrontLocale,
  type StorefrontPage,
} from "./contracts";
import {
  StorefrontInputError,
  StorefrontListingError,
  StorefrontRefusedError,
} from "./errors";
import type { StorefrontDeps } from "./ports";
import {
  callerKeyOf,
  requireBooking,
  requireLead,
  requireListing,
  requireSearch,
} from "./validation";

const INSUFFICIENT_PRIVILEGE = "42501";
const INVALID_PARAMETER = "22023";
const SLUG_INVALID = "RZS01";
const SLUG_TAKEN = "RZS02";
const HEADLINE_REQUIRED = "RZS03";
const CHECK_VIOLATION = "23514";

/**
 * Whether a database error carries a SQLSTATE: Prisma wraps the driver's error,
 * and the code sits in a different place for a model call and for a raw
 * statement.
 */
function raised(error: unknown, sqlstate: string): boolean {
  if (typeof error !== "object" || error === null) return false;
  const { code, message, meta } = error as {
    code?: unknown;
    message?: unknown;
    meta?: { driverAdapterError?: { cause?: { code?: unknown } } };
  };
  return (
    code === sqlstate ||
    meta?.driverAdapterError?.cause?.code === sqlstate ||
    (typeof message === "string" && message.includes(sqlstate))
  );
}

interface LocalizedRow {
  headlineTr: string | null;
  headlineEn: string | null;
  headlineAr: string | null;
}

const localizedHeadline = (row: LocalizedRow) => ({
  tr: row.headlineTr,
  en: row.headlineEn,
  ar: row.headlineAr,
});

function isLocale(value: string): value is StorefrontLocale {
  return value === "tr" || value === "en" || value === "ar";
}

function isMode(value: string): value is BookingMode {
  return value === "instant_confirmed" || value === "request_only";
}

const REFUSALS: readonly BookingRefusal[] = [
  "not_found",
  "unavailable",
  "rate_limited",
  "price_changed",
  "idempotency_conflict",
];

/**
 * The public storefront: what a person with no account may read about a
 * published Property, search, and book, and the one Staff command that
 * publishes a page (ADR 0082).
 *
 * Every public call is a definer the database exposes (20260916023100,
 * 20260916023200) and nothing else: this module has no way to read a
 * reservation, a guest or an unpublished listing, because the role it runs as
 * has no grant that reaches them. The Staff command and read run inside the
 * acting user's request context, as every Staff call does (ADR 0007).
 */
export function createStorefrontModule(deps: StorefrontDeps) {
  const { db } = deps;

  /** Whether the host's anti-bot layer, when it has one, accepts this caller. */
  async function isPerson(caller: Caller): Promise<boolean> {
    if (!deps.antiBot) return true;
    return deps.antiBot.verify(caller.antiBotToken, caller.ip);
  }

  /**
   * A published Property's page for an address and an optional slug; null for
   * every reason a page may not be shown.
   */
  async function resolveProperty(
    host: string | null,
    slug: string | null,
  ): Promise<StorefrontPage | null> {
    const [row] = await db.$queryRaw<
      {
        slug: string;
        propertyName: string;
        brandName: string | null;
        accentColor: string | null;
        typographyPreset: string;
        defaultLocale: string;
        headlineTr: string | null;
        headlineEn: string | null;
        headlineAr: string | null;
        descriptionTr: string | null;
        descriptionEn: string | null;
        descriptionAr: string | null;
        city: string | null;
        countryCode: string;
        checkInTime: string;
        checkOutTime: string;
        cancellationPolicyTr: string | null;
        cancellationPolicyEn: string | null;
        cancellationPolicyAr: string | null;
        bookingMode: string;
        currency: string;
        onCustomDomain: boolean;
      }[]
    >`
      select slug, property_name as "propertyName", brand_name as "brandName",
             accent_color as "accentColor",
             typography_preset as "typographyPreset",
             default_locale as "defaultLocale",
             headline_tr as "headlineTr", headline_en as "headlineEn",
             headline_ar as "headlineAr",
             description_tr as "descriptionTr", description_en as "descriptionEn",
             description_ar as "descriptionAr",
             city, country_code as "countryCode",
             check_in_time as "checkInTime", check_out_time as "checkOutTime",
             cancellation_policy_tr as "cancellationPolicyTr",
             cancellation_policy_en as "cancellationPolicyEn",
             cancellation_policy_ar as "cancellationPolicyAr",
             booking_mode as "bookingMode", trim(currency) as currency,
             on_custom_domain as "onCustomDomain"
        from app.storefront_resolve_property(${host}::text, ${slug}::text)
    `;
    if (!row || !isMode(row.bookingMode)) return null;
    return {
      slug: row.slug,
      propertyName: row.propertyName,
      brandName: row.brandName,
      accentColor: row.accentColor,
      typographyPreset: row.typographyPreset,
      defaultLocale: isLocale(row.defaultLocale) ? row.defaultLocale : "tr",
      headline: localizedHeadline(row),
      description: {
        tr: row.descriptionTr,
        en: row.descriptionEn,
        ar: row.descriptionAr,
      },
      cancellationPolicy: {
        tr: row.cancellationPolicyTr,
        en: row.cancellationPolicyEn,
        ar: row.cancellationPolicyAr,
      },
      city: row.city,
      countryCode: row.countryCode,
      checkInTime: row.checkInTime,
      checkOutTime: row.checkOutTime,
      bookingMode: row.bookingMode,
      currency: row.currency,
      onCustomDomain: row.onCustomDomain,
    };
  }

  /** The published Properties of the company whose own domain this is. */
  async function listProperties(host: string): Promise<StorefrontListing[]> {
    const rows = await db.$queryRaw<
      (LocalizedRow & {
        slug: string;
        propertyName: string;
        city: string | null;
        accentColor: string | null;
      })[]
    >`
      select slug, property_name as "propertyName", city,
             headline_tr as "headlineTr", headline_en as "headlineEn",
             headline_ar as "headlineAr", accent_color as "accentColor"
        from app.storefront_list_properties(${host}::text)
    `;
    return rows.map((row) => ({
      slug: row.slug,
      propertyName: row.propertyName,
      city: row.city,
      headline: localizedHeadline(row),
      accentColor: row.accentColor,
    }));
  }

  /**
   * The rooms a published Property can sell over those nights, each with its
   * exact price. Empty for a Property that may not be shown, which is the same
   * answer as one with every room taken, and the page must not tell them apart.
   */
  async function searchAvailability(
    raw: AvailabilitySearch,
  ): Promise<AvailabilityOffer[]> {
    const search = requireSearch(raw);
    let rows: {
      unitId: string;
      unitName: string;
      unitType: string;
      capacity: number;
      nights: number;
      nightlyMinor: bigint;
      totalMinor: bigint;
      currency: string;
    }[];
    try {
      rows = await db.$queryRaw`
        select unit_id as "unitId", unit_name as "unitName",
               unit_type as "unitType", capacity, nights,
               nightly_minor as "nightlyMinor", total_minor as "totalMinor",
               trim(currency) as currency
          from app.storefront_search_availability(
                 ${search.slug}::text, ${search.startsOn}::date,
                 ${search.endsOn}::date, ${search.guests}::int)
      `;
    } catch (error: unknown) {
      // Nights in the past or beyond a year: a date the page should not have
      // offered, whatever the form allowed.
      if (raised(error, INVALID_PARAMETER)) {
        throw new StorefrontInputError({ field: "startsOn", reason: "range" });
      }
      throw error;
    }
    return rows.map((row) => ({
      ...row,
      nightlyMinor: Number(row.nightlyMinor),
      totalMinor: Number(row.totalMinor),
    }));
  }

  /**
   * Books a room, or asks for it when the Property takes requests. Every
   * answer other than a confirmation is a value, because each is one a person
   * can act on, and an exception would roll back the count that limits them.
   */
  async function createBooking(
    raw: BookingRequest,
    caller: Caller,
  ): Promise<BookingResult> {
    const booking = requireBooking(raw);
    if (!(await isPerson(caller))) return { kind: "verification_failed" };
    if (booking.expectedTotalMinor !== undefined) {
      const shown = booking.expectedTotalMinor;
      const current = (
        await searchAvailability({
          slug: booking.slug,
          startsOn: booking.startsOn,
          endsOn: booking.endsOn,
          guests: booking.adults + booking.children,
        })
      ).find((offer) => offer.unitId === booking.unitId);
      if (current && current.totalMinor !== shown) {
        return { kind: "price_changed" };
      }
    }

    let row:
      | {
          outcome: string;
          replayed: boolean | null;
          confirmationCode: string | null;
          startsOn: string | null;
          endsOn: string | null;
          unitName: string | null;
          nights: number | null;
          nightlyMinor: bigint | null;
          totalMinor: bigint | null;
          currency: string | null;
          propertyName: string | null;
        }
      | undefined;
    try {
      [row] = await db.$queryRaw<NonNullable<typeof row>[]>`
        select outcome, replayed, confirmation_code as "confirmationCode",
               to_char(starts_on, 'YYYY-MM-DD') as "startsOn",
               to_char(ends_on, 'YYYY-MM-DD') as "endsOn",
               unit_name as "unitName", nights,
               nightly_minor as "nightlyMinor", total_minor as "totalMinor",
               trim(currency) as currency, property_name as "propertyName"
          from app.storefront_create_direct_booking(
                 ${booking.slug}::text, ${booking.unitId}::uuid,
                 ${booking.startsOn}::date, ${booking.endsOn}::date,
                 ${booking.adults}::int, ${booking.children}::int,
                 ${booking.firstName}::text, ${booking.lastName}::text,
                 ${booking.email}::text, ${booking.phone}::text,
                 ${booking.notes}::text, ${booking.idempotencyKey}::text,
                 ${callerKeyOf(caller.ip, deps.callerSalt)}::text)
      `;
    } catch (error: unknown) {
      if (raised(error, INVALID_PARAMETER)) {
        throw new StorefrontInputError({ field: "booking", reason: "invalid" });
      }
      throw error;
    }
    if (!row) throw new Error("the booking command answered nothing");

    if (row.outcome === "booked" || row.outcome === "requested") {
      if (
        row.confirmationCode === null ||
        row.startsOn === null ||
        row.endsOn === null ||
        row.unitName === null ||
        row.nights === null ||
        row.nightlyMinor === null ||
        row.totalMinor === null ||
        row.currency === null ||
        row.propertyName === null
      ) {
        throw new Error("the booking command answered without its detail");
      }
      return {
        kind: row.outcome,
        replayed: row.replayed === true,
        confirmationCode: row.confirmationCode,
        startsOn: row.startsOn,
        endsOn: row.endsOn,
        unitName: row.unitName,
        nights: row.nights,
        nightlyMinor: Number(row.nightlyMinor),
        totalMinor: Number(row.totalMinor),
        currency: row.currency,
        propertyName: row.propertyName,
      };
    }
    const refusal = REFUSALS.find((candidate) => candidate === row.outcome);
    if (!refusal) {
      throw new Error(`the booking command answered "${row.outcome}"`);
    }
    return { kind: refusal };
  }

  /** Takes a demo request, or a question put to a Property. */
  async function submitLead(
    raw: LeadRequest,
    caller: Caller,
  ): Promise<LeadResult> {
    const lead = requireLead(raw);
    if (!(await isPerson(caller))) return { kind: "verification_failed" };
    try {
      const [row] = await db.$queryRaw<{ outcome: string }[]>`
        select outcome
          from app.storefront_submit_lead(
                 ${lead.kind}::text, ${lead.slug}::text, ${lead.fullName}::text,
                 ${lead.email}::text, ${lead.phone}::text,
                 ${lead.companyName}::text, ${lead.propertyCount}::int,
                 ${lead.locale}::text, ${lead.message}::text,
                 ${lead.sourceHost}::text,
                 ${callerKeyOf(caller.ip, deps.callerSalt)}::text)
      `;
      if (row?.outcome === "accepted") return { kind: "accepted" };
      if (row?.outcome === "not_found" || row?.outcome === "rate_limited") {
        return { kind: row.outcome };
      }
      throw new Error(`the lead command answered "${row?.outcome}"`);
    } catch (error: unknown) {
      if (raised(error, INVALID_PARAMETER)) {
        throw new StorefrontInputError({ field: "lead", reason: "invalid" });
      }
      throw error;
    }
  }

  /**
   * A Property's listing and whether it may be sold, for the Configuration
   * card. Both come back for a Staff Member who may not publish too: the card
   * says why the switch is disabled, which needs to know.
   */
  async function listingSettings(
    userId: string,
    propertyId: string,
  ): Promise<ListingSettings> {
    return withOrganizationContext(db, { userId }, async (tx) => {
      const [row] = await tx.$queryRaw<
        (LocalizedRow & {
          slug: string;
          isPublished: boolean;
          descriptionTr: string | null;
          descriptionEn: string | null;
          descriptionAr: string | null;
          city: string | null;
          countryCode: string;
          checkInTime: string;
          checkOutTime: string;
          cancellationPolicyTr: string | null;
          cancellationPolicyEn: string | null;
          cancellationPolicyAr: string | null;
          bookingMode: string;
        })[]
      >`
        select slug, is_published as "isPublished",
               headline_tr as "headlineTr", headline_en as "headlineEn",
               headline_ar as "headlineAr",
               description_tr as "descriptionTr", description_en as "descriptionEn",
               description_ar as "descriptionAr", city,
               country_code as "countryCode",
               check_in_time as "checkInTime", check_out_time as "checkOutTime",
               cancellation_policy_tr as "cancellationPolicyTr",
               cancellation_policy_en as "cancellationPolicyEn",
               cancellation_policy_ar as "cancellationPolicyAr",
               booking_mode as "bookingMode"
          from public.storefront_properties
         where property_id = ${propertyId}::uuid
      `;
      const [available] = await tx.$queryRaw<{ available: boolean }[]>`
        select app.can_use_capability(
                 ${propertyId}::uuid, 'front_office', 'direct_booking') as available
      `;
      const listing: Listing | null =
        row && isMode(row.bookingMode)
          ? {
              propertyId,
              slug: row.slug,
              isPublished: row.isPublished,
              headline: localizedHeadline(row),
              description: {
                tr: row.descriptionTr,
                en: row.descriptionEn,
                ar: row.descriptionAr,
              },
              cancellationPolicy: {
                tr: row.cancellationPolicyTr,
                en: row.cancellationPolicyEn,
                ar: row.cancellationPolicyAr,
              },
              city: row.city,
              countryCode: row.countryCode,
              checkInTime: row.checkInTime,
              checkOutTime: row.checkOutTime,
              bookingMode: row.bookingMode,
            }
          : null;
      return { listing, directBookingAvailable: available?.available === true };
    });
  }

  /** Creates or changes a Property's page, and records it. */
  async function saveListing(
    userId: string,
    raw: ListingInput,
  ): Promise<ListingSaved> {
    const input = requireListing(raw);
    try {
      return await withOrganizationContext(db, { userId }, async (tx) => {
        const [row] = await tx.$queryRaw<
          { slug: string; isPublished: boolean; changed: boolean }[]
        >`
          select slug, is_published as "isPublished", changed
            from app.storefront_save_property_listing(
                   ${input.propertyId}::uuid, ${input.slug}::text,
                   ${input.isPublished}::boolean,
                   ${input.headline.tr}::text, ${input.headline.en}::text,
                   ${input.headline.ar}::text,
                   ${input.description.tr}::text, ${input.description.en}::text,
                   ${input.description.ar}::text,
                   ${input.city}::text, ${input.countryCode}::text,
                   ${input.checkInTime}::text, ${input.checkOutTime}::text,
                   ${input.cancellationPolicy.tr}::text,
                   ${input.cancellationPolicy.en}::text,
                   ${input.cancellationPolicy.ar}::text,
                   ${input.bookingMode}::text, ${input.reason}::text)
        `;
        if (!row) throw new Error("the listing command answered nothing");
        return row;
      });
    } catch (error: unknown) {
      if (raised(error, INSUFFICIENT_PRIVILEGE)) {
        throw new StorefrontRefusedError({ cause: error });
      }
      if (raised(error, SLUG_INVALID)) {
        throw new StorefrontListingError("slug_invalid", { cause: error });
      }
      if (raised(error, SLUG_TAKEN)) {
        throw new StorefrontListingError("slug_taken", { cause: error });
      }
      if (raised(error, HEADLINE_REQUIRED)) {
        throw new StorefrontListingError("headline_required", { cause: error });
      }
      if (raised(error, CHECK_VIOLATION)) {
        throw new StorefrontInputError({ field: "listing", reason: "invalid" });
      }
      throw error;
    }
  }

  return {
    resolveProperty,
    listProperties,
    searchAvailability,
    createBooking,
    submitLead,
    listingSettings,
    saveListing,
  };
}

export type StorefrontModule = ReturnType<typeof createStorefrontModule>;
