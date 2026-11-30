/** The list screens that offer saved views (a subset of what the table allows). */
export const SAVED_VIEW_SCREENS = [
  "reservations",
  "guests",
  "finance",
] as const;
export type SavedViewScreen = (typeof SAVED_VIEW_SCREENS)[number];

export function isSavedViewScreen(value: string): value is SavedViewScreen {
  return (SAVED_VIEW_SCREENS as readonly string[]).includes(value);
}
