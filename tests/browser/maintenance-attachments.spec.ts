import { randomUUID } from "node:crypto";

import { expect, type Page } from "@playwright/test";
import { test } from "./hydration";

import { psql } from "./local-database";
import { EMAIL, signIn, testProperty } from "./front-desk";
import { png } from "../unit/branding-images";

/**
 * Photographs and PDFs on a work order, through the screen a desk uses
 * (ADR 0074, FL-S1-33 and its neighbours).
 *
 * The pgTAP suite proves what the tables admit and the integration suite proves
 * the module against a store. This proves what neither can see: that choosing a
 * file attaches it, that it reads back byte for byte from the address the page
 * links, that a file that is not a photograph is refused in words, and that the
 * section reads in every language and both directions.
 *
 * The workspace started for this suite keeps files on this machine's disk
 * (playwright.config.ts). A server somebody already started keeps whatever it
 * was started with, and the section is then not drawn at all.
 */

function aRequest(propertyId: string): { number: number; title: string } {
  const title = `The tap drips ${randomUUID().slice(0, 8)}`;
  // Written as the Staff Member the screen signs in as: the database stamps who
  // reported a problem from the acting user and refuses a report with none.
  const output = psql(
    `select app.set_request_context(
       (select id from public.users where lower(email) = lower('${EMAIL}')));
     with made as (
       insert into public.maintenance_requests
         (organization_id, property_id, title, accommodation_unit_id, priority)
       select unit.organization_id, unit.property_id, '${title}', unit.id, 'urgent'
         from public.accommodation_units as unit
        where unit.property_id = '${propertyId}'
        order by unit.created_at limit 1
       returning number)
     select number from made`,
  );
  return { number: Number(output.split("\n").pop()), title };
}

async function openRequest(
  page: Page,
  locale: string,
  propertyId: string,
  number: number,
  name: RegExp,
): Promise<void> {
  await page.goto(`/${locale}/maintenance?property=${propertyId}`);
  await page.getByRole("button", { name }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
}

test("a photograph is attached by choosing it, and reads back as it was sent", async ({
  page,
}) => {
  const propertyId = testProperty();
  const { number } = aRequest(propertyId);
  const picture = png(300, 200);

  await signIn(page);
  await openRequest(
    page,
    "en",
    propertyId,
    number,
    new RegExp(`^Open MT-${number}$`),
  );
  const dialog = page.getByRole("dialog");

  await expect(dialog.getByText("Photos and documents")).toBeVisible();
  await expect(
    dialog.getByText("Nothing has been attached to this request yet."),
  ).toBeVisible();

  await dialog.getByPlaceholder("Caption (optional)").fill("Under the sink");
  await dialog.getByLabel("Add a photo or PDF").setInputFiles({
    name: "sink.png",
    mimeType: "image/png",
    buffer: picture,
  });

  await expect(dialog.getByText("1 file added.")).toBeVisible();
  await expect(dialog.getByText("Under the sink")).toBeVisible();
  const link = dialog.getByRole("link", { name: /^Open .?sink\.png.?$/ });
  await expect(link).toBeVisible();

  // The bytes come back as they went in, from the address the page links.
  const href = await link.getAttribute("href");
  const response = await page.request.get(href!);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("image/png");
  expect((await response.body()).equals(picture)).toBe(true);
});

test("a file that is not a photograph or a PDF is refused in words and nothing is attached", async ({
  page,
}) => {
  const propertyId = testProperty();
  const { number } = aRequest(propertyId);

  await signIn(page);
  await openRequest(
    page,
    "en",
    propertyId,
    number,
    new RegExp(`^Open MT-${number}$`),
  );
  const dialog = page.getByRole("dialog");

  // The picker filters by type, so this goes the way a drop does.
  await dialog.getByLabel("Add a photo or PDF").setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("not a picture"),
  });
  await expect(
    dialog.getByText("Only JPEG, PNG, WebP and PDF files can be attached."),
  ).toBeVisible();
  await expect(
    dialog.getByText("Nothing has been attached to this request yet."),
  ).toBeVisible();

  // A PDF renamed .png is refused for what it is, not for what it says.
  await dialog.getByLabel("Add a photo or PDF").setInputFiles({
    name: "manual.png",
    mimeType: "image/png",
    buffer: Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n"),
  });
  await expect(
    dialog.getByText(
      "The file was not accepted: it is empty or is not the type it says it is.",
    ),
  ).toBeVisible();
  await expect(
    dialog.getByText("Nothing has been attached to this request yet."),
  ).toBeVisible();
});

test("the attachments section reads in Turkish, English and right-to-left Arabic", async ({
  page,
}) => {
  const propertyId = testProperty();
  const { number } = aRequest(propertyId);

  await signIn(page);
  for (const [locale, heading, direction, label] of [
    ["en", "Photos and documents", "ltr", `Open MT-${number}`],
    ["tr", "Fotoğraflar ve belgeler", "ltr", `MT-${number} aç`],
    ["ar", "الصور والمستندات", "rtl", `فتح MT-${number}`],
  ] as const) {
    await page.goto(`/${locale}/maintenance?property=${propertyId}`);
    await expect(page.locator("html")).toHaveAttribute("dir", direction);
    if (label) {
      await page.getByRole("button", { name: label }).first().click();
      await expect(page.getByRole("dialog").getByText(heading!)).toBeVisible();
    }
  }
});
