"use server";

import { revalidatePath } from "next/cache";
import { isSupportedLocale } from "@ranza/i18n";
import {
  INVENTORY_LIMITS,
  InventoryInputError,
  InventoryRefusedError,
  ITEM_UOMS,
  LOCATION_TYPES,
  type ItemUom,
  type LocationType,
} from "@ranza/adapter-inventory";
import { toMinorUnits } from "../lib/amount";
import { toMilli } from "../lib/quantity";
import { getComposition } from "./composition";
import { telemetry } from "./telemetry";
import { currentViewer } from "./viewer";

/**
 * Stock commands from the Workspace (RANZ-3B).
 *
 * Every command goes through the composition root under the acting user's
 * context, and the database decides whether it lands: the five gates, the stock
 * guard and the audit record are its. Nothing here checks a permission. An
 * outcome carries no English; the component chooses the copy from `status`.
 *
 * A movement, a reversal and a posted count are consequential, so each is
 * refused unless the form says it was confirmed. The dialogs are the only thing
 * that sets that, but a hand-made post gets the same answer a stale page does.
 */

export type InventoryOutcomeStatus =
  | "idle"
  | "done"
  /** Something typed is outside what the module accepts; `field` names it. */
  | "invalid"
  /** A permission, a gate, or a page older than the truth: said alike. */
  | "refused"
  | "insufficient"
  | "keyReused"
  | "notReversible"
  | "countState"
  | "badTransfer"
  | "retired"
  | "duplicate"
  /** A fault nobody planned for, recorded and said as a fault. */
  | "failed";

