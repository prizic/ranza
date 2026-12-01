/** Money is a whole number of minor units; quantities of stock are thousandths of a unit. */

export const OUTLET_TYPES = [
  "restaurant",
  "bar",
  "cafe",
  "room_service",
  "minibar",
  "dining_hall",
] as const;
export type OutletType = (typeof OUTLET_TYPES)[number];

export const MENU_CATEGORIES = [
  "starter",
  "main",
  "dessert",
  "beverage",
  "alcohol",
  "breakfast",
  "snack",
  "minibar",
  "meal_plan",
] as const;
export type MenuCategory = (typeof MENU_CATEGORIES)[number];

export const KITCHEN_STATIONS = [
  "hot",
  "cold",
  "bar",
  "pastry",
  "none",
] as const;
export type KitchenStation = (typeof KITCHEN_STATIONS)[number];

export const SERVICE_CONTEXTS = [
  "table",
  "room_service",
  "minibar",
  "takeaway",
  "meal_plan",
] as const;
export type ServiceContext = (typeof SERVICE_CONTEXTS)[number];

export const MEALS = ["breakfast", "lunch", "dinner"] as const;
export type Meal = (typeof MEALS)[number];

export const MEAL_PLAN_TYPES = [
  "bb",
  "hb",
  "fb",
  "all_inclusive",
  "dorm_board",
] as const;
export type MealPlanType = (typeof MEAL_PLAN_TYPES)[number];

export const ORDER_STATUSES = [
  "open",
  "sent_to_kitchen",
  "preparing",
  "ready",
  "served",
  "settled",
  "voided",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const KOT_STATUSES = [
  "pending",
  "fired",
  "preparing",
  "ready",
  "served",
  "voided",
] as const;
export type KotStatus = (typeof KOT_STATUSES)[number];

/** The statuses a ticket can be moved to, in the only order it may move. */
export const KOT_ADVANCES = ["preparing", "ready", "served"] as const;
export type KotAdvance = (typeof KOT_ADVANCES)[number];

export const SETTLEMENT_METHODS = [
  "folio_charge",
  "cash",
  "card",
  "meal_plan_included",
] as const;
export type SettlementMethod = (typeof SETTLEMENT_METHODS)[number];

export interface OutletRow {
  id: string;
  propertyId: string;
  code: string;
  name: string;
  type: OutletType;
  currency: string;
  stockLocationId: string | null;
  isActive: boolean;
}

export interface ModifierRow {
  id: string;
  name: string;
  priceDeltaMinor: number;
  isActive: boolean;
}

export interface RecipeLineRow {
  id: string;
  inventoryItemId: string;
  quantityMilli: number;
}

export interface MenuItemRow {
  id: string;
  outletId: string;
  sku: string;
  name: string;
  category: MenuCategory;
  unitPriceMinor: number;
  taxRuleId: string | null;
  taxRateBps: number;
  taxInclusive: boolean;
  station: KitchenStation;
  isAvailable: boolean;
  modifiers: ModifierRow[];
  recipe: RecipeLineRow[];
}

export interface MealPlanRow {
  id: string;
  propertyId: string;
  code: string;
  name: string;
  type: MealPlanType;
  includesBreakfast: boolean;
  includesLunch: boolean;
  includesDinner: boolean;
  dailyRateMinor: number;
  isActive: boolean;
}

export interface StayMealPlanRow {
  id: string;
  stayId: string;
  mealPlanId: string;
  planName: string;
  startsOn: string;
  endsOn: string;
  endedAt: string | null;
}

export interface OrderLineRow {
  id: string;
  menuItemId: string;
  itemName: string;
  quantity: number;
  unitPriceMinor: number;
  modifiersDeltaMinor: number;
  modifierNames: string[];
  lineTotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  taxInclusive: boolean;
  station: KitchenStation;
  status: KotStatus;
  notes: string | null;
  voidReason: string | null;
  firedAt: string | null;
}

export interface OrderRow {
  id: string;
  outletId: string;
  outletName: string;
  number: string;
  context: ServiceContext;
  tableLabel: string | null;
  stayId: string | null;
  roomName: string | null;
  meal: Meal | null;
  status: OrderStatus;
  currency: string;
  subtotalMinor: number;
  discountMinor: number;
  discountReason: string | null;
  taxMinor: number;
  totalMinor: number;
  settlementMethod: SettlementMethod | null;
  voidReason: string | null;
  createdAt: string;
}

export interface OrderDetail extends OrderRow {
  folioId: string | null;
  lines: OrderLineRow[];
}

export interface KitchenTicket {
  lineId: string;
  orderId: string;
  orderNumber: string;
  outletName: string;
  context: ServiceContext;
  tableLabel: string | null;
  roomName: string | null;
  itemName: string;
  quantity: number;
  modifierNames: string[];
  notes: string | null;
  station: KitchenStation;
  status: "fired" | "preparing" | "ready";
  firedAt: string;
}

export interface InHouseStay {
  stayId: string;
  roomName: string;
}

export interface OpenFolio {
  id: string;
  label: string;
  currency: string;
  isPrimary: boolean;
}

export interface TaxRuleChoice {
  id: string;
  code: string;
  name: string;
  rateBps: number;
  inclusive: boolean;
}
