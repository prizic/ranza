import { describe, expect, it } from "vitest";
import {
  ITEM_UOMS as moduleUoms,
  LOCATION_TYPES as moduleLocationTypes,
  MOVEMENT_TYPES as moduleMovementTypes,
} from "../../packages/adapters/ranza-inventory/src";
import {
  INVENTORY_TABS,
  ITEM_UOMS,
  LOCATION_TYPES,
  MOVEMENT_TYPES,
} from "../../apps/operator-workspace/src/features/inventory/constants";
import { en } from "../../apps/operator-workspace/src/features/inventory/messages-en";

/**
 * The screen spells out the module's word lists so the browser bundle never
 * imports the adapter for a value. Each copy is held to the original here, and
 * every word has a name in every language the screen has.
 */
describe("the screen's word lists", () => {
  it("are the module's, word for word", () => {
    expect([...ITEM_UOMS]).toEqual([...moduleUoms]);
    expect([...LOCATION_TYPES]).toEqual([...moduleLocationTypes]);
    expect([...MOVEMENT_TYPES]).toEqual([...moduleMovementTypes]);
  });

  it("each have a name on the screen", () => {
    expect(Object.keys(en.unitNames).sort()).toEqual([...ITEM_UOMS].sort());
    expect(Object.keys(en.units).sort()).toEqual([...ITEM_UOMS].sort());
    expect(Object.keys(en.locationTypes).sort()).toEqual(
      [...LOCATION_TYPES].sort(),
    );
    expect(Object.keys(en.movementTypes).sort()).toEqual(
      [...MOVEMENT_TYPES].sort(),
    );
    expect(
      Object.keys(en.tabs)
        .filter((key) => key !== "label")
        .sort(),
    ).toEqual([...INVENTORY_TABS].sort());
  });
});