export interface InventoryOutcome {
  status: InventoryOutcomeStatus;
  field?: string;
  /** The row a command made, or how many adjustments a count wrote. */
  id?: string;
  adjustments?: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const REASONS: Record<string, InventoryOutcomeStatus> = {
  not_permitted: "refused",
  insufficient_stock: "insufficient",
  key_reused: "keyReused",
  not_reversible: "notReversible",
  count_state: "countState",
  bad_transfer: "badTransfer",
  retired: "retired",
  duplicate: "duplicate",
};

function named(error: unknown, name: string): error is Error {
  return error instanceof Error && error.name === name;
}

/**
 * What a failure becomes. A refusal the module raises on purpose has a status
 * of its own; anything else is a defect, recorded by kind and code (never the
 * message, which a database error fills with the failing row) and said as one.
 */
function outcomeOf(error: unknown, operation: string): InventoryOutcome {
  if (
    error instanceof InventoryInputError ||
    named(error, "InventoryInputError")
  ) {
    const { field } = error as Error & { field?: unknown };
    return typeof field === "string"
      ? { status: "invalid", field }
      : { status: "invalid" };
  }
  if (
    error instanceof InventoryRefusedError ||
    named(error, "InventoryRefusedError")
  ) {
    const { reason } = error as Error & { reason?: unknown };
    const status = REASONS[String(reason)] ?? "refused";
    telemetry().logger.info("inventory.command_refused", {
      operation,
      meta: { reason: String(reason) },
    });
    return { status };
  }
  telemetry().logger.error("inventory.command_failed", {
    operation,
    meta: {
      errorName: error instanceof Error ? error.name : typeof error,
    },
  });
  return { status: "failed" };
}

function text(form: FormData, field: string): string {
  return String(form.get(field) ?? "").trim();
}

interface Context {
  locale: string;
  actor: string;
}

/**
 * Runs one command for the signed-in viewer after the locale and the ids it
 * carries have been checked. A malformed form is `invalid`, not a crash; no
 * viewer is `refused`, which is what a viewer with no reach gets anyway.
 */
async function run(
  operation: string,
  form: FormData,
  ids: readonly string[],
  command: (context: Context) => Promise<Partial<InventoryOutcome>>,
  options: { confirmed?: boolean } = {},
): Promise<InventoryOutcome> {
  const locale = text(form, "locale");
  if (!isSupportedLocale(locale)) return { status: "invalid" };
  if (!ids.every((id) => UUID.test(id))) return { status: "invalid" };
  const viewer = await currentViewer();
  if (!viewer) return { status: "refused" };
  if (options.confirmed && text(form, "confirmed") !== "true") {
    return { status: "invalid", field: "confirmed" };
  }
  try {
    const result = await command({ locale, actor: viewer.userId });
    revalidatePath(`/${locale}/inventory`);
    return { status: "done", ...result };
  } catch (error: unknown) {
    // A refusal usually means the page is older than the truth.
    revalidatePath(`/${locale}/inventory`);
    return outcomeOf(error, operation);
  }
}

function optionalKey(form: FormData): string | undefined {
  const key = text(form, "key");
  return key === ""
    ? undefined
    : `workspace:${key}`.slice(0, INVENTORY_LIMITS.idempotencyKey.max);
}

function quantityOf(form: FormData, locale: string): number {
  const milli = toMilli(text(form, "quantity"), locale);
  if (milli === null || milli <= 0) {
    throw new InventoryInputError("a quantity is above zero", "quantity");
  }
  return milli;
}

function scopeOf(form: FormData) {
  return {
    organizationId: text(form, "organizationId"),
    propertyId: text(form, "propertyId"),
  };
}

export async function createLocation(
  _previous: InventoryOutcome,
  form: FormData,
): Promise<InventoryOutcome> {
  const scope = scopeOf(form);
  return run(
    "inventory.create_location",
    form,
    [scope.organizationId, scope.propertyId],
    async ({ actor }) => {
      const kind = text(form, "locationType") as LocationType;
      return getComposition().inventory.createLocation(actor, scope, {
        code: text(form, "code"),
        name: text(form, "name"),
        locationType: LOCATION_TYPES.includes(kind) ? kind : "other",
      });
    },
  );
}

export async function updateLocation(
  _previous: InventoryOutcome,
  form: FormData,
): Promise<InventoryOutcome> {
  const locationId = text(form, "locationId");
  return run(
    "inventory.update_location",
    form,
    [locationId],
    async ({ actor }) => {
      const active = text(form, "isActive");
      await getComposition().inventory.updateLocation(actor, locationId, {
        ...(text(form, "name") !== "" ? { name: text(form, "name") } : {}),
        ...(active === "true" || active === "false"
          ? { isActive: active === "true" }
          : {}),
      });
      return {};
    },
  );
}

export async function createItem(
  _previous: InventoryOutcome,
  form: FormData,
): Promise<InventoryOutcome> {
  const organizationId = text(form, "organizationId");
  return run(
    "inventory.create_item",
    form,
    [organizationId],
    async ({ actor, locale }) => {
      const uom = text(form, "uom") as ItemUom;
      const currency = text(form, "currency").toUpperCase();
      const cost = toMinorUnits(
        text(form, "unitCost") || "0",
        currency,
        locale,
      );
      const reorder = toMilli(text(form, "reorderLevel") || "0", locale);
      if (cost === null) {
        throw new InventoryInputError("a cost is an amount", "unitCost");
      }
      if (reorder === null) {
        throw new InventoryInputError(
          "a reorder level is a quantity",
          "reorderLevel",
        );
      }
      return getComposition().inventory.createItem(actor, {
        organizationId,
        sku: text(form, "sku"),
        name: text(form, "name"),
        category: text(form, "category"),
        uom: ITEM_UOMS.includes(uom) ? uom : ("piece" as const),
        reorderLevelMilli: reorder,
        defaultUnitCostMinor: cost,
        currency,
      });
    },
  );
}

export async function updateItem(
  _previous: InventoryOutcome,
  form: FormData,
): Promise<InventoryOutcome> {
  const itemId = text(form, "itemId");
  return run(
    "inventory.update_item",
    form,
    [itemId],
    async ({ actor, locale }) => {
      const currency = text(form, "currency").toUpperCase();
      const active = text(form, "isActive");
      const cost = text(form, "unitCost");
      const reorder = text(form, "reorderLevel");
      const parsedCost =
        cost === "" ? null : toMinorUnits(cost, currency, locale);
      const parsedReorder = reorder === "" ? null : toMilli(reorder, locale);
      if (cost !== "" && parsedCost === null) {
        throw new InventoryInputError("a cost is an amount", "unitCost");
      }
      if (reorder !== "" && parsedReorder === null) {
        throw new InventoryInputError(
          "a reorder level is a quantity",
          "reorderLevel",
        );
      }
      await getComposition().inventory.updateItem(actor, itemId, {
        ...(text(form, "name") !== "" ? { name: text(form, "name") } : {}),
        ...(text(form, "category") !== ""
          ? { category: text(form, "category") }
          : {}),
        ...(parsedCost !== null ? { defaultUnitCostMinor: parsedCost } : {}),
        ...(parsedReorder !== null ? { reorderLevelMilli: parsedReorder } : {}),
        ...(active === "true" || active === "false"
          ? { isActive: active === "true" }
          : {}),
      });
      return {};
    },
  );
}

/**
 * Receipt, issue or wastage at one location, or a transfer between two. The
 * kind is the form's `kind` field; the idempotency key is the dialog's own, so
 * a double press or a retried request is one movement.
 */
export async function postMovement(
  _previous: InventoryOutcome,
  form: FormData,
): Promise<InventoryOutcome> {
  const scope = scopeOf(form);
  const itemId = text(form, "itemId");
  const locationId = text(form, "locationId");
  const toLocationId = text(form, "toLocationId");
  const kind = text(form, "kind");
  const ids = [scope.organizationId, scope.propertyId, itemId, locationId];
  if (kind === "transfer") ids.push(toLocationId);
  return run(
    `inventory.post_${kind}`,
    form,
    ids,
    async ({ actor, locale }) => {
      const inventory = getComposition().inventory;
      const quantityMilli = quantityOf(form, locale);
      const reason = text(form, "reason");
      const idempotencyKey = optionalKey(form);
      if (kind === "transfer") {
        const done = await inventory.transfer(actor, {
          itemId,
          fromLocationId: locationId,
          toLocationId,
          quantityMilli,
          reason,
          idempotencyKey,
        });
        return { id: done.outMovementId };
      }
      const movement = {
        propertyId: scope.propertyId,
        itemId,
        locationId,
        quantityMilli,
        reason,
        idempotencyKey,
      };
      if (kind === "receipt") {
        const items = await inventory.listItems(
          actor,
          scope.organizationId,
          true,
        );
        const item = items.find((candidate) => candidate.id === itemId);
        const typedCost = text(form, "unitCost");
        const unitCostMinor =
          typedCost === "" || !item
            ? undefined
            : (toMinorUnits(typedCost, item.currency, locale) ?? undefined);
        if (typedCost !== "" && unitCostMinor === undefined) {
          throw new InventoryInputError("a cost is an amount", "unitCost");
        }
        return inventory.receive(actor, { ...movement, unitCostMinor });
      }
      if (kind === "issue") return inventory.issue(actor, movement);
      if (kind === "wastage") return inventory.writeOff(actor, movement);
      throw new InventoryInputError("that is not a kind of movement", "kind");
    },
    { confirmed: true },
  );
}

export async function reverseMovement(
  _previous: InventoryOutcome,
  form: FormData,
): Promise<InventoryOutcome> {
  const movementId = text(form, "movementId");
  return run(
    "inventory.reverse_movement",
    form,
    [movementId],
    async ({ actor }) => {
      const done = await getComposition().inventory.reverse(
        actor,
        movementId,
        text(form, "reason"),
      );
      return { id: done.reversalId };
    },
    { confirmed: true },
  );
}

export async function startCount(
  _previous: InventoryOutcome,
  form: FormData,
): Promise<InventoryOutcome> {
  const locationId = text(form, "locationId");
  return run("inventory.start_count", form, [locationId], async ({ actor }) =>
    getComposition().inventory.startCount(
      actor,
      locationId,
      text(form, "note"),
    ),
  );
}

/** An empty `counted` takes the item off the count again. */
export async function recordCount(
  _previous: InventoryOutcome,
  form: FormData,
): Promise<InventoryOutcome> {
  const countId = text(form, "countId");
  const itemId = text(form, "itemId");
  return run(
    "inventory.record_count",
    form,
    [countId, itemId],
    async ({ actor, locale }) => {
      const typed = text(form, "counted");
      const counted = typed === "" ? null : toMilli(typed, locale);
      if (typed !== "" && counted === null) {
        throw new InventoryInputError("a count is a quantity", "counted");
      }
      await getComposition().inventory.recordCount(
        actor,
        countId,
        itemId,
        counted,
      );
      return {};
    },
  );
}

export async function postCount(
  _previous: InventoryOutcome,
  form: FormData,
): Promise<InventoryOutcome> {
  const countId = text(form, "countId");
  return run(
    "inventory.post_count",
    form,
    [countId],
    async ({ actor }) => getComposition().inventory.postCount(actor, countId),
    { confirmed: true },
  );
}

export async function cancelCount(
  _previous: InventoryOutcome,
  form: FormData,
): Promise<InventoryOutcome> {
  const countId = text(form, "countId");
  return run("inventory.cancel_count", form, [countId], async ({ actor }) => {
    await getComposition().inventory.cancelCount(actor, countId);
    return {};
  });
}
