import { describe, expect, it } from "vitest";
import { ATTACHMENT_LIMITS } from "../../apps/operator-workspace/src/server/attachment-limits";
import {
  ATTACHMENT_CONTENT_TYPES,
  ATTACHMENT_MAX_BYTES,
} from "../../packages/ranza/maintenance/src";

describe("what the attachment screen quotes", () => {
  it("is what the maintenance module enforces", () => {
    expect(ATTACHMENT_LIMITS.maxBytes).toBe(ATTACHMENT_MAX_BYTES);
    expect([...ATTACHMENT_LIMITS.contentTypes]).toEqual([
      ...ATTACHMENT_CONTENT_TYPES,
    ]);
  });
});
