import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { test } from "./hydration";
import { psql } from "./local-database";
import { DESK_EMAIL, signIn, testProperty } from "./front-desk";

/**
 * Checking a Guest out, and ending a booking, as a front desk does it.
 *
 * The check-out dialog carries three things no other layer can test: the
 * Folio's line count travelling back hidden, the early-departure checkbox
 * producing the form value the server action reads, and a required reason the
 * browser holds back until it is filled. Each run brings its own Unit and
 * Guest, because a check-out is not an act that repeats.
 */

/** A Guest arriving today for three nights on a Unit of this run's own. */
function anArrival(propertyId: string): {
  guestName: string;
  unitName: string;
} {
  const tag = randomUUID().slice(0, 8);
  const guestName = `Test Departure ${tag}`;
  const unitName = `E2E-D-${tag}`;
  psql(
    `with target as (
       select id, organization_id from public.properties where id = '${propertyId}'
     ), unit as (
       insert into public.accommodation_units
         (property_id, organization_id, name, unit_type, capacity)
       select id, organization_id, '${unitName}', 'room', 2 from target
       returning id, property_id, organization_id
     ), guest as (
       insert into public.guests (organization_id, full_name)
       select organization_id, '${guestName}' from target
       returning id
     )
     insert into public.reservations
       (organization_id, property_id, accommodation_unit_id,
        guest_id, stay_type, status, starts_on, ends_on)
     select unit.organization_id, unit.property_id, unit.id,
            guest.id, 'guest', 'confirmed',
            app.property_today(unit.property_id),
            app.property_today(unit.property_id) + 3
     from unit, guest`,
  );
  return { guestName, unitName };
}

/** A charge on the Guest's open Folio, posted behind the desk's back. */
function charge(guestName: string, amountMinor: number): void {
  psql(
    `insert into public.folio_lines
       (organization_id, property_id, folio_id, line_type, description, amount_minor)
     select folio.organization_id, folio.property_id, folio.id, 'charge', 'Minibar', ${amountMinor}
     from public.folios as folio
     join public.stays as stay on stay.id = folio.stay_id
     join public.reservations as reservation on reservation.id = stay.reservation_id
     join public.guests as guest on guest.id = reservation.guest_id
     where guest.full_name = '${guestName}' and folio.status = 'open'`,
  );
}

async function checkIn(page: Page, propertyId: string, guestName: string) {
  await page.goto(`/en/arrivals?property=${propertyId}`);
  await page.getByRole("searchbox").fill(guestName);
  const row = page.getByRole("row").filter({ hasText: guestName });
  await row.getByRole("button", { name: "Check in" }).click();
  await expect(row.getByText("Checked in")).toBeVisible();
}

