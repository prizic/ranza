"use server";

import { revalidatePath } from "next/cache";
import { isSupportedLocale } from "@ranza/i18n";
import {
  FoodAndBeverageInputError,
  FoodAndBeverageRefusedError,
  type FoodAndBeverageField,
  type FoodAndBeverageRefusalReason,
  type KotAdvance,
} from "@ranza/food-and-beverage";
import { toMilli } from "../lib/quantity";
import { toMinorUnits } from "../lib/amount";
import { getComposition } from "./composition";
import { telemetry } from "./telemetry";
import { currentViewer, entitledProperties } from "./viewer";

/**
 * Working food and beverage from the Workspace (ADR 0077).
 *
 * Every command goes through the composition root under the acting user's
 * context (ADR 0007), and the database functions decide whether it lands, so
 * nothing here checks a permission. An outcome carries no English: the
 * component chooses the copy from `status`, `reason` and `field`.
 */

export type FnbOutcome =
  | { status: "done"; id?: string }
  | { status: "invalid"; field: FoodAndBeverageField | "request" }
  | { status: "refused"; reason: FoodAndBeverageRefusalReason }
  /** Something the module did not expect; it has been reported. */
  | { status: "error" };

type Failed = Exclude<FnbOutcome, { status: "done" }>;

const FOOD_AND_BEVERAGE = {
  moduleKey: "food_and_beverage",
  capabilityKey: "food_and_beverage",
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const KEY = /^[A-Za-z0-9:_-]{8,120}$/;

function named(error: unknown, name: string): error is Error {
  return error instanceof Error && error.name === name;
}

/**
 * What a failed command becomes. A refusal or a bad input is an answer; any
 * other failure is a defect or an outage, so it is shown as a plain error and
 * recorded: the screen says "try again", and this is the only place anybody
 * learns it happened. The record carries the kind and the operation, never the
 * message, which a database error fills with the failing row.
 */
function outcomeOf(command: string, error: unknown): Failed {
  if (
    error instanceof FoodAndBeverageInputError ||
    named(error, "FoodAndBeverageInputError")
  ) {
    return {
      status: "invalid",
      field: (error as Error & { field: FoodAndBeverageField }).field,
    };
  }
  if (
    error instanceof FoodAndBeverageRefusedError ||
    named(error, "FoodAndBeverageRefusedError")
  ) {
    const reason = (error as Error & { reason: FoodAndBeverageRefusalReason })
      .reason;
    telemetry().logger.info("food_and_beverage.command_refused", {
      operation: command,
      meta: { reason },
    });
    return { status: "refused", reason };
  }
  telemetry().logger.error("food_and_beverage.command_failed", {
    operation: command,
    meta: { errorName: error instanceof Error ? error.name : typeof error },
  });
  return { status: "error" };
}

interface Scope {
  userId: string;
  organizationId: string;
  currency: string;
}

const invalid = (field: FoodAndBeverageField | "request"): Failed => ({
  status: "invalid",
  field,
});

/** Runs one command for the signed-in viewer after the locale and the ids it carries are checked. */
async function run(
  command: string,
  locale: string,
  propertyId: string,
  ids: readonly (string | null | undefined)[],
  work: (scope: Scope) => Promise<string> | Promise<void>,
): Promise<FnbOutcome> {
  if (
    !isSupportedLocale(locale) ||
    !UUID.test(propertyId) ||
    !ids.every((id) => id == null || UUID.test(id))
  ) {
    return invalid("request");
  }
  const viewer = await currentViewer();
  if (!viewer) return { status: "refused", reason: "not_permitted" };
  const entitled = await entitledProperties(FOOD_AND_BEVERAGE);
  const property = entitled.find((one) => one.propertyId === propertyId);
  if (!property) return { status: "refused", reason: "not_permitted" };

  try {
    const currency =
      (await getComposition().foodAndBeverage.propertyCurrency(
        viewer.userId,
        propertyId,
      )) ?? "TRY";
    const id = await work({
      userId: viewer.userId,
      organizationId: property.organizationId,
      currency,
    });
    revalidatePath(`/${locale}/food-and-beverage`);
    return typeof id === "string" ? { status: "done", id } : { status: "done" };
  } catch (error: unknown) {
    const outcome = outcomeOf(command, error);
    // A refusal usually means the page is older than the truth: the next read
    // shows what is true now.
    if (outcome.status !== "invalid") {
      revalidatePath(`/${locale}/food-and-beverage`);
    }
    return outcome;
  }
}

const fnb = () => getComposition().foodAndBeverage;

/** A typed amount in the Property's currency, or the refusal to say it is not one. */
function minor(typed: string, currency: string, locale: string): number {
  const value = toMinorUnits(typed, currency, locale);
  if (value === null) throw new FoodAndBeverageInputError("amount");
  return value;
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

export async function openOrderAction(
  locale: string,
  propertyId: string,
  data: {
    outletId: string;
    context: string;
    label: string;
    stayId: string | null;
    meal: string | null;
    idempotencyKey: string;
  },
): Promise<FnbOutcome> {
  if (!KEY.test(data.idempotencyKey)) return invalid("request");
  return run(
    "open_order",
    locale,
    propertyId,
    [data.outletId, data.stayId],
    ({ userId }) =>
      fnb().openOrder(userId, {
        outletId: data.outletId,
        context: data.context,
        label: data.label.trim() === "" ? null : data.label,
        stayId: data.stayId,
        meal: data.meal,
        idempotencyKey: data.idempotencyKey,
      }),
  );
}

export async function addLineAction(
  locale: string,
  propertyId: string,
  data: {
    orderId: string;
    menuItemId: string;
    portions: number;
    modifierIds: readonly string[];
    notes: string;
  },
): Promise<FnbOutcome> {
  return run(
    "add_line",
    locale,
    propertyId,
    [data.orderId, data.menuItemId, ...data.modifierIds],
    ({ userId }) =>
      fnb().addLine(userId, {
        orderId: data.orderId,
        menuItemId: data.menuItemId,
        portions: data.portions,
        modifierIds: data.modifierIds,
        notes: data.notes.trim() === "" ? null : data.notes,
      }),
  );
}

export async function fireOrderAction(
  locale: string,
  propertyId: string,
  orderId: string,
): Promise<FnbOutcome> {
  return run(
    "fire_order",
    locale,
    propertyId,
    [orderId],
    async ({ userId }) => {
      await fnb().fireOrder(userId, orderId);
    },
  );
}

export async function advanceTicketAction(
  locale: string,
  propertyId: string,
  data: { lineId: string; to: KotAdvance },
): Promise<FnbOutcome> {
  return run(
    "advance_ticket",
    locale,
    propertyId,
    [data.lineId],
    ({ userId }) => fnb().advanceTicket(userId, data),
  );
}

export async function voidLineAction(
  locale: string,
  propertyId: string,
  data: { lineId: string; reason: string },
): Promise<FnbOutcome> {
  return run("void_line", locale, propertyId, [data.lineId], ({ userId }) =>
    fnb().voidLine(userId, data),
  );
}

export async function voidOrderAction(
  locale: string,
  propertyId: string,
  data: { orderId: string; reason: string },
): Promise<FnbOutcome> {
  return run("void_order", locale, propertyId, [data.orderId], ({ userId }) =>
    fnb().voidOrder(userId, data),
  );
}

export async function applyDiscountAction(
  locale: string,
  propertyId: string,
  data: { orderId: string; amount: string; reason: string },
): Promise<FnbOutcome> {
  return run(
    "apply_discount",
    locale,
    propertyId,
    [data.orderId],
    ({ userId, currency }) =>
      fnb().applyDiscount(userId, {
        orderId: data.orderId,
        amountMinor:
          data.amount.trim() === "" ? 0 : minor(data.amount, currency, locale),
        reason: data.reason,
      }),
  );
}

export async function settleOrderAction(
  locale: string,
  propertyId: string,
  data: {
    orderId: string;
    method: string;
    folioId: string | null;
    idempotencyKey: string;
  },
): Promise<FnbOutcome> {
  if (!KEY.test(data.idempotencyKey)) return invalid("request");
  return run(
    "settle_order",
    locale,
    propertyId,
    [data.orderId, data.folioId],
    ({ userId }) => fnb().settleOrder(userId, data),
  );
}

// ---------------------------------------------------------------------------
// Outlets, menus and recipes
// ---------------------------------------------------------------------------

export async function createOutletAction(
  locale: string,
  propertyId: string,
  data: {
    code: string;
    name: string;
    type: string;
    stockLocationId: string | null;
  },
): Promise<FnbOutcome> {
  return run(
    "create_outlet",
    locale,
    propertyId,
    [data.stockLocationId],
    ({ userId }) => fnb().createOutlet(userId, { propertyId, ...data }),
  );
}

export async function updateOutletAction(
  locale: string,
  propertyId: string,
  data: {
    outletId: string;
    name?: string;
    stockLocationId?: string | null;
    isActive?: boolean;
  },
): Promise<FnbOutcome> {
  return run(
    "update_outlet",
    locale,
    propertyId,
    [data.outletId, data.stockLocationId],
    ({ userId }) => fnb().updateOutlet(userId, data),
  );
}

export async function createMenuItemAction(
  locale: string,
  propertyId: string,
  data: {
    outletId: string;
    sku: string;
    name: string;
    category: string;
    price: string;
    station: string;
    taxRuleId: string | null;
    taxRateBps: number;
    taxInclusive: boolean;
  },
): Promise<FnbOutcome> {
  return run(
    "create_menu_item",
    locale,
    propertyId,
    [data.outletId, data.taxRuleId],
    ({ userId, currency }) =>
      fnb().createMenuItem(userId, {
        outletId: data.outletId,
        sku: data.sku,
        name: data.name,
        category: data.category,
        priceMinor: minor(data.price, currency, locale),
        station: data.station,
        taxRuleId: data.taxRuleId,
        taxRateBps: data.taxRateBps,
        taxInclusive: data.taxInclusive,
      }),
  );
}

export async function updateMenuItemAction(
  locale: string,
  propertyId: string,
  data: {
    itemId: string;
    name?: string;
    category?: string;
    price?: string;
    station?: string;
    isAvailable?: boolean;
    taxRuleId?: string | null;
    taxRateBps?: number;
    taxInclusive?: boolean;
  },
): Promise<FnbOutcome> {
  return run(
    "update_menu_item",
    locale,
    propertyId,
    [data.itemId, data.taxRuleId],
    ({ userId, currency }) => {
      const { price, ...rest } = data;
      return fnb().updateMenuItem(userId, {
        ...rest,
        ...(price === undefined
          ? {}
          : { priceMinor: minor(price, currency, locale) }),
      });
    },
  );
}

export async function createModifierAction(
  locale: string,
  propertyId: string,
  data: { itemId: string; name: string; price: string },
): Promise<FnbOutcome> {
  return run(
    "create_modifier",
    locale,
    propertyId,
    [data.itemId],
    ({ userId, currency }) =>
      fnb().createModifier(userId, {
        itemId: data.itemId,
        name: data.name,
        priceDeltaMinor:
          data.price.trim() === "" ? 0 : minor(data.price, currency, locale),
      }),
  );
}

export async function updateModifierAction(
  locale: string,
  propertyId: string,
  data: { modifierId: string; isActive: boolean },
): Promise<FnbOutcome> {
  return run(
    "update_modifier",
    locale,
    propertyId,
    [data.modifierId],
    ({ userId }) => fnb().updateModifier(userId, data),
  );
}

export async function setRecipeLineAction(
  locale: string,
  propertyId: string,
  data: { itemId: string; inventoryItemId: string; quantity: string },
): Promise<FnbOutcome> {
  return run(
    "set_recipe_line",
    locale,
    propertyId,
    [data.itemId, data.inventoryItemId],
    ({ userId }) => {
      const quantityMilli = toMilli(data.quantity, locale);
      if (quantityMilli === null) throw new FoodAndBeverageInputError("stock");
      return fnb().setRecipeLine(userId, {
        itemId: data.itemId,
        inventoryItemId: data.inventoryItemId,
        quantityMilli,
      });
    },
  );
}

export async function removeRecipeLineAction(
  locale: string,
  propertyId: string,
  recipeId: string,
): Promise<FnbOutcome> {
  return run(
    "remove_recipe_line",
    locale,
    propertyId,
    [recipeId],
    ({ userId }) => fnb().removeRecipeLine(userId, recipeId),
  );
}

// ---------------------------------------------------------------------------
// Meal plans
// ---------------------------------------------------------------------------

export async function createMealPlanAction(
  locale: string,
  propertyId: string,
  data: {
    code: string;
    name: string;
    type: string;
    includesBreakfast: boolean;
    includesLunch: boolean;
    includesDinner: boolean;
    dailyRate: string;
  },
): Promise<FnbOutcome> {
  return run(
    "create_meal_plan",
    locale,
    propertyId,
    [],
    ({ userId, currency }) => {
      const { dailyRate, ...rest } = data;
      return fnb().createMealPlan(userId, {
        propertyId,
        ...rest,
        dailyRateMinor:
          dailyRate.trim() === "" ? 0 : minor(dailyRate, currency, locale),
      });
    },
  );
}

export async function updateMealPlanAction(
  locale: string,
  propertyId: string,
  data: { planId: string; isActive: boolean },
): Promise<FnbOutcome> {
  return run(
    "update_meal_plan",
    locale,
    propertyId,
    [data.planId],
    ({ userId }) => fnb().updateMealPlan(userId, data),
  );
}

export async function assignStayMealPlanAction(
  locale: string,
  propertyId: string,
  data: { stayId: string; planId: string; from: string; to: string },
): Promise<FnbOutcome> {
  if (!DAY.test(data.from) || !DAY.test(data.to)) return invalid("dates");
  return run(
    "assign_stay_meal_plan",
    locale,
    propertyId,
    [data.stayId, data.planId],
    ({ userId }) => fnb().assignStayMealPlan(userId, data),
  );
}

export async function endStayMealPlanAction(
  locale: string,
  propertyId: string,
  data: { assignmentId: string; reason: string },
): Promise<FnbOutcome> {
  return run(
    "end_stay_meal_plan",
    locale,
    propertyId,
    [data.assignmentId],
    ({ userId }) => fnb().endStayMealPlan(userId, data),
  );
}
