"use server";

import {
  StorefrontInputError,
  type BookingRequest,
  type LeadRequest,
} from "@ranza/direct-booking";
import type { BookingActionResult, LeadActionResult } from "./action-results";
import { getComposition } from "./composition";
import { callerAddress, currentHost, currentRequestId } from "./request";
import { telemetry } from "./telemetry";

/**
 * What the public forms call. Both answer with a value for every outcome a
 * person can act on, and report the ones nobody can: an unexpected failure is
 * logged with its error and the request id, and the person is given the id as a
 * reference. Neither logs a name, an email address or a message: an outcome, a
 * count and an id are what an operator needs and all a log may carry.
 */

type BookingFields = Omit<BookingRequest, "slug" | "unitId"> & {
  slug: string;
  unitId: string;
  antiBotToken: string | null;
};

type LeadFields = Omit<LeadRequest, "sourceHost"> & {
  antiBotToken: string | null;
};

export async function submitBooking(
  fields: BookingFields,
): Promise<BookingActionResult> {
  const { logger, metrics } = telemetry();
  const requestId = await currentRequestId();
  try {
    const { antiBotToken, ...request } = fields;
    const result = await getComposition().storefront.createBooking(request, {
      ip: await callerAddress(),
      antiBotToken,
    });
    metrics.incCounter("storefront.bookings", { outcome: result.kind });
    logger.info("storefront.booking", {
      ...(requestId ? { requestId } : {}),
      meta: {
        outcome: result.kind,
        slug: request.slug,
        nights: "nights" in result ? result.nights : undefined,
        replayed: "replayed" in result ? result.replayed : undefined,
      },
    });
    return result;
  } catch (error: unknown) {
    if (error instanceof StorefrontInputError) {
      metrics.incCounter("storefront.bookings", { outcome: "invalid" });
      return { kind: "invalid", field: error.field };
    }
    metrics.incCounter("storefront.bookings", { outcome: "error" });
    logger.error("storefront.booking_failed", {
      ...(requestId ? { requestId } : {}),
      meta: { slug: fields.slug },
      error,
    });
    return { kind: "error", reference: requestId ?? null };
  }
}

export async function submitLead(
  fields: LeadFields,
): Promise<LeadActionResult> {
  const { logger, metrics } = telemetry();
  const requestId = await currentRequestId();
  try {
    const { antiBotToken, ...request } = fields;
    const result = await getComposition().storefront.submitLead(
      { ...request, sourceHost: await currentHost() },
      { ip: await callerAddress(), antiBotToken },
    );
    metrics.incCounter("storefront.leads", { outcome: result.kind });
    logger.info("storefront.lead", {
      ...(requestId ? { requestId } : {}),
      meta: { outcome: result.kind, leadKind: request.kind },
    });
    return result;
  } catch (error: unknown) {
    if (error instanceof StorefrontInputError) {
      metrics.incCounter("storefront.leads", { outcome: "invalid" });
      return { kind: "invalid", field: error.field };
    }
    metrics.incCounter("storefront.leads", { outcome: "error" });
    logger.error("storefront.lead_failed", {
      ...(requestId ? { requestId } : {}),
      error,
    });
    return { kind: "error", reference: requestId ?? null };
  }
}