async function openCheckOut(page: Page, propertyId: string, guestName: string) {
  // Leaving three nights early, so only the in-house view lists them.
  await page.goto(`/en/departures?property=${propertyId}&view=in_house`);
  await page.getByRole("searchbox").fill(guestName);
  const row = page.getByRole("row").filter({ hasText: guestName });
  await row.getByRole("button", { name: /^Check .* out$/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(guestName)).toBeVisible();
  return { row, dialog };
}

test("an early departure with money owed is checked out with a reason", async ({
  page,
}) => {
  const propertyId = testProperty();
  const { guestName } = anArrival(propertyId);

  await signIn(page);
  await checkIn(page, propertyId, guestName);
  charge(guestName, 4500);

  const { row, dialog } = await openCheckOut(page, propertyId, guestName);
  // Twice: the balance, and the sentence saying it stays open.
  await expect(dialog.getByText("TRY 45.00").first()).toBeVisible();

  // Neither the acknowledgement nor the reason is given: the button is muted,
  // the footer says what is missing, and nothing can reach the server.
  const confirm = dialog.getByRole("button", {
    name: "Check out",
    exact: true,
  });
  await expect(confirm).toBeDisabled();
  await expect(dialog.getByText("Tick the box and add a reason")).toBeVisible();

  await dialog.getByRole("checkbox").click();
  await dialog
    .getByLabel("Why the balance stays open")
    .fill("the company pays by transfer");
  await confirm.click();

  await expect(dialog).toBeHidden();
  await expect(row).toHaveCount(0);

  // What the database recorded, which is what the desk was promised.
  expect(
    psql(
      `select reservation.status || '|' || folio.status || '|' || record.reason
         || '|' || (record.context->>'earlyDeparture')
       from public.reservations as reservation
       join public.guests as guest on guest.id = reservation.guest_id
       join public.stays as stay on stay.reservation_id = reservation.id
       join public.folios as folio on folio.stay_id = stay.id
       join audit.records as record
         on record.subject_id = stay.id and record.action = 'stay.checked_out'
       where guest.full_name = '${guestName}'`,
    ),
  ).toBe("checked_out|open|the company pays by transfer|true");
});

test("a bill that changed while the dialog was open is not settled", async ({
  page,
}) => {
  const propertyId = testProperty();
  const { guestName } = anArrival(propertyId);

  await signIn(page);
  await checkIn(page, propertyId, guestName);

  const { dialog } = await openCheckOut(page, propertyId, guestName);
  // Reviewed with nothing owed; a charge lands before the button is pressed.
  charge(guestName, 1200);
  await dialog.getByRole("checkbox").click();
  await dialog.getByRole("button", { name: "Check out", exact: true }).click();

  await expect(
    dialog.getByText(/Something was posted to the bill while you were looking/),
  ).toBeVisible();
  expect(
    psql(
      `select stay.status from public.stays as stay
       join public.reservations as reservation on reservation.id = stay.reservation_id
       join public.guests as guest on guest.id = reservation.guest_id
       where guest.full_name = '${guestName}'`,
    ),
  ).toBe("in_house");
});

test("a booking is cancelled from the arrivals row, with a reason", async ({
  page,
}) => {
  const propertyId = testProperty();
  const { guestName } = anArrival(propertyId);

  await signIn(page);
  await page.goto(`/en/arrivals?property=${propertyId}`);
  await page.getByRole("searchbox").fill(guestName);
  const row = page.getByRole("row").filter({ hasText: guestName });
  await row.getByRole("button", { name: /More actions for/ }).click();
  await page.getByRole("menuitem", { name: "Cancel booking" }).click();

  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Reason").fill("the guest phoned to cancel");
  await dialog.getByRole("button", { name: "Cancel booking" }).click();

  await expect(dialog).toBeHidden();
  await expect(row).toHaveCount(0);
  expect(
    psql(
      `select reservation.status from public.reservations as reservation
       join public.guests as guest on guest.id = reservation.guest_id
       where guest.full_name = '${guestName}'`,
    ),
  ).toBe("cancelled");
});

/** A Guest who arrived, was settled up and left: the case a reversal answers. */
async function aGuestWhoHasLeft(page: Page, propertyId: string) {
  const { guestName, unitName } = anArrival(propertyId);
  await checkIn(page, propertyId, guestName);
  const { row, dialog } = await openCheckOut(page, propertyId, guestName);
  await dialog.getByRole("checkbox").click();
  await dialog.getByRole("button", { name: "Check out", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(row).toHaveCount(0);
  return { guestName, unitName };
}

function stayOf(guestName: string, column: "status" | "ends_on"): string {
  return psql(
    `select stay.${column}::text from public.stays as stay
       join public.reservations as reservation on reservation.id = stay.reservation_id
       join public.guests as guest on guest.id = reservation.guest_id
      where guest.full_name = '${guestName}'`,
  );
}

test("a check-out is undone from Left today, with a reason, and the Guest is in house again (CO-DIFF-06)", async ({
  page,
}) => {
  const propertyId = testProperty();
  await signIn(page);
  const { guestName } = await aGuestWhoHasLeft(page, propertyId);
  const planned = psql(
    `select reservation.ends_on::text from public.reservations as reservation
       join public.guests as guest on guest.id = reservation.guest_id
      where guest.full_name = '${guestName}'`,
  );
  expect(stayOf(guestName, "status")).toBe("departed");

  // Left today sits under the day's due list, which is the default view.
  await page.goto(`/en/departures?property=${propertyId}`);
  const left = page.getByRole("region", { name: "Left today" });
  const undo = left.getByRole("button", {
    name: new RegExp(`Undo check-out for .*${guestName}`),
  });
  await undo.click();

  const dialog = page.getByRole("dialog");
  const confirm = dialog.getByRole("button", {
    name: "Undo check-out",
    exact: true,
  });
  // Nothing can be sent without the reason the record will carry.
  await expect(confirm).toBeDisabled();
  await dialog
    .getByLabel("Why is the check-out being undone?")
    .fill("pressed on the wrong Guest");
  await confirm.click();

  await expect(dialog).toBeHidden();
  await expect(undo).toHaveCount(0);
  expect(stayOf(guestName, "status")).toBe("in_house");
  // The planned day, not the day they left on.
  expect(stayOf(guestName, "ends_on")).toBe(planned);
  expect(
    psql(
      `select record.reason from audit.records as record
         join public.stays as stay on stay.id = record.subject_id
         join public.reservations as reservation on reservation.id = stay.reservation_id
         join public.guests as guest on guest.id = reservation.guest_id
        where guest.full_name = '${guestName}' and record.action = 'stay.check_out_reversed'`,
    ),
  ).toBe("pressed on the wrong Guest");

  // And back among the Guests still to go, where the desk can check them out.
  await page.goto(`/en/departures?property=${propertyId}&view=in_house`);
  await page.getByRole("searchbox").fill(guestName);
  await expect(
    page.getByRole("row").filter({ hasText: guestName }),
  ).toBeVisible();
});

test("a desk that may check out and not reverse is not offered the button (CO-DIFF-06)", async ({
  page,
}) => {
  const propertyId = testProperty();
  await signIn(page);
  const { guestName } = await aGuestWhoHasLeft(page, propertyId);

  await page.context().clearCookies();
  await signIn(page, DESK_EMAIL);
  // Left today sits under the day's due list, which is the default view.
  await page.goto(`/en/departures?property=${propertyId}`);
  const left = page.getByRole("region", { name: "Left today" });
  await expect(left.getByText(guestName)).toBeVisible();
  await expect(
    left.getByRole("button", { name: /Undo check-out/ }),
  ).toHaveCount(0);
});

test("the balance is taken inside the check-out and the Guest leaves with nothing owed (CO-S1-41)", async ({
  page,
}) => {
  const propertyId = testProperty();
  const { guestName } = anArrival(propertyId);

  await signIn(page);
  await checkIn(page, propertyId, guestName);
  charge(guestName, 4500);

  const { row, dialog } = await openCheckOut(page, propertyId, guestName);
  const take = dialog.getByRole("button", { name: "Take payment" });
  await expect(take).toBeDisabled();
  await expect(dialog.getByLabel("Amount (TRY)")).toHaveValue("45.00");

  await dialog
    .locator("label")
    .filter({ hasText: /^Cash$/ })
    .click();
  await take.click();

  // The bill is settled in the review: no reason is asked, the offer is gone.
  await expect(
    dialog.getByText("Payment of TRY 45.00 recorded."),
  ).toBeVisible();
  await expect(dialog.getByLabel("Why the balance stays open")).toHaveCount(0);
  await expect(
    dialog.getByRole("heading", { name: "Take payment" }),
  ).toHaveCount(0);

  await dialog.getByRole("checkbox").click();
  await dialog.getByRole("button", { name: "Check out", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(row).toHaveCount(0);

  expect(
    psql(
      `select string_agg(line.line_type || ':' || line.amount_minor || ':'
                         || coalesce(line.payment_method, ''), ',' order by line.posted_at, line.line_type)
       from public.folio_lines as line
       join public.folios as folio on folio.id = line.folio_id
       join public.stays as stay on stay.id = folio.stay_id
       join public.reservations as reservation on reservation.id = stay.reservation_id
       join public.guests as guest on guest.id = reservation.guest_id
       where guest.full_name = '${guestName}' and line.line_type in ('charge','payment')
         and line.description in ('Minibar','Payment at check-out')`,
    ),
  ).toBe("charge:4500:,payment:-4500:cash");
  expect(
    psql(
      `select stay.status from public.stays as stay
       join public.reservations as reservation on reservation.id = stay.reservation_id
       join public.guests as guest on guest.id = reservation.guest_id
       where guest.full_name = '${guestName}'`,
    ),
  ).toBe("departed");
});
