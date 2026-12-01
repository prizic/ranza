"use server";

import { revalidatePath } from "next/cache";
import {
  OFFER_CATEGORIES,
  type EntryKind,
  type OfferCategory,
  type OrderDecision,
} from "@ranza/loyalty";
import { getComposition } from "./composition";
import {
  REFUSED,
  commandActor,
  isUuid,
  outcomeOf,
  type CommandOutcome,
} from "./feature-command";

/**
 * Loyalty's writes (ADR 0085). The commands are definer functions that ask the
 * five gates; this file shapes a typed form into the module's input.
 */

function revalidateLoyalty(locale: string): void {
  revalidatePath(`/${locale}/loyalty`);
}

const INVALID = (field: string): CommandOutcome => ({
  status: "invalid",
  field,
});

function wholeNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value)
    ? value
    : null;
}

function textOrNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export async function saveTierAction(
  locale: string,
  propertyId: string,
  input: {
    code: string;
    name: string;
    minPoints: number;
    earnPointsPer100Minor: number;
    perkSummary: string | null;
    sortOrder: number;
  },
): Promise<CommandOutcome> {
  const actor = await commandActor(locale, "loyalty.manage", propertyId);
  if (!actor) return REFUSED;
  try {
    await getComposition().loyalty.saveTier(actor.userId, {
      organizationId: actor.organizationId,
      code: input.code,
      name: input.name,
      minPoints: input.minPoints,
      earnPointsPer100Minor: input.earnPointsPer100Minor,
      perkSummary: textOrNull(input.perkSummary),
      sortOrder: input.sortOrder,
    });
    revalidateLoyalty(locale);
    return { status: "done" };
  } catch (error) {
    return outcomeOf("loyalty.save_tier", { propertyId }, error);
  }
}

export async function deleteTierAction(
  locale: string,
  propertyId: string,
  tierId: string,
): Promise<CommandOutcome> {
  const actor = await commandActor(
    locale,
    "loyalty.manage",
    propertyId,
    tierId,
  );
  if (!actor) return REFUSED;
  try {
    await getComposition().loyalty.deleteTier(actor.userId, tierId);
    revalidateLoyalty(locale);
    return { status: "done" };
  } catch (error) {
    return outcomeOf("loyalty.delete_tier", { propertyId, tierId }, error);
  }
}

const ENTRY_KINDS: readonly EntryKind[] = ["earn", "redeem", "adjust"];

/**
 * An earn or a redemption is typed as a positive number of points and takes its
 * sign from the kind; an adjustment is typed signed. The key is made by the
 * form when it opens, so a second press of the same button is the same entry.
 */
export async function recordPointsAction(
  locale: string,
  propertyId: string,
  input: {
    guestId: string;
    entryKind: EntryKind;
    points: number;
    reason: string;
    idempotencyKey: string;
  },
): Promise<CommandOutcome> {
  const actor = await commandActor(
    locale,
    "loyalty.manage",
    propertyId,
    input.guestId,
  );
  if (!actor) return REFUSED;
  const points = wholeNumber(input.points);
  if (points === null || points === 0) return INVALID("points");
  if (!ENTRY_KINDS.includes(input.entryKind)) return INVALID("entryKind");
  if (input.entryKind !== "adjust" && points < 0) return INVALID("points");
  try {
    await getComposition().loyalty.recordPoints(actor.userId, {
      guestId: input.guestId,
      propertyId,
      entryKind: input.entryKind,
      pointsDelta: input.entryKind === "redeem" ? -points : points,
      reason: input.reason,
      idempotencyKey: input.idempotencyKey,
    });
    revalidateLoyalty(locale);
    return { status: "done" };
  } catch (error) {
    return outcomeOf(
      "loyalty.record_points",
      { propertyId, entryKind: input.entryKind },
      error,
    );
  }
}

export async function saveOfferAction(
  locale: string,
  propertyId: string,
  input: {
    code: string;
    titleTr: string | null;
    titleEn: string | null;
    titleAr: string | null;
    descriptionTr: string | null;
    descriptionEn: string | null;
    descriptionAr: string | null;
    priceMinor: number;
    currency: string;
    category: OfferCategory;
    isActive: boolean;
  },
): Promise<CommandOutcome> {
  const actor = await commandActor(locale, "loyalty.manage", propertyId);
  if (!actor) return REFUSED;
  const priceMinor = wholeNumber(input.priceMinor);
  if (priceMinor === null) return INVALID("priceMinor");
  if (!OFFER_CATEGORIES.includes(input.category)) return INVALID("category");
  try {
    await getComposition().loyalty.saveOffer(actor.userId, {
      propertyId,
      code: input.code,
      titleTr: textOrNull(input.titleTr),
      titleEn: textOrNull(input.titleEn),
      titleAr: textOrNull(input.titleAr),
      descriptionTr: textOrNull(input.descriptionTr),
      descriptionEn: textOrNull(input.descriptionEn),
      descriptionAr: textOrNull(input.descriptionAr),
      priceMinor,
      currency: input.currency,
      category: input.category,
      isActive: input.isActive === true,
    });
    revalidateLoyalty(locale);
    return { status: "done" };
  } catch (error) {
    return outcomeOf("loyalty.save_offer", { propertyId }, error);
  }
}

const DECISIONS: readonly OrderDecision[] = [
  "approved",
  "fulfilled",
  "declined",
];

export async function decideOrderAction(
  locale: string,
  propertyId: string,
  orderId: string,
  decision: OrderDecision,
): Promise<CommandOutcome> {
  const actor = await commandActor(
    locale,
    "loyalty.manage",
    propertyId,
    orderId,
  );
  if (!actor) return REFUSED;
  if (!DECISIONS.includes(decision) || !isUuid(orderId)) {
    return INVALID("decision");
  }
  try {
    await getComposition().loyalty.decideOrder(actor.userId, orderId, decision);
    revalidateLoyalty(locale);
    return { status: "done" };
  } catch (error) {
    return outcomeOf("loyalty.decide_order", { propertyId, decision }, error);
  }
}
