import type {
  KitchenStation,
  Meal,
  MealPlanType,
  MenuCategory,
  OutletType,
  ServiceContext,
} from "@ranza/food-and-beverage";

/**
 * The choices a person picks from, in the order they are listed.
 *
 * Here and not imported from the module because a client file may take types
 * from a package but no values (the funnel rule in `.dependency-cruiser.cjs`).
 * Typed against the module's own unions, so a name that is not one is a type
 * error, and `tests/unit/food-and-beverage.test.ts` proves each list is the
 * module's list, so a choice the module adds cannot be left off a screen.
 */
export const OUTLET_TYPES: readonly OutletType[] = [
  "restaurant",
  "bar",
  "cafe",
  "room_service",
  "minibar",
  "dining_hall",
];

export const MENU_CATEGORIES: readonly MenuCategory[] = [
  "starter",
  "main",
  "dessert",
  "beverage",
  "alcohol",
  "breakfast",
  "snack",
  "minibar",
  "meal_plan",
];

export const KITCHEN_STATIONS: readonly KitchenStation[] = [
  "hot",
  "cold",
  "bar",
  "pastry",
  "none",
];

export const SERVICE_CONTEXTS: readonly ServiceContext[] = [
  "table",
  "room_service",
  "minibar",
  "takeaway",
  "meal_plan",
];

export const MEALS: readonly Meal[] = ["breakfast", "lunch", "dinner"];

export const MEAL_PLAN_TYPES: readonly MealPlanType[] = [
  "bb",
  "hb",
  "fb",
  "all_inclusive",
  "dorm_board",
];
