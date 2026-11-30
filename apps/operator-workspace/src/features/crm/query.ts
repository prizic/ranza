/**
 * What the CRM screen reads from its address: which tab, which account or Guest
 * is open, and what was typed into a search. Everything is a link, so a
 * bookmark of an account stays that account and the back button undoes a click.
 */

export const CRM_TABS = [
  "accounts",
  "consent",
  "campaigns",
  "feedback",
] as const;
export type CrmTab = (typeof CRM_TABS)[number];

export interface CrmSearch {
  tab: CrmTab;
  /** The account open on the Accounts tab. */
  account: string | undefined;
  /** The Guest open on the Consent tab. */
  guest: string | undefined;
  /** Text typed into the Guest search. */
  q: string;
  /** The segment being previewed, and the channel it is previewed on. */
  segment: string | undefined;
  channel: "email" | "sms";
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

function uuid(value: string | string[] | undefined): string | undefined {
  const candidate = first(value);
  return UUID.test(candidate) ? candidate : undefined;
}

export function readCrmSearch(
  raw: Record<string, string | string[] | undefined>,
): CrmSearch {
  const tab = CRM_TABS.find((candidate) => candidate === first(raw.tab));
  return {
    tab: tab ?? "accounts",
    account: uuid(raw.account),
    guest: uuid(raw.guest),
    q: first(raw.q).trim().slice(0, 120),
    segment: uuid(raw.segment),
    channel: first(raw.channel) === "sms" ? "sms" : "email",
  };
}

/** An address on the CRM screen at one Property, with only what differs from the default. */
export function crmHref(
  route: string,
  propertyId: string,
  search: Partial<Omit<CrmSearch, "channel">> & { channel?: "email" | "sms" },
): string {
  const query = new URLSearchParams({ property: propertyId });
  if (search.tab && search.tab !== "accounts") query.set("tab", search.tab);
  if (search.account) query.set("account", search.account);
  if (search.guest) query.set("guest", search.guest);
  if (search.q) query.set("q", search.q);
  if (search.segment) query.set("segment", search.segment);
  if (search.channel && search.channel !== "email") {
    query.set("channel", search.channel);
  }
  return `${route}?${query.toString()}`;
}

export type CampaignLanguage = "tr" | "en" | "ar";

/** The language an Organization sends in; anything unrecognised reads as Turkish, the database's default. */
export function campaignLanguage(code: string): CampaignLanguage {
  return code === "en" || code === "ar" ? code : "tr";
}
