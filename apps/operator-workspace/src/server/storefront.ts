"use server";

import { revalidatePath } from "next/cache";
import {
  StorefrontInputError,
  StorefrontListingError,
  StorefrontRefusedError,
  type BookingMode,
  type Localized,
} from "@ranza/direct-booking";
import { isSupportedLocale } from "@ranza/i18n";
import { getComposition } from "./composition";
import { currentViewer } from "./viewer";

/**
 * Saving a Property's public page (ADR 0082).
 *
 * The database command asks every gate itself — reach, the configuration
 * permission, the Configuration capability and, to publish, Direct booking —
 * and records who and why, so nothing here decides who may. What this layer owns
 * is the outcome a form can word: a refusal is a reason and never English, and
 * anything that is not a refusal is a fault, which is reported and not shown.
 */

export type StorefrontOutcome =
  | { status: "idle" }
  | { status: "saved" }
  | { status: "unchanged" }
  | {
      status: "refused";
      reason:
        | "refused"
        | "slug_invalid"
        | "slug_taken"
        | "headline_required"
        | "invalid";
    }
  | { status: "signedOut" }
  | { status: "error" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function text(form: FormData, key: string): string {
  return String(form.get(key) ?? "");
}

function optional(form: FormData, key: string): string | null {
  const value = text(form, key).trim();
  return value === "" ? null : value;
}

function localized(form: FormData, key: string): Localized {
  return {
    tr: optional(form, `${key}_tr`),
    en: optional(form, `${key}_en`),
    ar: optional(form, `${key}_ar`),
  };
}

export async function saveStorefrontListing(
  _previous: StorefrontOutcome,
  form: FormData,
): Promise<StorefrontOutcome> {
  const locale = text(form, "locale");
  const propertyId = text(form, "propertyId");
  const mode = text(form, "bookingMode");
  if (!isSupportedLocale(locale) || !UUID.test(propertyId)) {
    return { status: "refused", reason: "invalid" };
  }
  const viewer = await currentViewer();
  if (!viewer) return { status: "signedOut" };

  try {
    const saved = await getComposition().storefront.saveListing(viewer.userId, {
      propertyId,
      slug: text(form, "slug"),
      isPublished: text(form, "isPublished") === "true",
      headline: localized(form, "headline"),
      description: localized(form, "description"),
      cancellationPolicy: localized(form, "cancellation"),
      city: optional(form, "city"),
      countryCode: text(form, "countryCode"),
      checkInTime: text(form, "checkInTime"),
      checkOutTime: text(form, "checkOutTime"),
      bookingMode: mode as BookingMode,
      reason: optional(form, "reason"),
    });
    revalidatePath(`/${locale}/configuration`);
    return { status: saved.changed ? "saved" : "unchanged" };
  } catch (error: unknown) {
    if (error instanceof StorefrontRefusedError) {
      return { status: "refused", reason: "refused" };
    }
    if (error instanceof StorefrontListingError) {
      return { status: "refused", reason: error.reason };
    }
    if (error instanceof StorefrontInputError) {
      return { status: "refused", reason: "invalid" };
    }
    console.error(
      "configuration.storefront_save_failed",
      { propertyId },
      error,
    );
    return { status: "error" };
  }
}
