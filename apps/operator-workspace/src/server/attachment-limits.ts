/**
 * What a work order accepts as an attachment, handed to the screen that asks
 * for one so it can say so before a byte is sent. Constants only, and written
 * out rather than imported: `@ranza/maintenance` brings the database driver with
 * it, and a client component that reached it would put `pg` in the browser's
 * bundle. `tests/unit/attachment-limits.test.ts` holds these equal to the
 * module's own, so the screen cannot drift from what the server enforces.
 */
export const ATTACHMENT_LIMITS = {
  maxBytes: 10 * 1024 * 1024,
  contentTypes: [
    "image/jpeg",
    "image/png",
    "image/webp",
    "application/pdf",
  ] as readonly string[],
} as const;
