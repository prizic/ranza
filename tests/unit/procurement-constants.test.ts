import { describe, expect, it } from "vitest";
import {
  MATCH_STATUSES as moduleMatchStatuses,
  PURCHASE_ORDER_STATUSES as moduleOrderStatuses,
  REQUISITION_STATUSES as moduleRequisitionStatuses,
  SUPPLIER_STATUSES as moduleSupplierStatuses,
} from "../../packages/adapters/ranza-procurement/src";
import { ITEM_UOMS as moduleUoms } from "../../packages/adapters/ranza-inventory/src";
import {
  MATCH_STATUSES,
  PROCUREMENT_TABS,
  PURCHASE_ORDER_STATUSES,
  REQUISITION_STATUSES,
  SUPPLIER_STATUSES,
  UNITS,
} from "../../apps/operator-workspace/src/features/procurement/constants";
import { en } from "../../apps/operator-workspace/src/features/procurement/messages-en";

/**
 * The screen spells out the module's word lists so the browser bundle never
 * imports the adapter for a value. Each copy is held to the original here, and
 * every word has a name in the language the other two are typed against.
 */
describe("the procurement screen's word lists", () => {
  it("are the module's, word for word", () => {
    expect([...PURCHASE_ORDER_STATUSES]).toEqual([...moduleOrderStatuses]);
    expect([...REQUISITION_STATUSES]).toEqual([...moduleRequisitionStatuses]);
    expect([...MATCH_STATUSES]).toEqual([...moduleMatchStatuses]);
    expect([...SUPPLIER_STATUSES]).toEqual([...moduleSupplierStatuses]);
    expect([...UNITS]).toEqual([...moduleUoms]);
  });

  it("each have a name on the screen", () => {
    expect(Object.keys(en.status.order).sort()).toEqual(
      [...PURCHASE_ORDER_STATUSES].sort(),
    );
    expect(Object.keys(en.status.requisition).sort()).toEqual(
      [...REQUISITION_STATUSES].sort(),
    );
    expect(Object.keys(en.status.match).sort()).toEqual(
      [...MATCH_STATUSES].sort(),
    );
    expect(Object.keys(en.status.supplier).sort()).toEqual(
      [...SUPPLIER_STATUSES].sort(),
    );
    expect(Object.keys(en.units).sort()).toEqual([...UNITS].sort());
    expect(
      Object.keys(en.tabs)
        .filter((key) => key !== "label")
        .sort(),
    ).toEqual([...PROCUREMENT_TABS].sort());
  });
});
