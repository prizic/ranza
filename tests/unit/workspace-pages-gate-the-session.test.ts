/**
 * Every Operator Workspace page checks the session itself.
 *
 * Moving between pages is a client navigation: Next renders the new page and
 * leaves the layout above it as it was, so the layout's `requireViewer` does
 * not run again. A page that only calls `currentViewer` or `entitledProperties`
 * answers an ended session (ADR 0027) with empty states under a shell still
 * showing somebody's email, instead of sending it to sign in. Nothing leaks —
 * the database denies either way — which is exactly why nobody would notice.
 *
 * A text scan, so a page that calls it in a shape this does not read would
 * fail here rather than pass unseen; that is the right way round to be wrong.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const workspace = path.resolve(
  __dirname,
  "../../apps/operator-workspace/src/app/[locale]/(workspace)",
);

const GATE = /\bawait (?:requireViewer|requireEnrolingViewer)\(locale\)/;
const ENROLING = /\brequireEnrolingViewer\(/;

// Every depth, so a page nested under a route — `rooms/[id]/page.tsx` — is
// held to the same rule as the ones beside it.
const pages = readdirSync(workspace, { recursive: true, encoding: "utf8" })
  .filter((file) => path.basename(file) === "page.tsx")
  .map((file) => path.join(workspace, file));

describe("workspace pages", () => {
  it("are found at all", () => {
    // A scan that matched nothing would pass the next test for free.
    expect(pages.length).toBeGreaterThanOrEqual(15);
  });

  it("each send an ended session to sign in", () => {
    const ungated = pages
      .filter((file) => !GATE.test(readFileSync(file, "utf8")))
      .map((file) => path.relative(workspace, file));
    expect(ungated).toEqual([]);
  });

  // The one page an Owner who has still to enrol a second factor may open
  // (OA-DIFF-01). Any other page that asked for the lenient gate would be a page
  // that gate did not cover, and would read as an ordinary page doing its job.
  it("OA-DIFF-01: only the page that enrols is served to somebody who has still to enrol", () => {
    const lenient = pages
      .filter((file) => ENROLING.test(readFileSync(file, "utf8")))
      .map((file) => path.relative(workspace, file));
    expect(lenient).toEqual(["security/page.tsx"]);
  });

  it("OA-DIFF-01: and nowhere in the Workspace's source but that page, the layout and the definition", () => {
    const source = path.resolve(__dirname, "../../apps/operator-workspace/src");
    const users = readdirSync(source, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx?$/.test(file))
      .filter((file) =>
        ENROLING.test(readFileSync(path.join(source, file), "utf8")),
      )
      .map((file) => file.split(path.sep).join("/"))
      .sort();
    expect(users).toEqual([
      "app/[locale]/(workspace)/layout.tsx",
      "app/[locale]/(workspace)/security/page.tsx",
      "server/viewer.ts",
    ]);
  });
});
