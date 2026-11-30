import type { Foreground } from "./color";
import type { LogoContentType } from "./image";
import type { Terminology, TypographyPreset } from "./presentation";

/** What is known of a logo without its bytes. */
export interface BrandLogo {
  contentType: LogoContentType;
  sizeBytes: number;
  width: number;
  height: number;
  /** Hex SHA-256 of the bytes: versions the URL the logo is served at. */
  hash: string;
}

/**
 * An Organization's brand as the Portal draws it. A colour and a logo are
 * each optional; neither set is the default theme, which is also what an
 * Organization that never opened the screen has.
 */
export interface OrganizationBrand {
  /** The name shown in the header, the Portal, receipts and mail; null is the product's. */
  brandName: string | null;
  /** A preset the host maps to a bundled font. */
  typographyPreset: TypographyPreset;
  /** Allowlisted label overrides, per language. */
  terminology: Terminology;
  /** Lower-case `#rrggbb`, or null for the default. */
  primaryColor: string | null;
  /** White or black, derived from the colour; null with it. */
  primaryForeground: Foreground | null;
  /**
   * What text and links on the white canvas are drawn in: the colour itself
   * where it reads there, otherwise a darker shade of its hue that does.
   */
  primaryText: string | null;
  logo: BrandLogo | null;
}

/**
 * The brand a Resident sees on one of their own Stays. Named by the Stay and
 * not by the Organization, which a Resident must not learn the shape of (ADR
 * 0009).
 */
export type StayBrand = OrganizationBrand & { stayId: string };

/** One of an Organization's custom domains. */
export interface BrandDomain {
  id: string;
  hostname: string;
  /** Null serves the Organization's own brand; a Property serves its override too. */
  propertyId: string | null;
  status: "pending_dns" | "verified" | "disabled";
  verifiedAt: string | null;
  /** The TXT record that proves the Organization controls the name. */
  record: { name: string; value: string };
}

/** A Property's own brand over the Organization's; null inherits. */
export interface PropertyBrandOverride {
  propertyId: string;
  propertyName: string;
  brandName: string | null;
  accentColor: string | null;
  typographyPreset: TypographyPreset | null;
}

/**
 * The identity mail is sent from. `verified` is whether the address sits on a
 * domain the Organization has proved; only then is it ever used as `From`.
 */
export interface EmailSender {
  name: string | null;
  address: string | null;
  verified: boolean;
}

/** What a verified hostname draws before anybody has signed in. */
export interface HostBrand extends OrganizationBrand {
  defaultLocale: "tr" | "en" | "ar";
}

/** The Branding screen's read. */
export interface BrandSettings {
  /** Whether the viewer may change it; the database decides, the screen asks. */
  canManage: boolean;
  /**
   * Why not, for the screen to say the right thing: `unavailable` is a
   * Subscription, an Entitlement or a capability that is not there (blueprint
   * 3.5), and `reach` is holding the permission without reaching the whole
   * Organization. Null where they may.
   */
  reason: "unavailable" | "reach" | null;
  brand: OrganizationBrand;
  emailSender: EmailSender;
  domains: readonly BrandDomain[];
  overrides: readonly PropertyBrandOverride[];
}

export interface SaveBrandInput {
  organizationId: string;
  /** Absent leaves the name as it is; null returns it to the product's. */
  brandName?: string | null;
  /** Absent leaves the preset as it is. */
  typographyPreset?: string;
  /** Absent leaves the labels as they are; `{}` puts every word back. */
  terminology?: unknown;
  /** Absent leaves the identity as it is; empty fields clear it. */
  emailSender?: { name: string; address: string };
  /** Absent leaves the colour as it is; null returns it to the default. */
  primaryColor?: string | null;
  /** Absent leaves the logo as it is; null removes it. */
  logo?: Uint8Array | null;
}

export interface StoredLogo {
  contentType: LogoContentType;
  hash: string;
  bytes: Uint8Array;
}

export interface SaveOverrideInput {
  organizationId: string;
  propertyId: string;
  /** Null inherits the Organization's, and an empty override is a reset. */
  brandName: string | null;
  accentColor: string | null;
  typographyPreset: string | null;
}

export type VerifyDomainOutcome =
  | { status: "verified" }
  | { status: "not_found"; record: { name: string; value: string } };
