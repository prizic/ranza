import { randomUUID } from "node:crypto";

import { expect, type Page } from "@playwright/test";

import { test } from "./hydration";
import { psql } from "./local-database";
import {
  DESK_EMAIL,
  EMAIL,
  openTheCalendar,
  pickDay,
  pickUnit,
  propertyDay,
  signIn,
  testProperty,
} from "./front-desk";

/**
 * Guest 360 through the screen (ADR 0071): the directory, the profile and its
 * edit, notes that only their readers see, a duplicate pair merged, a legal
 * hold and an anonymization, and the booking form's party, quote and group.
 *
 * The pgTAP suite proves the commands and the boundaries and the integration
 * suites the module. This proves what only a browser sees: that each thing is
 * where the desk is already looking, that a refusal says why, and that the
 * three languages lay it out, Arabic from the right.
 *
 * Each test brings its own Guests, tagged so a search finds only them, on the
 * tests' own Property.
 */

let propertyId = "";

test.beforeAll(() => {
  propertyId = testProperty();
});

const tag = () =>
  randomUUID()
    .replaceAll(/[0-9-]/g, "")
    .slice(0, 8);

interface Made {
  id: string;
  name: string;
}

/** A Guest on file, in the Organization the tests' Property belongs to. */
function aGuest(
  name: string,
  details: { email?: string; phone?: string; legalHold?: boolean } = {},
): Made {
  const id = psql(
    `insert into public.guests
       (organization_id, full_name, email, phone, legal_hold, legal_hold_reason)
     select organization_id, '${name}',
            ${details.email ? `'${details.email}'` : "null"},
            ${details.phone ? `'${details.phone}'` : "null"},
            ${details.legalHold ? "true" : "false"},
            ${details.legalHold ? "'a court asked'" : "null"}
       from public.properties where id = '${propertyId}'
     returning id`,
  );
  return { id, name };
}

function aFreeUnit(): string {
  const unitName = `E2E-G360-${tag()}`;
  psql(
    `insert into public.accommodation_units
       (property_id, organization_id, name, unit_type, capacity)
     select id, organization_id, '${unitName}', 'room', 2
       from public.properties where id = '${propertyId}'`,
  );
  return unitName;
}

async function openProfile(page: Page, guest: Made, locale = "en") {
  await page.goto(`/${locale}/guests/${guest.id}?property=${propertyId}`);
}

test("the_directory_finds_a_guest_by_name_and_by_status, and opens their profile with a way back", async ({
  page,
}) => {
  const word = tag();
  const found = aGuest(`Zeynep ${word}`, { phone: "+90 532 000 11 22" });
  const held = aGuest(`Held ${word}`, { legalHold: true });
  await signIn(page);
  await page.goto(`/en/guests?property=${propertyId}`);

  await page.getByRole("searchbox", { name: "Search" }).fill(word);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByRole("link", { name: found.name })).toBeVisible();
  await expect(page.getByRole("link", { name: held.name })).toBeVisible();

  await page.getByLabel("Show").selectOption("legal_hold");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByRole("link", { name: held.name })).toBeVisible();
  await expect(page.getByRole("link", { name: found.name })).toBeHidden();

  await page.getByRole("link", { name: held.name }).click();
  await expect(
    page.getByRole("heading", { level: 2, name: held.name }),
  ).toBeVisible();
  await expect(
    page.getByText("This record is under a legal hold."),
  ).toBeVisible();

  // The way up is the directory, with the Property kept (ADR 0035).
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page).toHaveURL(
    new RegExp(`/en/guests\\?property=${propertyId}`),
  );
});

test("editing_a_profile_asks_why_and_the_audit_record_names_fields_never_values", async ({
  page,
}) => {
  const guest = aGuest(`Edit ${tag()}`, { email: `${tag()}@example.test` });
  const phone = `+90 555 ${Math.floor(100 + Math.random() * 899)} 44 55`;
  await signIn(page);
  await openProfile(page, guest);

  await page.getByRole("button", { name: "Edit profile" }).click();
  const dialog = page.getByRole("dialog", { name: "Edit profile" });
  await dialog.getByLabel("Telephone").fill(phone);
  const save = dialog.getByRole("button", { name: "Save profile" });
  await expect(save).toBeDisabled();
  await dialog.getByLabel("Reason for the change").fill("Corrected by phone");
  await save.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(phone)).toBeVisible();

  const recorded = psql(
    `select context::text from audit.records
      where subject_id = '${guest.id}' and action = 'guest.updated'`,
  );
  expect(recorded).toContain("phone");
  expect(recorded).not.toContain(phone);
});

