/**
 * The records somebody opened from the palette, kept in this tab's memory only
 * (blueprint 4.6, ADR 0019).
 *
 * Never written to storage and never sent anywhere: a recent guest's name is
 * personal data that must not outlive the session on a desk shared between
 * shifts. It is dropped by construction when the page is left with a full load,
 * which is how both sign-out and a Property or Organization switch happen
 * (`SignOutItem`, `PropertySwitcher`), and each list is keyed by the Property it
 * was opened at so a client-side move to another never shows the first's.
 */

export interface RecentRecord {
  id: string;
  title: string;
  subtitle: string | null;
  href: string;
  category: string;
}

const MAX_RECENT = 5;
const store = new Map<string, readonly RecentRecord[]>();

export function recentRecords(propertyId: string): readonly RecentRecord[] {
  return store.get(propertyId) ?? [];
}

export function rememberRecord(propertyId: string, record: RecentRecord): void {
  const others = recentRecords(propertyId).filter(
    (existing) => existing.id !== record.id,
  );
  store.set(propertyId, [record, ...others].slice(0, MAX_RECENT));
}

export function forgetRecords(propertyId: string): void {
  store.delete(propertyId);
}

/** For the sign-out path and for tests: nothing survives it. */
export function forgetAllRecords(): void {
  store.clear();
}
