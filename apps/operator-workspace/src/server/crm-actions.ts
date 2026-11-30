"use server";

import { revalidatePath } from "next/cache";
import {
  ACCOUNT_STATUSES,
  ACCOUNT_TYPES,
  CONSENT_CHANNELS,
  FEEDBACK_CATEGORIES,
  INTERACTION_KINDS,
  parseSegmentCriteria,
  type AccountInput,
  type CampaignWords,
  type ConsentChannel,
  type CrmRefusalReason,
  type SegmentCriteria,
} from "@ranza/crm";
import { isSupportedLocale } from "@ranza/i18n";
import { parseAmount } from "../lib/amount";
import { getComposition } from "./composition";
import { currentViewer } from "./viewer";

/**
 * CRM's writes: accounts, consent, segments, campaigns, interactions and
 * feedback (ADR 0080).
 *
 * The same funnel as every other write here (ADR 0007): the session is resolved
 * and the module's command runs the definer in a request context. Nothing on
 * this path asks whether the viewer may; the definer does, and an application
 * check in front of it would be the weaker of the two. What this file owns is
 * the shape of a typed form: a percentage turned into basis points, an amount
 * read by `lib/amount`, criteria that are criteria.
 *
 * A refusal the database can explain comes back as its own word so the dialog
 * says what to change. Any other failure is a defect or an outage: it is logged
 * with what was attempted and answered as `failed`, with nothing changed.
 */

export type CrmOutcome =
  | "idle"
  | "done"
  | CrmRefusalReason
  | "fieldMissing"
  | "invalid"
  | "percentInvalid"
  | "amountInvalid"
  | "currencyInvalid"
  | "signedOut"
  | "failed";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CURRENCY = /^[A-Z]{3}$/;

type Parsed<T> = { ok: true; value: T } | { ok: false; outcome: CrmOutcome };

function text(form: FormData, name: string): string {
  return String(form.get(name) ?? "").trim();
}

function optional(form: FormData, name: string): string | null {
  const value = text(form, name);
  return value === "" ? null : value;
}

function required(form: FormData, name: string): Parsed<string> {
  const value = text(form, name);
  return value === ""
    ? { ok: false, outcome: "fieldMissing" }
    : { ok: true, value };
}

function id(form: FormData, name: string): Parsed<string> {
  const value = text(form, name);
  return UUID.test(value)
    ? { ok: true, value }
    : { ok: false, outcome: "invalid" };
}

function optionalId(form: FormData, name: string): Parsed<string | null> {
  const value = text(form, name);
  if (value === "") return { ok: true, value: null };
  return UUID.test(value)
    ? { ok: true, value }
    : { ok: false, outcome: "invalid" };
}

function oneOf<T extends string>(
  form: FormData,
  name: string,
  allowed: readonly T[],
): Parsed<T> {
  const value = text(form, name);
  const found = allowed.find((candidate) => candidate === value);
  return found ? { ok: true, value: found } : { ok: false, outcome: "invalid" };
}

/** `12`, `12.5` or `12,5` percent, as basis points; exact, never a float product. */
function basisPoints(form: FormData): Parsed<number> {
  const raw = text(form, "discountPercent").replace(",", ".");
  if (raw === "") return { ok: true, value: 0 };
  const match = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(raw);
  if (!match) return { ok: false, outcome: "percentInvalid" };
  const whole = Number(match[1]);
  const fraction = Number((match[2] ?? "").padEnd(2, "0"));
  const bps = whole * 100 + fraction;
  return bps <= 10_000
    ? { ok: true, value: bps }
    : { ok: false, outcome: "percentInvalid" };
}

function accountInput(form: FormData, locale: string): Parsed<AccountInput> {
  const type = oneOf(form, "accountType", ACCOUNT_TYPES);
  if (!type.ok) return type;
  const name = required(form, "name");
  if (!name.ok) return name;
  const bps = basisPoints(form);
  if (!bps.ok) return bps;

  const currencyText = text(form, "currency").toUpperCase();
  const limitText = text(form, "creditLimit");
  let currency: string | null = null;
  let creditLimitMinor: string | null = null;
  if (currencyText !== "") {
    if (!CURRENCY.test(currencyText)) {
      return { ok: false, outcome: "currencyInvalid" };
    }
    currency = currencyText;
  }
  if (limitText !== "") {
    if (currency === null) return { ok: false, outcome: "currencyInvalid" };
    const parsed = parseAmount(limitText, currency, locale);
    if (!parsed.ok) return { ok: false, outcome: "amountInvalid" };
    creditLimitMinor = String(parsed.minor);
  }

  return {
    ok: true,
    value: {
      accountType: type.value,
      name: name.value,
      taxId: optional(form, "taxId"),
      contactName: optional(form, "contactName"),
      contactEmail: optional(form, "contactEmail"),
      contactPhone: optional(form, "contactPhone"),
      billingAddress: optional(form, "billingAddress"),
      negotiatedDiscountBps: bps.value,
      creditLimitMinor,
      currency,
      notes: optional(form, "notes"),
    },
  };
}

