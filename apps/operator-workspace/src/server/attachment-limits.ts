import {
  ATTACHMENT_CONTENT_TYPES,
  ATTACHMENT_MAX_BYTES,
} from "@ranza/maintenance";

/**
 * What a work order accepts as an attachment, handed to the screen that asks
 * for one so it quotes the numbers the server enforces and cannot drift from
 * them. Constants only: nothing here reads a tenant, so a component may import
 * it without going through the viewer funnel.
 */
export const ATTACHMENT_LIMITS = {
  maxBytes: ATTACHMENT_MAX_BYTES,
  contentTypes: ATTACHMENT_CONTENT_TYPES as readonly string[],
} as const;
