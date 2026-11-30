/** An argument no form this product draws would send; `field` says which. */
export class StorefrontInputError extends Error {
  readonly field: string;
  readonly reason: "invalid" | "required" | "range";
  constructor(input: {
    field: string;
    reason: "invalid" | "required" | "range";
  }) {
    super(`${input.field} is ${input.reason}`);
    this.name = "StorefrontInputError";
    this.field = input.field;
    this.reason = input.reason;
  }
}

/** A Staff command the database refused for want of reach, a permission or a capability. */
export class StorefrontRefusedError extends Error {
  constructor(options?: { cause?: unknown }) {
    super("that Property is not yours to publish", options);
    this.name = "StorefrontRefusedError";
  }
}

/** Why a listing could not be saved, as the form can say it. */
export class StorefrontListingError extends Error {
  readonly reason: "slug_invalid" | "slug_taken" | "headline_required";
  constructor(
    reason: "slug_invalid" | "slug_taken" | "headline_required",
    options?: { cause?: unknown },
  ) {
    super(`the listing was refused: ${reason}`, options);
    this.name = "StorefrontListingError";
    this.reason = reason;
  }
}
