import { createConfiguration } from "./configuration";
import { createOrders } from "./orders";
import type { FoodAndBeverageDeps } from "./ports";

/**
 * Food and beverage (blueprint 5.6, ADR 0077): outlets, menus, recipes, meal
 * plans, orders, the kitchen board and settlement.
 *
 * Every command runs inside the acting user's request context (ADR 0007), and
 * the functions and policies behind it ask the five gates of blueprint 3.5, so
 * nothing here asks a permission of its own except to name a refusal's reason.
 */
export function createFoodAndBeverageModule(deps: FoodAndBeverageDeps) {
  return {
    ...createConfiguration(deps),
    ...createOrders(deps),
  };
}

export type FoodAndBeverageModule = ReturnType<
  typeof createFoodAndBeverageModule
>;
