import { queueLowStockEmail } from "@ranza/adapter-notifications";
import type { OutboxSubscription } from "@ranza/platform-outbox";

/**
 * An item that reaches its reorder level is told to the people who reorder
 * (INV-DEF-03).
 *
 * It holds no rule of its own (ADR 0016). Who reorders, whether they can reach
 * the Property the stock is in, whether the inventory capability is on there and
 * what the item and its level are come from
 * `app.inventory_low_stock_alert_targets()`, read from the ledger row the
 * movement names and never from the payload, which any member of the
 * Organization may publish. The event fires on the movement that crosses the
 * level, so a shelf that stays low is one email and not one per movement.
 *
 * One email per movement and person, `low_stock:<movement>:<user>`, so a
 * redelivered event queues nothing twice and a second Staff Member is a second
 * message and not a collision. Every failure is a throw, for the dispatcher to
 * record and retry.
 */

/** Stable forever: `outbox.deliveries` is keyed on it (ADR 0017). */
const CONSUMER = "notifications.tellStaffWhenStockIsLow";

interface Target {
  userId: string;
  recipientEmail: string;
  organizationName: string;
  locale: string | null;
  propertyName: string;
  itemName: string;
  itemSku: string;
  uom: string;
  locationName: string;
  onHandMilli: string;
  reorderLevelMilli: string;
}

export const inventoryLowStockSubscription: OutboxSubscription = {
  consumer: CONSUMER,
  eventType: "inventory.low_stock_reached",
  async handle(tx, event) {
    const movementId = event.payload.movementId;
    if (typeof movementId !== "string") {
      throw new Error("inventory.low_stock_reached names no movement");
    }

    const targets = await tx.$queryRaw<Target[]>`
      select user_id                   as "userId",
             recipient_email           as "recipientEmail",
             organization_name         as "organizationName",
             locale,
             property_name             as "propertyName",
             item_name                 as "itemName",
             item_sku                  as "itemSku",
             uom,
             location_name             as "locationName",
             on_hand_milli::text       as "onHandMilli",
             reorder_level_milli::text as "reorderLevelMilli"
        from app.inventory_low_stock_alert_targets(
               ${event.organizationId}::uuid, ${movementId}::uuid)
    `;

    for (const target of targets) {
      await queueLowStockEmail(tx, {
        organizationId: event.organizationId,
        movementId,
        userId: target.userId,
        recipientEmail: target.recipientEmail,
        organizationName: target.organizationName,
        locale: target.locale,
        propertyName: target.propertyName,
        itemName: target.itemName,
        itemSku: target.itemSku,
        uom: target.uom,
        locationName: target.locationName,
        onHandMilli: Number(target.onHandMilli),
        reorderLevelMilli: Number(target.reorderLevelMilli),
      });
    }
  },
};