function criteriaOf(form: FormData): Parsed<SegmentCriteria> {
  const raw: Record<string, unknown> = {};
  const guestType = text(form, "guestType");
  if (guestType !== "") raw.guestType = guestType;
  const minStays = text(form, "minStays");
  if (minStays !== "") raw.minStays = Number(minStays);
  const accountType = text(form, "accountType");
  if (accountType !== "") raw.accountType = accountType;
  for (const key of ["hasEmailConsent", "hasSmsConsent"] as const) {
    const value = text(form, key);
    if (value === "yes") raw[key] = true;
    else if (value === "no") raw[key] = false;
  }
  const within = text(form, "lastStayWithinDays");
  if (within !== "") raw.lastStayWithinDays = Number(within);
  const parsed = parseSegmentCriteria(raw);
  return parsed.ok
    ? { ok: true, value: parsed.criteria }
    : { ok: false, outcome: "invalid" };
}

function wordsOf(form: FormData): CampaignWords {
  return {
    subjects: {
      tr: optional(form, "subjectTr"),
      en: optional(form, "subjectEn"),
      ar: optional(form, "subjectAr"),
    },
    bodies: {
      tr: optional(form, "bodyTr"),
      en: optional(form, "bodyEn"),
      ar: optional(form, "bodyAr"),
    },
  };
}

/** Matched by name as well, because a server bundle may hold two copies. */
function refusalReason(error: unknown): CrmRefusalReason | null {
  if (error instanceof Error && error.name === "CrmRefusedError") {
    return (error as Error & { reason: CrmRefusalReason }).reason;
  }
  return null;
}

/**
 * Runs one command for the signed-in viewer. A refusal is an answer; any other
 * failure is recorded, because this is the only place anybody learns it
 * happened (the screen says "try again").
 */
async function run(
  command: string,
  form: FormData,
  work: (userId: string, locale: string) => Promise<void>,
  context: Record<string, string> = {},
): Promise<CrmOutcome> {
  const locale = text(form, "locale");
  if (!isSupportedLocale(locale)) return "invalid";
  const viewer = await currentViewer();
  if (!viewer) return "signedOut";
  try {
    await work(viewer.userId, locale);
    revalidatePath(`/${locale}/crm`);
    return "done";
  } catch (error: unknown) {
    const reason = refusalReason(error);
    // A refusal usually means the page is older than the truth: a permission
    // taken away, a campaign somebody else sent. The next read shows what is
    // true now.
    revalidatePath(`/${locale}/crm`);
    if (reason) return reason;
    console.error(`crm.${command}_failed`, {
      ...context,
      userId: viewer.userId,
      error,
    });
    return "failed";
  }
}

export async function saveAccount(
  _previous: CrmOutcome,
  form: FormData,
): Promise<CrmOutcome> {
  const locale = text(form, "locale");
  const input = accountInput(form, locale);
  if (!input.ok) return input.outcome;
  const organizationId = id(form, "organization");
  if (!organizationId.ok) return organizationId.outcome;
  const accountId = optionalId(form, "account");
  if (!accountId.ok) return accountId.outcome;
  const status = oneOf(form, "status", ACCOUNT_STATUSES);
  const crm = getComposition().crm;

  return run(
    "save_account",
    form,
    async (userId) => {
      if (accountId.value === null) {
        await crm.createAccount(userId, organizationId.value, input.value);
      } else {
        await crm.updateAccount(
          userId,
          accountId.value,
          status.ok ? status.value : "active",
          input.value,
        );
      }
    },
    { organizationId: organizationId.value },
  );
}

export async function linkGuest(
  _previous: CrmOutcome,
  form: FormData,
): Promise<CrmOutcome> {
  const account = id(form, "account");
  const guest = id(form, "guest");
  if (!account.ok) return account.outcome;
  if (!guest.ok) return guest.outcome;
  return run("link_guest", form, (userId) =>
    getComposition().crm.linkGuest(
      userId,
      account.value,
      guest.value,
      optional(form, "roleLabel"),
    ),
  );
}

export async function unlinkGuest(
  _previous: CrmOutcome,
  form: FormData,
): Promise<CrmOutcome> {
  const account = id(form, "account");
  const guest = id(form, "guest");
  if (!account.ok || !guest.ok) return "invalid";
  return run("unlink_guest", form, (userId) =>
    getComposition().crm.unlinkGuest(userId, account.value, guest.value),
  );
}

export async function recordConsent(
  _previous: CrmOutcome,
  form: FormData,
): Promise<CrmOutcome> {
  const guest = id(form, "guest");
  const channel = oneOf(form, "channel", CONSENT_CHANNELS);
  const source = required(form, "source");
  const granted = text(form, "granted");
  if (!guest.ok) return guest.outcome;
  if (!channel.ok) return channel.outcome;
  if (!source.ok) return source.outcome;
  if (granted !== "yes" && granted !== "no") return "invalid";
  return run("record_consent", form, (userId) =>
    getComposition().crm.recordConsent(
      userId,
      guest.value,
      channel.value,
      granted === "yes",
      source.value,
    ),
  );
}

