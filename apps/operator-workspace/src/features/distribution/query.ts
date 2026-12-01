/**
 * What the Distribution screen reads from its address: which of its four
 * views is open. Everything is a link, so a bookmark of the forecast stays the
 * forecast and the back button undoes a click.
 */

export const DISTRIBUTION_TABS = [
  "plans",
  "restrictions",
  "channels",
  "forecast",
] as const;
export type DistributionTab = (typeof DISTRIBUTION_TABS)[number];

export function readDistributionTab(
  raw: Record<string, string | string[] | undefined>,
): DistributionTab {
  const value = Array.isArray(raw.tab) ? raw.tab[0] : raw.tab;
  return DISTRIBUTION_TABS.find((candidate) => candidate === value) ?? "plans";
}

export function distributionHref(
  route: string,
  propertyId: string,
  tab: DistributionTab,
): string {
  const query = new URLSearchParams({ property: propertyId });
  if (tab !== "plans") query.set("tab", tab);
  return `${route}?${query.toString()}`;
}

/** 1250 basis points is "12.5%", -1000 is "-10%": exact, never a float product. */
export function signedPercent(bps: number): string {
  const sign = bps < 0 ? "-" : "";
  const magnitude = Math.abs(bps);
  const whole = Math.trunc(magnitude / 100);
  const fraction = magnitude % 100;
  if (fraction === 0) return `${sign}${whole}%`;
  return `${sign}${whole}.${String(fraction).padStart(2, "0").replace(/0$/, "")}%`;
}

/** The text of a signed percentage field: "-10" or "12.5". */
export function percentFieldValue(bps: number): string {
  return signedPercent(bps).replace("%", "");
}
