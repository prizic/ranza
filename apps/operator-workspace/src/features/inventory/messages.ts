import type { SupportedLocale } from "@ranza/i18n";
import { en, type InventoryMessages } from "./messages-en";
import { tr } from "./messages-tr";
import { ar } from "./messages-ar";

/**
 * Copy for the Inventory screen in all three languages. Typed from the English,
 * so a key missing in Turkish or Arabic is a type error rather than English
 * quietly appearing on an Arabic page.
 */
export type { InventoryMessages };

export const inventoryMessages: Record<SupportedLocale, InventoryMessages> = {
  en,
  tr,
  ar,
};
