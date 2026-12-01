import { withOrganizationContext } from "@ranza/db";
import {
  KITCHEN_STATIONS,
  type KitchenStation,
  MEAL_PLAN_TYPES,
  MENU_CATEGORIES,
  type MealPlanRow,
  type MealPlanType,
  type MenuCategory,
  type MenuItemRow,
  OUTLET_TYPES,
  type OutletRow,
  type OutletType,
  type StayMealPlanRow,
  type TaxRuleChoice,
} from "./contracts";
import { FoodAndBeverageInputError } from "./errors";
import type { FoodAndBeverageDeps, FoodAndBeverageTransaction } from "./ports";
import { refusal } from "./refusals";
import { present } from "./rows";

const day = (value: Date): string => value.toISOString().slice(0, 10);

function member<T extends string>(
  options: readonly T[],
  value: string,
  field: "value",
): T {
  if (!(options as readonly string[]).includes(value)) {
    throw new FoodAndBeverageInputError(field);
  }
  return value as T;
}

/**
 * Outlets, menus, recipes and meal plans: what a Property sells and what each
 * sale draws from stock. Every write is one `app.fnb_*` command that asks the
 * five gates and `fnb.manage`; every read is the table under its policy.
 */
export function createConfiguration(deps: FoodAndBeverageDeps) {
  async function command<T>(
    userId: string,
    run: (tx: FoodAndBeverageTransaction) => Promise<T>,
  ): Promise<T> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      try {
        return await run(tx);
      } catch (error: unknown) {
        throw refusal(error);
      }
    });
  }

  async function outlets(
    userId: string,
    propertyId: string,
  ): Promise<OutletRow[]> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const rows = await tx.fnb_outlets.findMany({
        where: { property_id: propertyId },
        orderBy: [{ is_active: "desc" }, { name: "asc" }],
      });
      return rows.map((row) => ({
        id: row.id,
        propertyId: row.property_id,
        code: row.code,
        name: row.name,
        type: row.outlet_type as OutletType,
        currency: row.currency,
        stockLocationId: row.inventory_location_id,
        isActive: row.is_active,
      }));
    });
  }

  async function createOutlet(
    userId: string,
    input: {
      propertyId: string;
      code: string;
      name: string;
      type: string;
      stockLocationId?: string | null;
    },
  ): Promise<string> {
    const type = member(OUTLET_TYPES, input.type, "value");
    return command(userId, async (tx) => {
      const [row] = await tx.$queryRaw<{ id: string }[]>`
        select app.fnb_create_outlet(
          ${input.propertyId}::uuid, ${input.code}, ${input.name}, ${type},
          ${input.stockLocationId ?? null}::uuid) as id`;
      return present(row).id;
    });
  }

  async function updateOutlet(
    userId: string,
    input: {
      outletId: string;
      name?: string;
      stockLocationId?: string | null;
      isActive?: boolean;
    },
  ): Promise<void> {
    const clearLocation = input.stockLocationId === null;
    await command(userId, async (tx) => {
      await tx.$executeRaw`
        select app.fnb_update_outlet(
          ${input.outletId}::uuid, ${input.name ?? null},
          ${input.stockLocationId ?? null}::uuid, ${clearLocation},
          ${input.isActive ?? null}::boolean)`;
    });
  }

  async function menu(
    userId: string,
    outletId: string,
  ): Promise<MenuItemRow[]> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const [items, modifiers, recipes] = await Promise.all([
        tx.fnb_menu_items.findMany({
          where: { outlet_id: outletId },
          orderBy: [{ category: "asc" }, { name: "asc" }],
        }),
        tx.fnb_menu_modifiers.findMany({
          where: { fnb_menu_items: { outlet_id: outletId } },
          orderBy: { name: "asc" },
        }),
        tx.fnb_recipes.findMany({
          where: { fnb_menu_items: { outlet_id: outletId } },
        }),
      ]);
      return items.map((item) => ({
        id: item.id,
        outletId: item.outlet_id,
        sku: item.sku,
        name: item.name,
        category: item.category as MenuCategory,
        unitPriceMinor: Number(item.unit_price_minor),
        taxRuleId: item.tax_rule_id,
        taxRateBps: item.tax_bps,
        taxInclusive: item.tax_inclusive,
        station: item.kitchen_station as KitchenStation,
        isAvailable: item.is_available,
        modifiers: modifiers
          .filter((modifier) => modifier.menu_item_id === item.id)
          .map((modifier) => ({
            id: modifier.id,
            name: modifier.name,
            priceDeltaMinor: Number(modifier.price_delta_minor),
            isActive: modifier.is_active,
          })),
        recipe: recipes
          .filter((recipe) => recipe.menu_item_id === item.id)
          .map((recipe) => ({
            id: recipe.id,
            inventoryItemId: recipe.inventory_item_id,
            quantityMilli: Number(recipe.qty_milli),
          })),
      }));
    });
  }

  async function createMenuItem(
    userId: string,
    input: {
      outletId: string;
      sku: string;
      name: string;
      category: string;
      priceMinor: number;
      taxRuleId?: string | null;
      taxRateBps?: number;
      taxInclusive?: boolean;
      station?: string;
    },
  ): Promise<string> {
    const category = member(MENU_CATEGORIES, input.category, "value");
    const station = member(KITCHEN_STATIONS, input.station ?? "none", "value");
    if (!Number.isSafeInteger(input.priceMinor)) {
      throw new FoodAndBeverageInputError("amount");
    }
    return command(userId, async (tx) => {
      const [row] = await tx.$queryRaw<{ id: string }[]>`
        select app.fnb_create_menu_item(
          ${input.outletId}::uuid, ${input.sku}, ${input.name}, ${category},
          ${input.priceMinor}::bigint, ${input.taxRuleId ?? null}::uuid,
          ${input.taxRateBps ?? 0}::integer, ${input.taxInclusive ?? true}::boolean,
          ${station}) as id`;
      return present(row).id;
    });
  }

  async function updateMenuItem(
    userId: string,
    input: {
      itemId: string;
      name?: string;
      category?: string;
      priceMinor?: number;
      station?: string;
      isAvailable?: boolean;
      taxRuleId?: string | null;
      taxRateBps?: number;
      taxInclusive?: boolean;
    },
  ): Promise<void> {
    const category =
      input.category === undefined
        ? null
        : member(MENU_CATEGORIES, input.category, "value");
    const station =
      input.station === undefined
        ? null
        : member(KITCHEN_STATIONS, input.station, "value");
    if (
      input.priceMinor !== undefined &&
      !Number.isSafeInteger(input.priceMinor)
    ) {
      throw new FoodAndBeverageInputError("amount");
    }
    const clearRule = input.taxRuleId === null;
    await command(userId, async (tx) => {
      await tx.$executeRaw`
        select app.fnb_update_menu_item(
          ${input.itemId}::uuid, ${input.name ?? null}, ${category},
          ${input.priceMinor ?? null}::bigint, ${station},
          ${input.isAvailable ?? null}::boolean, ${input.taxRuleId ?? null}::uuid,
          ${clearRule}::boolean, ${input.taxRateBps ?? null}::integer,
          ${input.taxInclusive ?? null}::boolean)`;
    });
  }

  async function createModifier(
    userId: string,
    input: { itemId: string; name: string; priceDeltaMinor: number },
  ): Promise<string> {
    if (!Number.isSafeInteger(input.priceDeltaMinor)) {
      throw new FoodAndBeverageInputError("amount");
    }
    return command(userId, async (tx) => {
      const [row] = await tx.$queryRaw<{ id: string }[]>`
        select app.fnb_create_modifier(
          ${input.itemId}::uuid, ${input.name}, ${input.priceDeltaMinor}::bigint) as id`;
      return present(row).id;
    });
  }

  async function updateModifier(
    userId: string,
    input: {
      modifierId: string;
      name?: string;
      priceDeltaMinor?: number;
      isActive?: boolean;
    },
  ): Promise<void> {
    await command(userId, async (tx) => {
      await tx.$executeRaw`
        select app.fnb_update_modifier(
          ${input.modifierId}::uuid, ${input.name ?? null},
          ${input.priceDeltaMinor ?? null}::bigint, ${input.isActive ?? null}::boolean)`;
    });
  }

  async function setRecipeLine(
    userId: string,
    input: { itemId: string; inventoryItemId: string; quantityMilli: number },
  ): Promise<string> {
    if (!Number.isSafeInteger(input.quantityMilli) || input.quantityMilli < 1) {
      throw new FoodAndBeverageInputError("stock");
    }
    return command(userId, async (tx) => {
      const [row] = await tx.$queryRaw<{ id: string }[]>`
        select app.fnb_set_recipe_line(
          ${input.itemId}::uuid, ${input.inventoryItemId}::uuid,
          ${input.quantityMilli}::bigint) as id`;
      return present(row).id;
    });
  }

  async function removeRecipeLine(
    userId: string,
    recipeId: string,
  ): Promise<void> {
    await command(userId, async (tx) => {
      await tx.$executeRaw`select app.fnb_remove_recipe_line(${recipeId}::uuid)`;
    });
  }

  async function mealPlans(
    userId: string,
    propertyId: string,
  ): Promise<MealPlanRow[]> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const rows = await tx.fnb_meal_plans.findMany({
        where: { property_id: propertyId },
        orderBy: [{ is_active: "desc" }, { name: "asc" }],
      });
      return rows.map((row) => ({
        id: row.id,
        propertyId: row.property_id,
        code: row.code,
        name: row.name,
        type: row.plan_type as MealPlanType,
        includesBreakfast: row.includes_breakfast,
        includesLunch: row.includes_lunch,
        includesDinner: row.includes_dinner,
        dailyRateMinor: Number(row.daily_rate_minor),
        isActive: row.is_active,
      }));
    });
  }

  async function createMealPlan(
    userId: string,
    input: {
      propertyId: string;
      code: string;
      name: string;
      type: string;
      includesBreakfast: boolean;
      includesLunch: boolean;
      includesDinner: boolean;
      dailyRateMinor: number;
    },
  ): Promise<string> {
    const type = member(MEAL_PLAN_TYPES, input.type, "value");
    if (!Number.isSafeInteger(input.dailyRateMinor)) {
      throw new FoodAndBeverageInputError("amount");
    }
    return command(userId, async (tx) => {
      const [row] = await tx.$queryRaw<{ id: string }[]>`
        select app.fnb_create_meal_plan(
          ${input.propertyId}::uuid, ${input.code}, ${input.name}, ${type},
          ${input.includesBreakfast}::boolean, ${input.includesLunch}::boolean,
          ${input.includesDinner}::boolean, ${input.dailyRateMinor}::bigint) as id`;
      return present(row).id;
    });
  }

  async function updateMealPlan(
    userId: string,
    input: {
      planId: string;
      name?: string;
      dailyRateMinor?: number;
      isActive?: boolean;
    },
  ): Promise<void> {
    await command(userId, async (tx) => {
      await tx.$executeRaw`
        select app.fnb_update_meal_plan(
          ${input.planId}::uuid, ${input.name ?? null},
          ${input.dailyRateMinor ?? null}::bigint, ${input.isActive ?? null}::boolean)`;
    });
  }

  async function stayMealPlans(
    userId: string,
    propertyId: string,
  ): Promise<StayMealPlanRow[]> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const rows = await tx.fnb_stay_meal_plans.findMany({
        where: { property_id: propertyId, ended_at: null },
        include: { fnb_meal_plans: { select: { name: true } } },
        orderBy: { starts_on: "desc" },
      });
      return rows.map((row) => ({
        id: row.id,
        stayId: row.stay_id,
        mealPlanId: row.meal_plan_id,
        planName: row.fnb_meal_plans.name,
        startsOn: day(row.starts_on),
        endsOn: day(row.ends_on),
        endedAt: row.ended_at?.toISOString() ?? null,
      }));
    });
  }

  async function assignStayMealPlan(
    userId: string,
    input: { stayId: string; planId: string; from: string; to: string },
  ): Promise<string> {
    return command(userId, async (tx) => {
      const [row] = await tx.$queryRaw<{ id: string }[]>`
        select app.fnb_assign_stay_meal_plan(
          ${input.stayId}::uuid, ${input.planId}::uuid,
          ${input.from}::date, ${input.to}::date) as id`;
      return present(row).id;
    });
  }

  async function endStayMealPlan(
    userId: string,
    input: { assignmentId: string; reason: string },
  ): Promise<void> {
    await command(userId, async (tx) => {
      await tx.$executeRaw`
        select app.fnb_end_stay_meal_plan(${input.assignmentId}::uuid, ${input.reason})`;
    });
  }

  /** The tax rules a menu item may name at a Property: active, and not for room nights alone. */
  async function taxRules(
    userId: string,
    propertyId: string,
  ): Promise<TaxRuleChoice[]> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const rows = await tx.propertyTaxRule.findMany({
        where: {
          propertyId,
          isActive: true,
          appliesToCategory: { in: ["all", "incidental"] },
        },
        orderBy: { code: "asc" },
      });
      return rows.map((row) => ({
        id: row.id,
        code: row.code,
        name: row.name,
        rateBps: row.rateBps,
        inclusive: row.isInclusive,
      }));
    });
  }

  /** The currency a Property sells in: what a new outlet will take and a price is typed in. */
  async function propertyCurrency(
    userId: string,
    propertyId: string,
  ): Promise<string | null> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const row = await tx.property.findFirst({
        where: { id: propertyId },
        select: { currency: true },
      });
      return row?.currency ?? null;
    });
  }

  return {
    propertyCurrency,
    taxRules,
    outlets,
    createOutlet,
    updateOutlet,
    menu,
    createMenuItem,
    updateMenuItem,
    createModifier,
    updateModifier,
    setRecipeLine,
    removeRecipeLine,
    mealPlans,
    createMealPlan,
    updateMealPlan,
    stayMealPlans,
    assignStayMealPlan,
    endStayMealPlan,
  };
}