export async function recordInteraction(
  _previous: CrmOutcome,
  form: FormData,
): Promise<CrmOutcome> {
  const account = optionalId(form, "account");
  const guest = optionalId(form, "guest");
  const kind = oneOf(form, "kind", INTERACTION_KINDS);
  const summary = required(form, "summary");
  if (!account.ok) return account.outcome;
  if (!guest.ok) return guest.outcome;
  if (!kind.ok) return kind.outcome;
  if (!summary.ok) return summary.outcome;
  const subject =
    account.value !== null
      ? { accountId: account.value }
      : guest.value !== null
        ? { guestId: guest.value }
        : null;
  if (!subject) return "invalid";
  return run("record_interaction", form, (userId) =>
    getComposition().crm.recordInteraction(
      userId,
      subject,
      kind.value,
      summary.value,
    ),
  );
}

export async function saveSegment(
  _previous: CrmOutcome,
  form: FormData,
): Promise<CrmOutcome> {
  const organization = id(form, "organization");
  const property = optionalId(form, "property");
  const segment = optionalId(form, "segment");
  const name = required(form, "name");
  const criteria = criteriaOf(form);
  if (!organization.ok) return organization.outcome;
  if (!property.ok) return property.outcome;
  if (!segment.ok) return segment.outcome;
  if (!name.ok) return name.outcome;
  if (!criteria.ok) return criteria.outcome;
  const description = optional(form, "description");
  return run(
    "save_segment",
    form,
    async (userId) => {
      const crm = getComposition().crm;
      if (segment.value === null) {
        await crm.createSegment(
          userId,
          organization.value,
          property.value,
          name.value,
          description,
          criteria.value,
        );
      } else {
        await crm.updateSegment(
          userId,
          segment.value,
          name.value,
          description,
          criteria.value,
          text(form, "archived") === "yes",
        );
      }
    },
    { organizationId: organization.value },
  );
}

export async function saveCampaign(
  _previous: CrmOutcome,
  form: FormData,
): Promise<CrmOutcome> {
  const organization = id(form, "organization");
  const property = optionalId(form, "property");
  const campaign = optionalId(form, "campaign");
  const segment = optionalId(form, "segment");
  const name = required(form, "name");
  const channel = oneOf(form, "channel", CONSENT_CHANNELS);
  if (!organization.ok) return organization.outcome;
  if (!property.ok) return property.outcome;
  if (!campaign.ok) return campaign.outcome;
  if (!segment.ok) return segment.outcome;
  if (!name.ok) return name.outcome;
  if (!channel.ok) return channel.outcome;
  const words = wordsOf(form);
  return run(
    "save_campaign",
    form,
    async (userId) => {
      const crm = getComposition().crm;
      if (campaign.value === null) {
        await crm.createCampaign(
          userId,
          organization.value,
          property.value,
          segment.value,
          name.value,
          channel.value as ConsentChannel,
          words,
        );
      } else {
        await crm.updateCampaign(
          userId,
          campaign.value,
          segment.value,
          name.value,
          channel.value as ConsentChannel,
          words,
        );
      }
    },
    { organizationId: organization.value },
  );
}

export async function cancelCampaign(
  _previous: CrmOutcome,
  form: FormData,
): Promise<CrmOutcome> {
  const campaign = id(form, "campaign");
  if (!campaign.ok) return campaign.outcome;
  return run("cancel_campaign", form, (userId) =>
    getComposition().crm.cancelCampaign(userId, campaign.value),
  );
}

export async function sendCampaign(
  _previous: CrmOutcome,
  form: FormData,
): Promise<CrmOutcome> {
  const campaign = id(form, "campaign");
  if (!campaign.ok) return campaign.outcome;
  return run(
    "send_campaign",
    form,
    async (userId) => {
      await getComposition().crm.sendCampaign(userId, campaign.value);
    },
    { campaignId: campaign.value },
  );
}

export async function recordFeedback(
  _previous: CrmOutcome,
  form: FormData,
): Promise<CrmOutcome> {
  const property = id(form, "property");
  const stay = optionalId(form, "stay");
  const guest = optionalId(form, "guest");
  const category = oneOf(form, "category", FEEDBACK_CATEGORIES);
  const rating = Number(text(form, "rating"));
  if (!property.ok) return property.outcome;
  if (!stay.ok) return stay.outcome;
  if (!guest.ok) return guest.outcome;
  if (!category.ok) return category.outcome;
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return "invalid";
  return run("record_feedback", form, (userId) =>
    getComposition().crm.recordFeedback(
      userId,
      property.value,
      stay.value,
      guest.value,
      rating,
      category.value,
      optional(form, "comment"),
    ),
  );
}

export async function answerFeedback(
  _previous: CrmOutcome,
  form: FormData,
): Promise<CrmOutcome> {
  const feedback = id(form, "feedback");
  const response = required(form, "response");
  if (!feedback.ok) return feedback.outcome;
  if (!response.ok) return response.outcome;
  return run("answer_feedback", form, (userId) =>
    getComposition().crm.respondToFeedback(
      userId,
      feedback.value,
      response.value,
    ),
  );
}