test("notes_are_read_only_by_the_roles_their_visibility_names", async ({
  browser,
  page,
}) => {
  const guest = aGuest(`Note ${tag()}`);
  psql(
    `insert into public.guest_notes
       (organization_id, property_id, guest_id, visibility, body, author_user_id)
     select property.organization_id, property.id, '${guest.id}', 'management',
            'Management only remark', member.id
       from public.properties as property,
            (select id from public.users where lower(email) = lower('${EMAIL}')) as member
      where property.id = '${propertyId}'`,
  );
  await signIn(page);
  await openProfile(page, guest);
  await page.getByRole("tab", { name: "Notes" }).click();
  await expect(page.getByText("Management only remark")).toBeVisible();

  await page.getByLabel("Note", { exact: true }).fill("Wants a quiet room");
  await page.getByRole("radio", { name: "Front desk" }).check();
  await page.getByRole("button", { name: "Add note" }).click();
  await expect(page.getByText("Wants a quiet room")).toBeVisible();

  // The Front desk role reads the desk's note and not the management one, and
  // is not offered the privacy tab at all.
  const desk = await browser.newPage();
  await signIn(desk, DESK_EMAIL);
  await openProfile(desk, guest);
  await desk.getByRole("tab", { name: "Notes" }).click();
  await expect(desk.getByText("Wants a quiet room")).toBeVisible();
  await expect(desk.getByText("Management only remark")).toBeHidden();
  await expect(
    desk.getByRole("tab", { name: "Privacy and KVKK" }),
  ).toBeHidden();
  await desk.close();
});

test("two_records_of_one_person_are_compared_and_merged_with_a_reason", async ({
  page,
}) => {
  const word = tag();
  const phone = `+90 533 ${Math.floor(100 + Math.random() * 899)} ${Math.floor(10 + Math.random() * 89)} ${Math.floor(10 + Math.random() * 89)}`;
  const keep = aGuest(`Merge${word} Aylin`, { phone });
  const other = aGuest(`Merge${word} A. Yildiz`, { phone });
  await signIn(page);
  await page.goto(`/en/guests?property=${propertyId}&q=${word}`);

  await page.getByRole("button", { name: "Review" }).click();
  const list = page.getByRole("dialog", { name: "Possible duplicates" });
  await expect(list.getByText("Same telephone number").first()).toBeVisible();
  await list
    .getByRole("listitem")
    .filter({ hasText: word })
    .getByRole("button", { name: "Compare and merge" })
    .click();

  const dialog = page.getByRole("dialog", { name: "Merge two Guests" });
  await expect(dialog.getByText("What moves")).toBeVisible();
  const submit = dialog.getByRole("button", { name: "Merge records" });
  await expect(submit).toBeDisabled();
  await dialog.getByLabel("Why are these one person?").fill("Same phone, typo");
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(dialog).toBeHidden();

  expect(
    psql(
      `select count(*) from public.guests
        where id in ('${keep.id}', '${other.id}') and merged_into_guest_id is not null`,
    ),
  ).toBe("1");
});

