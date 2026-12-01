import { withOrganizationContext } from "@ranza/db";
import {
  type InHouseStay,
  KOT_ADVANCES,
  type KitchenStation,
  type KitchenTicket,
  type KotAdvance,
  type KotStatus,
  MEALS,
  type Meal,
  type OpenFolio,
  type OrderDetail,
  type OrderLineRow,
  type OrderRow,
  type OrderStatus,
  SERVICE_CONTEXTS,
  SETTLEMENT_METHODS,
  type ServiceContext,
  type SettlementMethod,
} from "./contracts";
import { FoodAndBeverageInputError } from "./errors";
import type { FoodAndBeverageDeps, FoodAndBeverageTransaction } from "./ports";
import { refusal } from "./refusals";
import { present } from "./rows";

type OrderRecord = {
  id: string;
  outlet_id: string;
  order_number: string;
  service_context: string;
  table_label: string | null;
  stay_id: string | null;
  meal: string | null;
  status: string;
  currency: string;
  subtotal_minor: bigint;
  discount_minor: bigint;
  discount_reason: string | null;
  tax_minor: bigint;
  total_minor: bigint;
  settlement_method: string | null;
  void_reason: string | null;
  created_at: Date;
  fnb_outlets: { name: string };
  stays: { unit: { name: string } } | null;
};

const ORDER_INCLUDE = {
  fnb_outlets: { select: { name: true } },
  stays: { select: { unit: { select: { name: true } } } },
} as const;

function orderRow(row: OrderRecord): OrderRow {
  return {
    id: row.id,
    outletId: row.outlet_id,
    outletName: row.fnb_outlets.name,
    number: row.order_number,
    context: row.service_context as ServiceContext,
    tableLabel: row.table_label,
    stayId: row.stay_id,
    roomName: row.stays?.unit.name ?? null,
    meal: row.meal as Meal | null,
    status: row.status as OrderStatus,
    currency: row.currency,
    subtotalMinor: Number(row.subtotal_minor),
    discountMinor: Number(row.discount_minor),
    discountReason: row.discount_reason,
    taxMinor: Number(row.tax_minor),
    totalMinor: Number(row.total_minor),
    settlementMethod: row.settlement_method as SettlementMethod | null,
    voidReason: row.void_reason,
    createdAt: row.created_at.toISOString(),
  };
}

function modifierNames(json: unknown): string[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((entry) =>
    typeof entry === "object" && entry !== null && "name" in entry
      ? [String((entry as { name: unknown }).name)]
      : [],
  );
}

/**
 * Orders, the kitchen and settlement. Every write is one `app.fnb_*` command
 * that asks the five gates and the permission for that act, writes its own audit
 * record and publishes its event in the same transaction; this module only
 * names the arguments and turns the database's refusals into its own errors.
 */
