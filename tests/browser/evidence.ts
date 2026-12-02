import path from "node:path";

import type { Locator, Page } from "@playwright/test";

const EVIDENCE_ROOT = path.resolve(__dirname, "../../docs/evidence");

/**
 * Evidence PNGs under `docs/evidence/` are written only when explicitly asked
 * for (`RANZA_EVIDENCE=1`), so routine local runs and CI neither dirty tracked
 * image files nor spend browser time encoding PNGs no assertion reads.
 */
export function isEvidenceEnabled(): boolean {
  const value = process.env.RANZA_EVIDENCE;
  return Boolean(value) && value !== "0";
}

export function isEvidencePath(filePath: string): boolean {
  const resolved = path.resolve(filePath);
  return (
    resolved === EVIDENCE_ROOT ||
    resolved.startsWith(`${EVIDENCE_ROOT}${path.sep}`)
  );
}

/**
 * Takes an evidence screenshot when `RANZA_EVIDENCE=1` is set, with
 * `caret: "initial"` so Playwright never mutates `caret-color` on unhydrated
 * inputs.
 */
export async function saveEvidence(
  target: Page | Locator,
  options: Parameters<Page["screenshot"]>[0],
): Promise<void> {
  if (!isEvidenceEnabled()) return;
  await target.screenshot({ caret: "initial", ...options });
}

const patched = new WeakSet<object>();

/**
 * Patches Playwright's `Page` and `Locator` prototypes once per worker so:
 *  1. `caret: "initial"` is always preserved (preventing false hydration
 *     mismatches from Playwright injecting `caret-color: transparent`);
 *  2. write-only evidence screenshots targeting `docs/evidence/` are skipped
 *     unless `RANZA_EVIDENCE=1` is set.
 */
export function gateEvidenceScreenshots(page: Page): void {
  for (const prototype of [
    Object.getPrototypeOf(page) as Pick<Page, "screenshot">,
    Object.getPrototypeOf(page.locator("body")) as Pick<Locator, "screenshot">,
  ]) {
    if (patched.has(prototype)) continue;
    patched.add(prototype);
    const original = prototype.screenshot as (
      this: unknown,
      options?: { caret?: "hide" | "initial"; path?: string },
    ) => Promise<Buffer>;
    (prototype as { screenshot: typeof original }).screenshot = function (
      options,
    ) {
      if (
        !isEvidenceEnabled() &&
        typeof options?.path === "string" &&
        isEvidencePath(options.path)
      ) {
        return Promise.resolve(Buffer.alloc(0));
      }
      return original.call(this, { caret: "initial", ...options });
    };
  }
}