test("a_legal_hold_blocks_anonymization_until_it_is_released, and anonymizing erases the name", async ({
  page,
}) => {
  const guest = aGuest(`Kvkk ${tag()}`, { email: `${tag()}@example.test` });
  await signIn(page);
  await openProfile(page, guest);
  await page.getByRole("tab", { name: "Privacy and KVKK" }).click();

  const hold = page.locator("form").filter({
    has: page.locator("#hold-reason"),
  });
  await hold.getByLabel("Reason").fill("Dispute with the Guest");
  await hold.getByRole("button", { name: "Place a legal hold" }).click();
  await expect(
    page.getByText("Under a legal hold. The record cannot be anonymized."),
  ).toBeVisible();
  await expect(
    page.getByText("The record is under a legal hold."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Anonymize", exact: true }),
  ).toBeDisabled();

  await hold.getByLabel("Reason").fill("Dispute settled");
  await hold.getByRole("button", { name: "Release the hold" }).click();
  await expect(page.getByText("Not under a legal hold.")).toBeVisible();

  const erase = page.locator("form").filter({
    has: page.locator("#anonymize-reason"),
  });
  await erase.getByLabel("Reason").fill("Asked to be forgotten");
  await erase.getByLabel("I understand this cannot be undone.").check();
  await erase.getByRole("button", { name: "Anonymize", exact: true }).click();
  await expect(page.getByText(/This record was anonymized on/)).toBeVisible();

  expect(
    psql(
      `select (anonymized_at is not null)::text || ' ' || (full_name = '${guest.name}')::text
         from public.guests where id = '${guest.id}'`,
    ),
  ).toBe("true false");
});

test("the_booking_form_takes_the_party_and_a_tentative_hold_that_is_confirmed_from_its_row", async ({
  page,
}) => {
  const unit = aFreeUnit();
  const guestName = `Quote ${tag()}`;
  await signIn(page);
  await page.goto(`/en/reservations?property=${propertyId}`);
  await page.getByRole("button", { name: "New reservation" }).click();
  const dialog = page.getByRole("dialog", { name: "New reservation" });

  await dialog.getByLabel("Guest name").fill(guestName);
  await openTheCalendar(page, dialog);
  await pickDay(page, propertyDay(propertyId, 20));
  await pickDay(page, propertyDay(propertyId, 22));
  await pickUnit(dialog, unit);
  await dialog.getByLabel("Adults").fill("2");
  await dialog.getByLabel("Children").fill("1");
  await dialog.getByText("Phone call", { exact: true }).click();
  await dialog.getByLabel("Notes", { exact: true }).fill("Near the lift");
  await dialog.getByText("Tentative hold", { exact: true }).click();
  await expect(
    dialog.getByText(
      "A tentative hold is a quote. It does not reserve the room, and it is confirmed or released later.",
    ),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Create reservation" }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("searchbox").fill(guestName);
  const row = page.getByRole("row").filter({ hasText: guestName });
  await expect(row.getByText(/Held until/)).toBeVisible();
  expect(
    psql(
      `select status || ' ' || adults || ' ' || children || ' ' || booking_source
         from public.reservations as reservation
         join public.guests as guest on guest.id = reservation.guest_id
        where guest.full_name = '${guestName}'`,
    ),
  ).toBe("requested 2 1 phone");

  await row.getByRole("button", { name: "Confirm booking" }).click();
  await expect(row.getByText(/Held until/)).toBeHidden();
  expect(
    psql(
      `select status from public.reservations as reservation
         join public.guests as guest on guest.id = reservation.guest_id
        where guest.full_name = '${guestName}'`,
    ),
  ).toBe("confirmed");
});

test("an_email_that_names_a_guest_on_file_asks_the_desk_instead_of_dropping_what_was_typed", async ({
  page,
}) => {
  const unit = aFreeUnit();
  const email = `${tag()}@example.test`;
  const onFile = aGuest(`Onfile ${tag()}`, { email });
  await signIn(page);
  await page.goto(`/en/reservations?property=${propertyId}`);
  await page.getByRole("button", { name: "New reservation" }).click();
  const dialog = page.getByRole("dialog", { name: "New reservation" });

  await dialog.getByLabel("Guest name").fill(`Someone Else ${tag()}`);
  await dialog.getByLabel("Email").fill(email);
  await openTheCalendar(page, dialog);
  await pickDay(page, propertyDay(propertyId, 30));
  await pickDay(page, propertyDay(propertyId, 32));
  await pickUnit(dialog, unit);
  await dialog.getByRole("button", { name: "Create reservation" }).click();

  const notice = dialog.getByRole("alert").filter({
    hasText: "That email belongs to a Guest on file",
  });
  await expect(notice).toBeVisible();
  expect(
    psql(`select count(*) from public.reservations where accommodation_unit_id =
            (select id from public.accommodation_units where name = '${unit}')`),
  ).toBe("0");

  await notice.getByRole("button", { name: `Book ${onFile.name}` }).click();
  await expect(dialog).toBeHidden();
  expect(
    psql(
      `select guest.full_name from public.reservations as reservation
         join public.guests as guest on guest.id = reservation.guest_id
        where reservation.accommodation_unit_id =
              (select id from public.accommodation_units where name = '${unit}')`,
    ),
  ).toBe(onFile.name);
});

test("a_group_booking_takes_several_rooms_together_and_the_list_names_the_group", async ({
  page,
}) => {
  const first = aFreeUnit();
  const second = aFreeUnit();
  const group = `Wedding ${tag()}`;
  await signIn(page);
  await page.goto(`/en/reservations?property=${propertyId}`);
  await page.getByRole("button", { name: "Group booking" }).click();
  const dialog = page.getByRole("dialog", { name: "Group booking" });

  await dialog.getByLabel("Group name").fill(group);
  await dialog.getByLabel("Contact name").fill(`Contact ${tag()}`);
  await openTheCalendar(page, dialog);
  await pickDay(page, propertyDay(propertyId, 40));
  await pickDay(page, propertyDay(propertyId, 42));
  await dialog.getByLabel("Room 1").selectOption({ label: first });
  await dialog.getByRole("button", { name: "Add a room" }).click();
  await dialog.getByLabel("Room 2").selectOption({ label: second });
  await dialog.getByRole("button", { name: "Book the group" }).click();

  await expect(dialog.getByText(/was booked: 2 rooms/)).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).first().click();

  await page.getByRole("searchbox").fill(group);
  await expect(page.getByText(/^Group G[0-9A-F]{6}$/).first()).toBeVisible();
  expect(
    psql(
      `select count(*) from public.reservations
        where booking_group_id = (select id from public.booking_groups
                                   where group_name = '${group}')`,
    ),
  ).toBe("2");
});

for (const [locale, direction, tab] of [
  ["tr", "ltr", "Gizlilik ve KVKK"],
  ["ar", "rtl", "الخصوصية وKVKK"],
] as const) {
  test(`the_guest_screens_are_laid_out_in_${locale}`, async ({ page }) => {
    const phone = "+90 532 111 22 33";
    const guest = aGuest(`Lang ${tag()}`, { phone });
    await signIn(page);
    await openProfile(page, guest, locale);
    await expect(page.locator("html")).toHaveAttribute("dir", direction);
    await expect(page.getByRole("tab", { name: tab })).toBeVisible();
    // A telephone number keeps its own direction inside Arabic text.
    await expect(
      page.locator(`bdi[dir="ltr"]`, { hasText: phone }),
    ).toBeVisible();
    await page.goto(`/${locale}/guests?property=${propertyId}`);
    await expect(page.locator("html")).toHaveAttribute("dir", direction);
  });
}
