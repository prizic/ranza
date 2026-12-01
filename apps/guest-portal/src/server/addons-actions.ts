"use server";

import { revalidatePath } from "next/cache";
import { isSupportedLocale } from "@ranza/i18n";
import { LoyaltyInputError, LoyaltyRefusedError } from "@ranza/loyalty";
import type { LoyaltyRefusal } from "@ranza/loyalty";
import type { PortalOutcome, RefusedStatus } from "../lib/outcome";
import { ADDON_NOTE_MAX, ADDON_QUANTITY } from "./addons";
import { getComposition } from "./composition";
import { describeFailure } from "./self-service";
import { telemetry } from "./telemetry";
import { currentViewer } from "./viewer";

/**
 * What a Resident does with add-ons: asks for one and takes one back (ADR 0085).
 *
 * The viewer is read from the session and never from the arguments; the Stay id
 * comes from the screen and the database proves it is theirs. Each outcome is
 * one event with who, which Stay and how it ended, and nothing the Resident
 * wrote. A refusal is an answer and a fault is logged.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const REFUSAL_STATUS: Readonly<Record<LoyaltyRefusal, RefusedStatus>> = {
  not_permitted: "unavailable",
  invalid: "invalid",
  insufficient_points: "unavailable",
  tier_threshold_taken: "unavailable",
  key_conflict: "duplicate",
  order_state: "order_state",
  no_open_folio: "unavailable",
  offer_unavailable: "offer_unavailable",
  history_is_immutable: "unavailable",
};

async function perform(
  event: string,
  scope: { locale: string; stayId: string },
  work: (userId: string) => Promise<void>,
): Promise<PortalOutcome> {
  const { logger } = telemetry();
  if (!isSupportedLocale(scope.locale) || !UUID.test(scope.stayId)) {
    return { status: "invalid" };
  }
  const viewer = await currentViewer();
  if (!viewer) {
    logger.warn(event, { operation: event, meta: { outcome: "signed_out" } });
    return { status: "signed_out" };
  }
  const meta = { actorId: viewer.userId, stayId: scope.stayId };
  try {
    await work(viewer.userId);
    logger.info(event, {
      operation: event,
      meta: { ...meta, outcome: "done" },
    });
    revalidatePath(`/${scope.locale}/addons`);
    return { status: "done" };
  } catch (error: unknown) {
    if (error instanceof LoyaltyRefusedError) {
      logger.info(event, {
        operation: event,
        meta: { ...meta, outcome: "refused", reason: error.reason },
      });
      return { status: REFUSAL_STATUS[error.reason] };
    }
    if (error instanceof LoyaltyInputError) {
      logger.info(event, {
        operation: event,
        meta: { ...meta, outcome: "invalid", field: error.field },
      });
      return { status: "invalid" };
    }
    logger.error(event, {
      operation: event,
      meta: { ...meta, outcome: "failed", ...describeFailure(error) },
    });
    return { status: "failed" };
  }
}

export async function requestAddon(
  locale: string,
  stayId: string,
  input: {
    offerId: string;
    quantity: number;
    note: string | null;
    requestKey: string;
  },
): Promise<PortalOutcome> {
  const { offerId, quantity, requestKey } = input ?? {};
  const note = typeof input?.note === "string" ? input.note.trim() : "";
  if (
    typeof offerId !== "string" ||
    !UUID.test(offerId) ||
    typeof requestKey !== "string" ||
    !Number.isInteger(quantity) ||
    quantity < ADDON_QUANTITY.min ||
    quantity > ADDON_QUANTITY.max ||
    note.length > ADDON_NOTE_MAX
  ) {
    return { status: "invalid" };
  }
  return perform("addon.requested", { locale, stayId }, async (userId) => {
    await getComposition().loyalty.residentRequest(userId, {
      stayId,
      offerId,
      quantity,
      note: note === "" ? null : note,
      requestKey,
    });
  });
}

export async function withdrawAddon(
  locale: string,
  stayId: string,
  orderId: string,
): Promise<PortalOutcome> {
  if (typeof orderId !== "string" || !UUID.test(orderId)) {
    return { status: "invalid" };
  }
  return perform("addon.withdrawn", { locale, stayId }, async (userId) => {
    await getComposition().loyalty.residentCancel(userId, orderId);
  });
}
