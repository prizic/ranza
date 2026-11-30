/**
 * Why a branding command did not happen.
 *
 * Two classes and a reason on each, so the host can choose the words in the
 * reader's language (ADR 0023) and this module never has to write any. An
 * error that is neither is a defect or an outage, and the host reports it.
 */

/** Not `#rrggbb`. Every valid colour is accepted (ADR 0046). */
export type ColorRejection = "invalid";

export type LogoRejection =
  | "empty"
  | "too_large"
  /** Refused by name: SVG can carry script (blueprint 8). */
  | "svg"
  /** Not PNG, JPEG or WebP, whatever the file was called. */
  | "unsupported_type"
  /** The signature is right and the header is not an image's. */
  | "corrupt"
  | "too_small"
  | "dimensions_too_large";

/** What the caller supplied that cannot be used. Raised before any statement runs. */
export type BrandingInputRejection =
  | { field: "color"; reason: ColorRejection }
  | { field: "logo"; reason: LogoRejection }
  | {
      field:
        "brandName" | "typography" | "terminology" | "emailSender" | "hostname";
      reason: "invalid";
    };

export class BrandingInputError extends Error {
  constructor(readonly rejection: BrandingInputRejection) {
    super(`${rejection.field} cannot be used: ${rejection.reason}`);
    this.name = "BrandingInputError";
  }
}

/**
 * A policy or a grant said no, or the Organization is out of reach or does not
 * exist. One answer for all of them, because telling them apart would tell a
 * caller what exists where they cannot see.
 */
export class BrandingRefusedError extends Error {
  constructor(options?: ErrorOptions) {
    super("that branding change was refused", options);
    this.name = "BrandingRefusedError";
  }
}

/**
 * A domain command that did not land for a reason the person can act on: the
 * name is already claimed by this Organization, or another Organization has
 * already proved it (`hostname_taken`), the DNS record is not there yet
 * (`not_found`), or this host cannot look DNS up (`dns_unavailable`).
 */
export type DomainRejection =
  "hostname_taken" | "not_found" | "dns_unavailable";

export class BrandingDomainError extends Error {
  constructor(
    readonly reason: DomainRejection,
    options?: ErrorOptions,
  ) {
    super(`the domain command did not land: ${reason}`, options);
    this.name = "BrandingDomainError";
  }
}
