import { BrandingInputError } from "./errors";

/**
 * What a brand says beyond a colour and a logo (blueprint 8, ADR 0081): a name,
 * a typography preset, labels, the identity mail is sent from, and a hostname.
 *
 * Every one is a closed set or a short plain string, because blueprint 8 lists
 * what white-label must never do: change security rules, bypass Entitlements,
 * introduce code branches, allow arbitrary executable code. The database holds
 * the same rules in its own constraints (migration 20260916022500), so a defect
 * here cannot store what a constraint would have refused; this validates first
 * so the person is told which field and why, before any statement runs.
 */

/**
 * Each is a font bundled with the product, named here and mapped to the font by
 * the host. A preset is never a URL, a family name from the network or CSS.
 */
export const TYPOGRAPHY_PRESETS = [
  "geist",
  "inter",
  "ibm_plex",
  "editorial_serif",
] as const;
export type TypographyPreset = (typeof TYPOGRAPHY_PRESETS)[number];
export const DEFAULT_TYPOGRAPHY: TypographyPreset = "geist";

/** The four words a brand may rename. A label, never a rule. */
export const TERMINOLOGY_LABELS = [
  "guest_label",
  "unit_label",
  "property_label",
  "folio_label",
] as const;
export type TerminologyLabel = (typeof TERMINOLOGY_LABELS)[number];

export const TERMINOLOGY_LOCALES = ["tr", "en", "ar"] as const;
export type TerminologyLocale = (typeof TERMINOLOGY_LOCALES)[number];

export type Terminology = {
  [label in TerminologyLabel]?: { [locale in TerminologyLocale]?: string };
};

export const BRAND_NAME_MIN = 2;
export const BRAND_NAME_MAX = 80;
export const TERM_MAX = 40;
export const SENDER_NAME_MAX = 80;

/** Control characters and angle brackets: no markup, no header injection. */
const UNSAFE = /[\p{Cc}<>]/u;
const UNSAFE_SENDER_NAME = /[\p{Cc}<>"]/u;
const ADDRESS =
  /^[a-z0-9][a-z0-9._%+-]{0,63}@[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,63}$/;
const HOSTNAME = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** Characters as Postgres counts them, not UTF-16 code units. */
function length(value: string): number {
  return [...value].length;
}

export function isTypographyPreset(value: unknown): value is TypographyPreset {
  return (
    typeof value === "string" &&
    (TYPOGRAPHY_PRESETS as readonly string[]).includes(value)
  );
}

/** A brand name: trimmed, two to eighty characters, plain text. */
export function requireBrandName(input: string): string {
  const name = input.trim();
  if (
    length(name) < BRAND_NAME_MIN ||
    length(name) > BRAND_NAME_MAX ||
    UNSAFE.test(name)
  ) {
    throw new BrandingInputError({ field: "brandName", reason: "invalid" });
  }
  return name;
}

export function requireTypographyPreset(input: string): TypographyPreset {
  if (!isTypographyPreset(input)) {
    throw new BrandingInputError({ field: "typography", reason: "invalid" });
  }
  return input;
}

/**
 * Labels from a form: only the four allowlisted ones, in the three languages,
 * each trimmed and at most forty characters of plain text. An empty label is
 * "not renamed" and is dropped, so clearing a field puts the word back.
 */
export function requireTerminology(input: unknown): Terminology {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new BrandingInputError({ field: "terminology", reason: "invalid" });
  }
  const out: Terminology = {};
  for (const [label, translations] of Object.entries(input)) {
    if (
      !(TERMINOLOGY_LABELS as readonly string[]).includes(label) ||
      typeof translations !== "object" ||
      translations === null ||
      Array.isArray(translations)
    ) {
      throw new BrandingInputError({ field: "terminology", reason: "invalid" });
    }
    const kept: { [locale in TerminologyLocale]?: string } = {};
    for (const [locale, raw] of Object.entries(translations)) {
      if (
        !(TERMINOLOGY_LOCALES as readonly string[]).includes(locale) ||
        typeof raw !== "string"
      ) {
        throw new BrandingInputError({
          field: "terminology",
          reason: "invalid",
        });
      }
      const word = raw.trim();
      if (word === "") continue;
      if (length(word) > TERM_MAX || UNSAFE.test(word)) {
        throw new BrandingInputError({
          field: "terminology",
          reason: "invalid",
        });
      }
      kept[locale as TerminologyLocale] = word;
    }
    if (Object.keys(kept).length > 0) {
      out[label as TerminologyLabel] = kept;
    }
  }
  return out;
}

export interface EmailSenderInput {
  name: string | null;
  address: string | null;
}

/** An empty field is "none". A name never carries a control character. */
export function requireEmailSender(input: {
  name: string;
  address: string;
}): EmailSenderInput {
  const name = input.name.trim();
  const address = input.address.trim().toLowerCase();
  if (
    name !== "" &&
    (length(name) > SENDER_NAME_MAX || UNSAFE_SENDER_NAME.test(name))
  ) {
    throw new BrandingInputError({ field: "emailSender", reason: "invalid" });
  }
  if (address !== "" && (address.length > 254 || !ADDRESS.test(address))) {
    throw new BrandingInputError({ field: "emailSender", reason: "invalid" });
  }
  return {
    name: name === "" ? null : name,
    address: address === "" ? null : address,
  };
}

/** A hostname as the database holds it: lower-case, dotted, alphabetic end. */
export function requireHostname(input: string): string {
  const hostname = input.trim().toLowerCase();
  if (
    hostname.length < 4 ||
    hostname.length > 253 ||
    !HOSTNAME.test(hostname)
  ) {
    throw new BrandingInputError({ field: "hostname", reason: "invalid" });
  }
  return hostname;
}

/** Where an Organization publishes its proof, and what it publishes. */
export function verificationRecord(
  hostname: string,
  token: string,
): { name: string; value: string } {
  return { name: `_ranza.${hostname}`, value: `ranza-verify=${token}` };
}
