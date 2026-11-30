import type { OwnStay } from "@ranza/stays";

/** The pages of the Portal beyond the Stay, each a route segment. */
export type PortalPage = "requests" | "announcements" | "leave" | "folio";

/**
 * Which pages a Stay's Property offers, in the order the rail and the dock list
 * them. Notices are always there: a Resident can be told something whether or
 * not the Property keeps anything else. Hiding a page is courtesy; the database
 * refuses what the Property does not offer all the same.
 */
export function offeredPages(offers: OwnStay["offers"]): PortalPage[] {
  const pages: PortalPage[] = [];
  if (offers.services || offers.faults) pages.push("requests");
  pages.push("announcements");
  if (offers.leave) pages.push("leave");
  if (offers.folio) pages.push("folio");
  return pages;
}
