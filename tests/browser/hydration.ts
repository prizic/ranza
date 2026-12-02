import { expect, test as base } from "@playwright/test";

import { gateEvidenceScreenshots } from "./evidence";

/**
 * A browser test that fails when the page it drives did not hydrate cleanly.
 *
 * A server-rendered page whose markup the browser then disagrees with — a
 * number, a date, a time zone, a `today` read on one side and not the other —
 * hydrates anyway in production, with the difference papered over and nothing
 * said. In development React logs it and Next puts an error overlay over the
 * page, which is how a spec passed locally and failed on CI: the overlay sat
 * over the record the assertion was looking for. Nothing in a spec's own
 * assertions notices a console error, so this does.
 *
 * `test` here is Playwright's, with one automatic fixture added: it listens to
 * the page's console and uncaught errors for the whole test, and at the end
 * fails it if any was a hydration error or if Next's error overlay is showing.
 * Import it in place of `@playwright/test`'s `test`; `expect` is unchanged.
 */

/** What React and Next write for a mismatch between server markup and client. */
export const HYDRATION_ERROR =
  /hydrat(?:ion|ed)|did(?:n't| not) match|text content does not match/i;

export const test = base.extend<{ hydratesCleanly: void }>({
  hydratesCleanly: [
    async ({ page }, use) => {
      gateEvidenceScreenshots(page);

      const reported: string[] = [];
      page.on("console", (message) => {
        if (
          message.type() === "error" &&
          HYDRATION_ERROR.test(message.text())
        ) {
          reported.push(message.text().slice(0, 400));
        }
      });
      page.on("pageerror", (error) => {
        if (HYDRATION_ERROR.test(error.message)) {
          reported.push(error.message.slice(0, 400));
        }
      });

      await use();

      expect(reported, "the page logged a hydration error").toEqual([]);
      if (!page.isClosed()) {
        await expect(
          page.locator("[data-nextjs-container-errors-pseudo-html-line]"),
          "Next's error overlay is showing a hydration diff",
        ).toHaveCount(0);
      }
    },
    { auto: true },
  ],
});

export { expect };