export function createOrders(deps: FoodAndBeverageDeps) {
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

  async function orders(
    userId: string,
    input: { propertyId: string; live?: boolean; take?: number },
  ): Promise<OrderRow[]> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const rows = await tx.fnb_orders.findMany({
        where: {
          property_id: input.propertyId,
          ...(input.live === true
            ? { status: { notIn: ["settled", "voided"] } }
            : {}),
        },
        include: ORDER_INCLUDE,
        orderBy: { created_at: "desc" },
        take: Math.min(Math.max(input.take ?? 50, 1), 200),
      });
      return rows.map(orderRow);
    });
  }

  async function order(
    userId: string,
    orderId: string,
  ): Promise<OrderDetail | null> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const row = await tx.fnb_orders.findUnique({
        where: { id: orderId },
        include: {
          ...ORDER_INCLUDE,
          fnb_order_lines: { orderBy: { created_at: "asc" } },
        },
      });
      if (row === null) return null;
      const lines: OrderLineRow[] = row.fnb_order_lines.map((line) => ({
        id: line.id,
        menuItemId: line.menu_item_id,
        itemName: line.item_name,
        quantity: line.quantity,
        unitPriceMinor: Number(line.unit_price_minor),
        modifiersDeltaMinor: Number(line.modifiers_delta_minor),
        modifierNames: modifierNames(line.modifiers_json),
        lineTotalMinor: Number(line.line_total_minor),
        discountMinor: Number(line.discount_minor),
        taxMinor: Number(line.tax_minor),
        taxInclusive: line.tax_inclusive,
        station: line.kitchen_station as KitchenStation,
        status: line.kot_status as KotStatus,
        notes: line.notes,
        voidReason: line.void_reason,
        firedAt: line.fired_at?.toISOString() ?? null,
      }));
      return { ...orderRow(row), folioId: row.folio_id, lines };
    });
  }

  async function kitchenBoard(
    userId: string,
    propertyId: string,
  ): Promise<KitchenTicket[]> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const rows = await tx.fnb_order_lines.findMany({
        where: {
          property_id: propertyId,
          kot_status: { in: ["fired", "preparing", "ready"] },
        },
        include: { fnb_orders: { include: ORDER_INCLUDE } },
        orderBy: { fired_at: "asc" },
        take: 200,
      });
      return rows.flatMap((line) =>
        line.fired_at === null
          ? []
          : [
              {
                lineId: line.id,
                orderId: line.order_id,
                orderNumber: line.fnb_orders.order_number,
                outletName: line.fnb_orders.fnb_outlets.name,
                context: line.fnb_orders.service_context as ServiceContext,
                tableLabel: line.fnb_orders.table_label,
                roomName: line.fnb_orders.stays?.unit.name ?? null,
                itemName: line.item_name,
                quantity: line.quantity,
                modifierNames: modifierNames(line.modifiers_json),
                notes: line.notes,
                station: line.kitchen_station as KitchenStation,
                status: line.kot_status as KitchenTicket["status"],
                firedAt: line.fired_at.toISOString(),
              },
            ],
      );
    });
  }

  async function inHouseStays(
    userId: string,
    propertyId: string,
  ): Promise<InHouseStay[]> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const rows = await tx.stay.findMany({
        where: { propertyId, status: "in_house" },
        select: { id: true, unit: { select: { name: true } } },
        orderBy: { unit: { name: "asc" } },
      });
      return rows.map((row) => ({ stayId: row.id, roomName: row.unit.name }));
    });
  }

  async function openFolios(
    userId: string,
    stayId: string,
  ): Promise<OpenFolio[]> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const rows = await tx.folio.findMany({
        where: { stayId, status: "open" },
        orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
      });
      return rows.map((row) => ({
        id: row.id,
        label: row.folioLabel,
        currency: row.currency,
        isPrimary: row.isPrimary,
      }));
    });
  }

  async function openOrder(
    userId: string,
    input: {
      outletId: string;
      context: string;
      label?: string | null;
      stayId?: string | null;
      meal?: string | null;
      idempotencyKey?: string | null;
    },
  ): Promise<string> {
    if (!(SERVICE_CONTEXTS as readonly string[]).includes(input.context)) {
      throw new FoodAndBeverageInputError("value");
    }
    if (
      input.meal != null &&
      !(MEALS as readonly string[]).includes(input.meal)
    ) {
      throw new FoodAndBeverageInputError("value");
    }
    return command(userId, async (tx) => {
      const [row] = await tx.$queryRaw<{ id: string }[]>`
        select app.fnb_open_order(
          ${input.outletId}::uuid, ${input.context}, ${input.label ?? null},
          ${input.stayId ?? null}::uuid, ${input.meal ?? null},
          ${input.idempotencyKey ?? null}) as id`;
      return present(row).id;
    });
  }

  async function addLine(
    userId: string,
    input: {
      orderId: string;
      menuItemId: string;
      portions: number;
      modifierIds?: readonly string[];
      notes?: string | null;
    },
  ): Promise<string> {
    if (
      !Number.isInteger(input.portions) ||
      input.portions < 1 ||
      input.portions > 999
    ) {
      throw new FoodAndBeverageInputError("quantity");
    }
    const modifierIds = [...(input.modifierIds ?? [])];
    return command(userId, async (tx) => {
      const [row] = await tx.$queryRaw<{ id: string }[]>`
        select app.fnb_add_line(
          ${input.orderId}::uuid, ${input.menuItemId}::uuid, ${input.portions}::integer,
          ${modifierIds}::uuid[], ${input.notes ?? null}) as id`;
      return present(row).id;
    });
  }

  async function fireOrder(userId: string, orderId: string): Promise<number> {
    return command(userId, async (tx) => {
      const [row] = await tx.$queryRaw<{ fired: number }[]>`
        select app.fnb_fire_order(${orderId}::uuid) as fired`;
      return Number(present(row).fired);
    });
  }

  async function advanceTicket(
    userId: string,
    input: { lineId: string; to: KotAdvance },
  ): Promise<void> {
    if (!KOT_ADVANCES.includes(input.to)) {
      throw new FoodAndBeverageInputError("value");
    }
    await command(userId, async (tx) => {
      await tx.$executeRaw`select app.fnb_advance_kot_line(${input.lineId}::uuid, ${input.to})`;
    });
  }

  async function voidLine(
    userId: string,
    input: { lineId: string; reason: string },
  ): Promise<void> {
    await command(userId, async (tx) => {
      await tx.$executeRaw`select app.fnb_void_line(${input.lineId}::uuid, ${input.reason})`;
    });
  }

  async function voidOrder(
    userId: string,
    input: { orderId: string; reason: string },
  ): Promise<void> {
    await command(userId, async (tx) => {
      await tx.$executeRaw`select app.fnb_void_order(${input.orderId}::uuid, ${input.reason})`;
    });
  }

  async function applyDiscount(
    userId: string,
    input: { orderId: string; amountMinor: number; reason: string },
  ): Promise<void> {
    if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor < 0) {
      throw new FoodAndBeverageInputError("amount");
    }
    await command(userId, async (tx) => {
      await tx.$executeRaw`
        select app.fnb_apply_discount(
          ${input.orderId}::uuid, ${input.amountMinor}::bigint, ${input.reason})`;
    });
  }

  async function settleOrder(
    userId: string,
    input: {
      orderId: string;
      method: string;
      folioId?: string | null;
      idempotencyKey?: string | null;
    },
  ): Promise<void> {
    if (!(SETTLEMENT_METHODS as readonly string[]).includes(input.method)) {
      throw new FoodAndBeverageInputError("value");
    }
    await command(userId, async (tx) => {
      await tx.$queryRaw`
        select app.fnb_settle_order(
          ${input.orderId}::uuid, ${input.method}, ${input.folioId ?? null}::uuid,
          ${input.idempotencyKey ?? null})`;
    });
  }

  return {
    orders,
    order,
    kitchenBoard,
    inHouseStays,
    openFolios,
    openOrder,
    addLine,
    fireOrder,
    advanceTicket,
    voidLine,
    voidOrder,
    applyDiscount,
    settleOrder,
  };
}
