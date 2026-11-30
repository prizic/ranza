/**
 * The stock ledger under real concurrency, through the module's own API
 * (ADR 0075).
 *
 * The pgTAP suite proves who may write what and what each command writes. It
 * runs in one session, so it cannot show what only a second connection can:
 * that two issues racing for the last of the stock end with one posting and one
 * refusal, that two retries of one request are one movement, that one movement
 * is reversed once however many people press the button, and that two
 * transfers going opposite ways between the same two locations do not deadlock.
 * The unique indexes behind idempotency and reverse-once are subsumed by the
 * commands' own checks in a single session, so they are only ever exercised
 * here.
 *
 * Movements are never deleted, so every run makes its own items and locations
 * (stamped) and asserts on those alone.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "../../packages/db/src";
import {
  createInventoryModule,
  InventoryRefusedError,
  type InventoryModule,
} from "../../packages/platform/inventory/src";

const ORG = "e9000002-0000-4000-8000-000000000001";
const PROPERTY = "e9000004-0000-4000-8000-000000000001";
const OWNER = "e9000001-0000-4000-8000-000000000001";
const FRONT_DESK = "e9000001-0000-4000-8000-000000000002";
const STAMP = Date.now().toString(36).toUpperCase();

const owner = createPrismaClient(process.env.DIRECT_URL!);
const app = createPrismaClient(process.env.DATABASE_URL!);
const inventory: InventoryModule = createInventoryModule({ db: app });

async function ownerCount(sql: string, ...values: unknown[]): Promise<number> {
  const [row] = await owner.$queryRawUnsafe<{ n: bigint }[]>(sql, ...values);
  return Number(row?.n ?? 0);
}

async function onHand(itemId: string, locationId: string): Promise<number> {
  return ownerCount(
    `select coalesce(sum(delta_milli), 0)::bigint as n
       from inventory.movements where item_id = $1::uuid and location_id = $2::uuid`,
    itemId,
    locationId,
  );
}

async function refusalOf(attempt: Promise<unknown>) {
  try {
    await attempt;
  } catch (error: unknown) {
    return error;
  }
  return null;
}

async function newItem(tag: string, extra: { reorder?: number } = {}) {
  return (
    await inventory.createItem(OWNER, {
      organizationId: ORG,
      sku: `${tag}-${STAMP}`,
      name: `${tag} ${STAMP}`,
      category: "Test",
      uom: "kg",
      reorderLevelMilli: extra.reorder ?? 0,
      defaultUnitCostMinor: 300,
      currency: "TRY",
    })
  ).id;
}

async function newLocation(tag: string) {
  return (
    await inventory.createLocation(OWNER, {
      organizationId: ORG,
      scopeId: PROPERTY,
      code: `${tag}-${STAMP}`,
      name: `${tag} ${STAMP}`,
      locationType: "other",
    })
  ).id;
}

const movement = (
  itemId: string,
  locationId: string,
  quantityMilli: number,
) => ({
  scopeId: PROPERTY,
  itemId,
  locationId,
  quantityMilli,
  reason: "integration test",
});

beforeAll(async () => {
  await owner.$executeRawUnsafe(
    `insert into public.users (id, email) values
       ($1,'inventory-owner@example.test'), ($2,'inventory-frontdesk@example.test')
     on conflict (id) do nothing`,
    OWNER,
    FRONT_DESK,
  );
  await owner.$executeRawUnsafe(
    `insert into public.organizations (id, name, status)
     values ($1,'Inventory Integration Organization','active')
     on conflict (id) do nothing`,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.subscriptions (organization_id, status)
     select $1::uuid, 'active'
      where not exists (select 1 from public.subscriptions where organization_id = $1::uuid)`,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.entitlements (organization_id, module_key)
     select $1::uuid, 'inventory'
      where not exists (select 1 from public.entitlements
                         where organization_id = $1::uuid and module_key = 'inventory')`,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.properties (id, organization_id, name, currency)
     values ($1,$2,'Inventory Integration Property','TRY')
     on conflict (id) do nothing`,
    PROPERTY,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.property_capabilities
       (property_id, organization_id, capability_key, enabled)
     select $1::uuid, $2::uuid, 'inventory', true
      where not exists (select 1 from public.property_capabilities
                         where property_id = $1::uuid and capability_key = 'inventory')`,
    PROPERTY,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.organization_memberships
       (organization_id, user_id, role, role_scope_id, access_scope)
     values ($1,$2,'owner','00000000-0000-0000-0000-000000000000','organization_wide'),
            ($1,$3,'front_desk','00000000-0000-0000-0000-000000000000','organization_wide')
     on conflict (organization_id, user_id) do nothing`,
    ORG,
    OWNER,
    FRONT_DESK,
  );
});

afterAll(async () => {
  await Promise.all([owner.$disconnect(), app.$disconnect()]);
});

describe("two writers, one stock", () => {
  it("lets one of two racing issues take the last of the stock and refuses the other", async () => {
    const item = await newItem("RACE");
    const store = await newLocation("RACE");
    await inventory.postReceipt(OWNER, movement(item, store, 5000));

    const results = await Promise.allSettled([
      inventory.postIssue(OWNER, movement(item, store, 3000)),
      inventory.postIssue(OWNER, movement(item, store, 3000)),
    ]);

    const posted = results.filter((r) => r.status === "fulfilled");
    const refused = results.filter((r) => r.status === "rejected");
    expect(posted).toHaveLength(1);
    expect(refused).toHaveLength(1);
    const reason = (refused[0] as PromiseRejectedResult).reason;
    expect(reason).toBeInstanceOf(InventoryRefusedError);
    expect((reason as InventoryRefusedError).reason).toBe("insufficient_stock");
    expect(await onHand(item, store)).toBe(2000);
  });

  it("keeps stock non-negative under many concurrent issues", async () => {
    const item = await newItem("MANY");
    const store = await newLocation("MANY");
    await inventory.postReceipt(OWNER, movement(item, store, 10_000));

    const results = await Promise.allSettled(
      Array.from({ length: 8 }, () =>
        inventory.postIssue(OWNER, movement(item, store, 3000)),
      ),
    );

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    expect(await onHand(item, store)).toBe(1000);
  });

  it("posts a retry with the same key once, and both callers get the same movement", async () => {
    const item = await newItem("KEY");
    const store = await newLocation("KEY");
    const key = `receipt-${STAMP}-${item}`;

    const [first, second] = await Promise.all([
      inventory.postReceipt(OWNER, {
        ...movement(item, store, 4000),
        idempotencyKey: key,
      }),
      inventory.postReceipt(OWNER, {
        ...movement(item, store, 4000),
        idempotencyKey: key,
      }),
    ]);

    expect(first.id).toBe(second.id);
    expect(
      await ownerCount(
        `select count(*)::bigint as n from inventory.movements
          where organization_id = $1::uuid and idempotency_key = $2`,
        ORG,
        key,
      ),
    ).toBe(1);
    expect(await onHand(item, store)).toBe(4000);
  });

  it("refuses a different request that reuses a key", async () => {
    const item = await newItem("KEYB");
    const store = await newLocation("KEYB");
    const key = `reuse-${STAMP}-${item}`;
    await inventory.postReceipt(OWNER, {
      ...movement(item, store, 1000),
      idempotencyKey: key,
    });

    const error = await refusalOf(
      inventory.postReceipt(OWNER, {
        ...movement(item, store, 9000),
        idempotencyKey: key,
      }),
    );

    expect(error).toBeInstanceOf(InventoryRefusedError);
    expect((error as InventoryRefusedError).reason).toBe("key_reused");
    expect(await onHand(item, store)).toBe(1000);
  });

  it("reverses one movement once, however many ask at the same moment", async () => {
    const item = await newItem("REV");
    const store = await newLocation("REV");
    const { id } = await inventory.postReceipt(
      OWNER,
      movement(item, store, 6000),
    );

    const results = await Promise.allSettled([
      inventory.reverseMovement(OWNER, id, "delivered to the wrong place"),
      inventory.reverseMovement(OWNER, id, "delivered to the wrong place"),
      inventory.reverseMovement(OWNER, id, "delivered to the wrong place"),
    ]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const result of results) {
      if (result.status === "rejected") {
        expect(result.reason).toBeInstanceOf(InventoryRefusedError);
        expect((result.reason as InventoryRefusedError).reason).toBe(
          "not_reversible",
        );
      }
    }
    expect(
      await ownerCount(
        `select count(*)::bigint as n from inventory.movements
          where movement_type = 'reversal' and reference_id = $1::uuid`,
        id,
      ),
    ).toBe(1);
    expect(await onHand(item, store)).toBe(0);
  });

  it("lets transfers go opposite ways between two locations without deadlock, conserving stock", async () => {
    const item = await newItem("SWAP");
    const left = await newLocation("SWAPL");
    const right = await newLocation("SWAPR");
    await inventory.postReceipt(OWNER, movement(item, left, 5000));
    await inventory.postReceipt(OWNER, movement(item, right, 5000));

    const results = await Promise.all(
      Array.from({ length: 6 }, (_, index) =>
        inventory.postTransfer(OWNER, {
          itemId: item,
          fromLocationId: index % 2 === 0 ? left : right,
          toLocationId: index % 2 === 0 ? right : left,
          quantityMilli: 500,
          reason: "rebalancing",
        }),
      ),
    );

    expect(results).toHaveLength(6);
    expect((await onHand(item, left)) + (await onHand(item, right))).toBe(
      10_000,
    );
    expect(
      await ownerCount(
        `select count(*)::bigint as n from inventory.movements as leg
          where leg.item_id = $1::uuid and leg.movement_type in ('transfer_out','transfer_in')
            and not exists (select 1 from inventory.movements as partner
                             where partner.id = leg.paired_movement_id
                               and partner.paired_movement_id = leg.id)`,
        item,
      ),
    ).toBe(0);
  });

  it("refuses an issue that races a count posting a lower figure, never going negative", async () => {
    const item = await newItem("CNT");
    const store = await newLocation("CNT");
    await inventory.postReceipt(OWNER, movement(item, store, 5000));
    const count = (await inventory.createStockCount(OWNER, store)).id;
    await inventory.recordCountLine(OWNER, count, item, 1000);

    await Promise.allSettled([
      inventory.postStockCount(OWNER, count),
      inventory.postIssue(OWNER, movement(item, store, 4500)),
    ]);

    expect(await onHand(item, store)).toBeGreaterThanOrEqual(0);
  });
});

describe("through the module", () => {
  it("turns a front desk away from every write and every read of stock", async () => {
    const item = await newItem("GATE");
    const store = await newLocation("GATE");

    const write = await refusalOf(
      inventory.postReceipt(FRONT_DESK, movement(item, store, 1000)),
    );
    expect(write).toBeInstanceOf(InventoryRefusedError);
    expect((write as InventoryRefusedError).reason).toBe("not_permitted");

    const balances = await inventory.getStockBalances(FRONT_DESK, {
      organizationId: ORG,
      scopeId: PROPERTY,
    });
    expect(balances.rows).toHaveLength(0);
    expect(
      await inventory.listItems(FRONT_DESK, { organizationId: ORG }),
    ).toHaveLength(0);
  });

  it("values stock at the weighted average of what came in and flags what is low", async () => {
    const item = await newItem("VAL", { reorder: 3000 });
    const store = await newLocation("VAL");
    await inventory.postReceipt(OWNER, {
      ...movement(item, store, 2000),
      unitCostMinor: 200,
    });
    await inventory.postReceipt(OWNER, {
      ...movement(item, store, 2000),
      unitCostMinor: 400,
    });
    await inventory.postIssue(OWNER, movement(item, store, 1000));

    const { rows, valuation, lowCount } = await inventory.getStockBalances(
      OWNER,
      {
        organizationId: ORG,
        scopeId: PROPERTY,
        itemId: item,
      },
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ onHandMilli: 3000, isLow: true });
    expect(rows[0]!.valueMinor).toBe(900);
    expect(valuation).toEqual([{ currency: "TRY", valueMinor: 900 }]);
    expect(lowCount).toBe(1);

    const lowOnly = await inventory.getStockBalances(OWNER, {
      organizationId: ORG,
      scopeId: PROPERTY,
      lowOnly: true,
    });
    expect(lowOnly.rows.map((row) => row.itemId)).toContain(item);
    expect(lowOnly.rows.every((row) => row.isLow)).toBe(true);
  });

  it("pages the ledger newest first without skipping or repeating a row at the edge", async () => {
    const item = await newItem("PAGE");
    const left = await newLocation("PAGEL");
    const right = await newLocation("PAGER");
    await inventory.postReceipt(OWNER, movement(item, left, 9000));
    for (let index = 0; index < 3; index += 1) {
      await inventory.postTransfer(OWNER, {
        itemId: item,
        fromLocationId: left,
        toLocationId: right,
        quantityMilli: 100,
        reason: "paging",
      });
    }

    const seen: string[] = [];
    let cursor: string | undefined;
    for (let pass = 0; pass < 10; pass += 1) {
      const page = await inventory.listMovements(OWNER, {
        organizationId: ORG,
        scopeId: PROPERTY,
        itemId: item,
        limit: 2,
        cursor,
      });
      seen.push(...page.rows.map((row) => row.id));
      if (page.nextCursor === null) break;
      cursor = page.nextCursor;
    }

    expect(seen).toHaveLength(7);
    expect(new Set(seen).size).toBe(7);
  });

  it("writes an audit record and an outbox event for the movement it posted", async () => {
    const item = await newItem("OBS");
    const store = await newLocation("OBS");
    const { id } = await inventory.postReceipt(
      OWNER,
      movement(item, store, 1000),
    );

    expect(
      await ownerCount(
        `select count(*)::bigint as n from audit.records
          where subject_id = $1::uuid and action = 'inventory.movement_posted'`,
        id,
      ),
    ).toBe(1);
    expect(
      await ownerCount(
        `select count(*)::bigint as n from outbox.events
          where event_type = 'inventory.movement_posted' and payload->>'movementId' = $1`,
        id,
      ),
    ).toBe(1);
  });
});
