import "server-only";
import { cache } from "react";
import type { StorefrontListing, StorefrontPage } from "@ranza/direct-booking";
import { antiBotConfiguration, getComposition } from "./composition";
import { currentHost } from "./request";

/**
 * A published Property's page for this request's address, once per request
 * (the page and its metadata both ask). Null for every reason a page may not
 * be shown: the database does not say which, and neither may this.
 */
export const propertyPage = cache(
  async (slug: string | null): Promise<StorefrontPage | null> =>
    getComposition().storefront.resolveProperty(await currentHost(), slug),
);

/** The Properties a company's own address sells; empty on the product's. */
export const companyProperties = cache(
  async (): Promise<StorefrontListing[]> => {
    const host = await currentHost();
    return host ? getComposition().storefront.listProperties(host) : [];
  },
);

/** The anti-bot site key the forms should show, or null when none is configured. */
export function antiBotSiteKey(): string | null {
  return antiBotConfiguration()?.siteKey ?? null;
}

/** Whether this address is a company's own (a verified custom domain). */
export async function isCompanyAddress(): Promise<boolean> {
  return (await companyProperties()).length > 0;
}

/** Rooms for a search, or null when the nights were refused as out of range. */
export async function offersFor(input: {
  slug: string;
  startsOn: string;
  endsOn: string;
  guests: number;
}) {
  return getComposition().storefront.searchAvailability(input);
}

export { localizedText, StorefrontInputError } from "@ranza/direct-booking";
