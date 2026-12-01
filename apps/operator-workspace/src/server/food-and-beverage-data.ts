import "server-only";
import { FNB_TABS, type FnbTab } from "../features/food-and-beverage/tabs";
import { calendarDay } from "@ranza/i18n";
import type {
  InHouseStay,
  KitchenTicket,
  MealPlanRow,
  MenuItemRow,
  OpenFolio,
  OrderDetail,
  OrderRow,
  OutletRow,
  StayMealPlanRow,
  TaxRuleChoice,
} from "@ranza/food-and-beverage";
import { getComposition } from "./composition";
import {
  currentViewer,
  entitledProperties,
  permittedProperties,
} from "./viewer";

/**
 * What the food and beverage screen reads for one Property (ADR 0077).
 *
 * The viewer's id goes to the database with every read and the policies decide
 * what comes back; what the viewer may *do* decides the buttons, and the
 * database decides again at every write. Only the open tab's heavy reads run,
 * so changing tab is one read of what is shown and not four.
 */

const FOOD_AND_BEVERAGE = {
  moduleKey: "food_and_beverage",
  capabilityKey: "food_and_beverage",
};

export interface FnbAbilities {
  view: boolean;
  takeOrders: boolean;
  kitchen: boolean;
  manage: boolean;
  voidOrDiscount: boolean;
}

export interface FnbQuery {
  tab: FnbTab | null;
  orderId: string | null;
  outletId: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuidOrNull = (value: string | undefined): string | null =>
  value !== undefined && UUID.test(value) ? value : null;

/** The address, read defensively: a value that is not one of ours means "no choice". */
export function readFnbQuery(search: {
  tab?: string;
  order?: string;
  outlet?: string;
}): FnbQuery {
  return {
    tab: FNB_TABS.find((candidate) => candidate === search.tab) ?? null,
    orderId: uuidOrNull(search.order),
    outletId: uuidOrNull(search.outlet),
  };
}

export interface StockChoice {
  id: string;
  name: string;
  uom: string;
}

export interface FnbViewData {
  organizationId: string;
  propertyId: string;
  propertyName: string;
  today: string;
  timeZone: string;
  currency: string;
  can: FnbAbilities;
  tab: FnbTab;
  outlets: readonly OutletRow[];
  /** The outlet the menu tab shows: the address's, else the first. */
  selectedOutletId: string | null;
  menu: readonly MenuItemRow[];
  orders: readonly OrderRow[];
  order: OrderDetail | null;
  folios: readonly OpenFolio[];
  stays: readonly InHouseStay[];
  tickets: readonly KitchenTicket[];
  mealPlans: readonly MealPlanRow[];
  stayPlans: readonly StayMealPlanRow[];
  taxRules: readonly TaxRuleChoice[];
  stockItems: readonly StockChoice[];
  stockLocations: readonly { id: string; name: string }[];
}

/** Where a role opens: the work it is there for. */
function openingTab(can: FnbAbilities): FnbTab {
  if (can.takeOrders || can.voidOrDiscount) return "pos";
  if (can.kitchen) return "kitchen";
  if (can.manage) return "menu";
  return "pos";
}

export async function foodAndBeverageViewData(
  propertyId: string,
  query: FnbQuery,
): Promise<FnbViewData | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  const entitled = await entitledProperties({
    moduleKey: FOOD_AND_BEVERAGE.moduleKey,
    capabilityKey: FOOD_AND_BEVERAGE.capabilityKey,
  });
  const property = entitled.find((one) => one.propertyId === propertyId);
  if (!property) return null;

  const held = await Promise.all(
    (
      [
        "fnb.view",
        "fnb.take_orders",
        "fnb.kitchen",
        "fnb.manage",
        "fnb.void_or_discount",
      ] as const
    ).map(async (permission) =>
      (
        await permittedProperties(
          permission,
          FOOD_AND_BEVERAGE.moduleKey,
          FOOD_AND_BEVERAGE.capabilityKey,
        )
      ).some((one) => one.propertyId === propertyId),
    ),
  );
  const [view, takeOrders, kitchen, manage, voidOrDiscount] = held as [
    boolean,
    boolean,
    boolean,
    boolean,
    boolean,
  ];
  if (!(view || takeOrders || kitchen || manage || voidOrDiscount)) return null;
  const can: FnbAbilities = {
    view,
    takeOrders,
    kitchen,
    manage,
    voidOrDiscount,
  };

  const tab = query.tab ?? openingTab(can);
  const fnb = getComposition().foodAndBeverage;
  const inventory = getComposition().inventory;
  const { userId } = viewer;
  const { organizationId } = property;

  const [outlets, currency, mealPlans] = await Promise.all([
    fnb.outlets(userId, propertyId),
    fnb.propertyCurrency(userId, propertyId),
    fnb.mealPlans(userId, propertyId),
  ]);

  const activeOutlets = outlets.filter((outlet) => outlet.isActive);
  const selectedOutletId =
    outlets.find((outlet) => outlet.id === query.outletId)?.id ??
    outlets[0]?.id ??
    null;
  const menuOutlets =
    tab === "menu"
      ? outlets.filter((outlet) => outlet.id === selectedOutletId)
      : tab === "pos"
        ? activeOutlets
        : [];

  const [
    menuParts,
    orders,
    order,
    stays,
    tickets,
    stayPlans,
    taxRules,
    stockItems,
    stockLocations,
  ] = await Promise.all([
    Promise.all(menuOutlets.map((outlet) => fnb.menu(userId, outlet.id))),
    tab === "pos"
      ? fnb.orders(userId, { propertyId, take: 60 })
      : Promise.resolve([] as OrderRow[]),
    tab === "pos" && query.orderId
      ? fnb.order(userId, query.orderId)
      : Promise.resolve(null),
    tab === "pos" || tab === "plans"
      ? fnb.inHouseStays(userId, propertyId)
      : Promise.resolve([] as InHouseStay[]),
    tab === "kitchen"
      ? fnb.kitchenBoard(userId, propertyId)
      : Promise.resolve([] as KitchenTicket[]),
    tab === "plans"
      ? fnb.stayMealPlans(userId, propertyId)
      : Promise.resolve([] as StayMealPlanRow[]),
    tab === "menu" && manage
      ? fnb.taxRules(userId, propertyId)
      : Promise.resolve([] as TaxRuleChoice[]),
    tab === "menu" && manage
      ? inventory.listItems(userId, organizationId, false)
      : Promise.resolve([]),
    tab === "menu" && manage
      ? inventory.listLocations(userId, { organizationId, propertyId }, false)
      : Promise.resolve([]),
  ]);

  const selected = order && order.outletId ? order : null;
  const folios =
    selected?.stayId &&
    selected.status !== "settled" &&
    selected.status !== "voided"
      ? await fnb.openFolios(userId, selected.stayId)
      : [];

  return {
    organizationId,
    propertyId,
    propertyName: property.propertyName,
    today: calendarDay(property.timezone),
    timeZone: property.timezone,
    currency: currency ?? outlets[0]?.currency ?? "TRY",
    can,
    tab,
    outlets,
    selectedOutletId,
    menu: menuParts.flat(),
    orders,
    order: selected,
    folios,
    stays,
    tickets,
    mealPlans,
    stayPlans,
    taxRules,
    stockItems: stockItems.map((item) => ({
      id: item.id,
      name: item.name,
      uom: item.uom,
    })),
    stockLocations: stockLocations.map((location) => ({
      id: location.id,
      name: location.name,
    })),
  };
}
