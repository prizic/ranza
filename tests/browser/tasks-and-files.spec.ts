import { randomUUID } from "node:crypto";

import { expect, type Browser, type Page } from "@playwright/test";
import { test } from "./hydration";

import {
  aStaffMember,
  aStaffMemberHolding,
  signIn,
  testProperty,
} from "./front-desk";
import { aFreshProperty } from "./fresh-property";
import { psql } from "./local-database";

/**
 * Tasks and the shift handover through the screens a desk uses (blueprint
 * 5.17, docs/features/tasks).
 *
 * The integration suite proves the module against the policies and the
 * triggers, and the unit suite proves the rules. This proves what neither can
 * see: that a task is raised, given to a colleague, talked about and finished
 * from where it is listed, that a note one Staff Member leaves is acknowledged
 * by another, that a role that may only read is shown no button, and that the
 * screen reads in every language and both directions.
 *
 * Each run brings its own titles, because a task and a note are history that
 * is never deleted.
 */

/** What the screen calls somebody whose address is all it knows (`staffName`). */
function nameOf(email: string): string {
  return (email.split("@")[0] ?? "")
    .split(/[._\-+\s]+/)
    .filter((word) => word !== "")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

async function asSomeoneElse(
  browser: Browser,
  email: string,
): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page, email);
  return { page, close: () => context.close() };
}

async function raise(
  page: Page,
  title: string,
  options: { department: string; priority?: string },
): Promise<void> {
  await page.getByRole("button", { name: "New task" }).first().click();
  const dialog = page.getByRole("dialog", { name: "New task" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("textbox", { name: "Task", exact: true }).fill(title);
  await dialog.getByRole("combobox", { name: "For which department" }).click();
  await page.getByRole("option", { name: options.department }).click();
  if (options.priority) {
    await dialog
      .getByRole("radio", { name: options.priority })
      .check({ force: true });
  }
  await dialog.getByRole("button", { name: "Raise task" }).click();
  await expect(page.getByText("Task raised.")).toBeVisible();
}

function openTask(page: Page, title: string) {
  return page.getByRole("button", { name: `Open task: ${title}` });
}

test("a task is raised, given to a colleague, talked about and completed", async ({
  page,
  request,
  baseURL,
}) => {
  const propertyId = testProperty();
  const title = `Replace the corridor light ${randomUUID().slice(0, 8)}`;
  const note = `The ladder is in the store room ${randomUUID().slice(0, 8)}`;
  const colleague = await aStaffMember(
    request,
    baseURL!,
    propertyId,
    "housekeeping",
  );

  await signIn(page);
  await page.goto(`/en/tasks?property=${propertyId}`);

  // TK-S1-01: raised from the list, and it lands in the list.
  await raise(page, title, { department: "Maintenance", priority: "High" });
  const row = page.getByRole("listitem").filter({ hasText: title });
  await expect(row).toContainText("Open");
  await expect(row).toContainText("High");
  await expect(row).toContainText("Maintenance");
  await expect(row).toContainText("Not assigned");

  // TK-S1-09: given to a colleague from the task itself.
  await openTask(page, title).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("combobox", { name: "Assigned to" }).click();
  await page.getByRole("option", { name: nameOf(colleague.email) }).click();
  await expect(
    sheet.getByRole("combobox", { name: "Assigned to" }),
  ).toContainText(nameOf(colleague.email));

  // TK-S1-25: the conversation names its author and keeps what was written.
  await sheet
    .getByRole("textbox", { name: "Add to the conversation" })
    .fill(note);
  await sheet.getByRole("button", { name: "Add comment" }).click();
  await expect(sheet.getByText(note)).toBeVisible();
  await expect(
    sheet.getByRole("textbox", { name: "Add to the conversation" }),
  ).toHaveValue("");
  await expect(
    sheet.getByRole("listitem").filter({ hasText: note }),
  ).toContainText("Deniz");

  // TK-S1-12: started and completed from the sheet, and it says so.
  await sheet.getByRole("button", { name: "Start" }).click();
  await expect(sheet.getByRole("button", { name: "Complete" })).toBeVisible();
  await sheet.getByRole("button", { name: "Complete" }).click();
  await expect(sheet.getByRole("button", { name: "Reopen" })).toBeVisible();
  await expect(sheet.getByText("Completed", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");

  // TK-S1-22: a finished task leaves the working list and is found again by
  // asking for every status, with the way back on its row.
  await expect(openTask(page, title)).toBeHidden();
  await page.getByRole("combobox", { name: "Status" }).click();
  await page.getByRole("option", { name: "Every status" }).click();
  await expect(page).toHaveURL(/status=all/);
  const done = page.getByRole("listitem").filter({ hasText: title });
  await expect(done).toContainText("Done");
  await done.getByRole("button", { name: "Reopen" }).click();
  await expect(done).toContainText("Open");
});

test("blocking a task asks why, and the next person reads the reason", async ({
  page,
}) => {
  const propertyId = testProperty();
  const title = `Waiting for the engineer ${randomUUID().slice(0, 8)}`;
  const reason = `The part arrives on Monday ${randomUUID().slice(0, 8)}`;

  await signIn(page);
  await page.goto(`/en/tasks?property=${propertyId}`);
  await raise(page, title, { department: "Maintenance" });

  // TK-S1-13: the question is asked once and the answer is required.
  const row = page.getByRole("listitem").filter({ hasText: title });
  await row.getByRole("button", { name: "Block" }).click();
  const dialog = page.getByRole("dialog", { name: "Block task" });
  const confirm = dialog.getByRole("button", { name: "Block task" });
  await expect(confirm).toBeDisabled();
  await dialog
    .getByRole("textbox", { name: "Why is it blocked?" })
    .fill(reason);
  await confirm.click();
  await expect(row).toContainText("Blocked");
  await expect(row).toContainText(reason);
});

test("a handover is written by one Staff Member and acknowledged once by another", async ({
  page,
  request,
  baseURL,
  browser,
}) => {
  const propertyId = testProperty();
  const summary = `The 6 am call for room 12 is booked ${randomUUID().slice(0, 8)}`;
  const colleague = await aStaffMember(
    request,
    baseURL!,
    propertyId,
    "front_desk",
  );

  await signIn(page);
  await page.goto(`/en/tasks?property=${propertyId}&tab=handover`);

  await page
    .getByRole("textbox", { name: "What should the next shift know?" })
    .fill(summary);
  await page.getByRole("button", { name: "Hand over" }).click();
  await expect(page.getByText("Handover written.")).toBeVisible();

  // TK-S1-33, TK-S1-40: the author reads it waiting and is offered no button.
  const note = page.getByRole("listitem").filter({ hasText: summary });
  await expect(note).toContainText("Waiting for the next shift");
  await expect(note.getByRole("button", { name: "Acknowledge" })).toHaveCount(
    0,
  );

  // TK-S1-32: somebody else acknowledges it in one press, once.
  const other = await asSomeoneElse(browser, colleague.email);
  try {
    await other.page.goto(`/en/tasks?property=${propertyId}&tab=handover`);
    const theirs = other.page
      .getByRole("listitem")
      .filter({ hasText: summary });
    await theirs.getByRole("button", { name: "Acknowledge" }).click();
    // The name is isolated for right-to-left readers, so it is read apart.
    await expect(theirs).toContainText("Acknowledged by");
    await expect(theirs).toContainText(nameOf(colleague.email));
    await expect(
      theirs.getByRole("button", { name: "Acknowledge" }),
    ).toHaveCount(0);
  } finally {
    await other.close();
  }

  // The author sees who did, and still no button.
  await page.reload();
  const settled = page.getByRole("listitem").filter({ hasText: summary });
  await expect(settled).toContainText("Acknowledged by");
  await expect(settled).toContainText(nameOf(colleague.email));
  await expect(
    settled.getByRole("button", { name: "Acknowledge" }),
  ).toHaveCount(0);
});

test("a role that may only read tasks is shown them and no action", async ({
  page,
  request,
  baseURL,
  browser,
}) => {
  const propertyId = testProperty();
  const title = `Check the fire exit sign ${randomUUID().slice(0, 8)}`;
  const reader = await aStaffMemberHolding(request, baseURL!, propertyId, [
    "tasks.view",
  ]);

  await signIn(page);
  await page.goto(`/en/tasks?property=${propertyId}`);
  await raise(page, title, { department: "General" });

  const viewer = await asSomeoneElse(browser, reader.email);
  try {
    await viewer.page.goto(`/en/tasks?property=${propertyId}`);

    // TK-S1-23: the task and its conversation, and nothing that changes either.
    await expect(
      viewer.page.getByText("You can read tasks here."),
    ).toBeVisible();
    await expect(
      viewer.page.getByRole("button", { name: "New task" }),
    ).toHaveCount(0);
    const row = viewer.page.getByRole("listitem").filter({ hasText: title });
    await expect(row).toBeVisible();
    for (const action of ["Start", "Complete", "Block", "Cancel", "Reopen"]) {
      await expect(row.getByRole("button", { name: action })).toHaveCount(0);
    }
    await openTask(viewer.page, title).click();
    const sheet = viewer.page.getByRole("dialog");
    await expect(
      sheet.getByText("You can read this task and its conversation."),
    ).toBeVisible();
    await expect(
      sheet.getByRole("textbox", { name: "Add to the conversation" }),
    ).toHaveCount(0);
    await expect(sheet.getByRole("button", { name: "Complete" })).toHaveCount(
      0,
    );

    // TK-S1-34: the notes are readable and none can be written.
    await viewer.page.keyboard.press("Escape");
    await viewer.page.goto(`/en/tasks?property=${propertyId}&tab=handover`);
    await expect(
      viewer.page.getByText("You can read handovers."),
    ).toBeVisible();
    await expect(
      viewer.page.getByRole("button", { name: "Hand over" }),
    ).toHaveCount(0);
  } finally {
    await viewer.close();
  }
});

test("an empty Property says what a task is for, and one task reads in the singular", async ({
  page,
}) => {
  const { propertyId, name } = aFreshProperty("tasks", {
    capabilities: ["today"],
  });
  psql(
    `insert into public.property_assignments (property_id, organization_id, user_id)
     select '${propertyId}', property.organization_id, member.id
       from public.properties as property, public.users as member
      where property.id = '${propertyId}'
        and lower(member.email) = lower('deniz@example.test')`,
  );
  const title = `The only task ${randomUUID().slice(0, 8)}`;

  await signIn(page);
  await page.goto(`/en/tasks?property=${propertyId}`);

  // TK-S1-19: nothing yet, so the page says what to do and offers the way.
  await expect(page.getByText(`No tasks at ${name}`)).toBeVisible();
  await expect(page.getByRole("button", { name: "New task" })).toHaveCount(1);
  await raise(page, title, { department: "General" });
  await expect(page.getByText("1 task", { exact: true })).toBeVisible();
});

test("Tasks reads in Turkish, English and Arabic, and the Arabic page runs right to left", async ({
  page,
}) => {
  const propertyId = testProperty();
  await signIn(page);

  // TK-S1-38 and TK-S1-39.
  const expected = [
    {
      locale: "en",
      dir: "ltr",
      tasks: "Tasks",
      handover: "Shift handover",
      back: "Back",
    },
    {
      locale: "tr",
      dir: "ltr",
      tasks: "Görevler",
      handover: "Vardiya devri",
      back: null,
    },
    {
      locale: "ar",
      dir: "rtl",
      tasks: "المهام",
      handover: "تسليم الوردية",
      back: null,
    },
  ] as const;

  for (const { locale, dir, tasks, handover, back } of expected) {
    await page.goto(`/${locale}/tasks?property=${propertyId}`);
    await expect(page.locator("html")).toHaveAttribute("dir", dir);
    await expect(page.getByRole("tab", { name: tasks })).toBeVisible();
    await expect(page.getByRole("tab", { name: handover })).toBeVisible();
    // The filter row is the language's own, not the English showing through.
    if (locale !== "en") {
      await expect(page.locator("main")).not.toContainText("Every department");
      await expect(page.locator("main")).not.toContainText("No due date");
    }
    const backLink = page.locator("header a[aria-label]").first();
    await expect(backLink).toHaveAttribute(
      "href",
      new RegExp(`^/${locale}/today(\\?property=${propertyId})?$`),
    );
    if (back) await expect(backLink).toHaveAttribute("aria-label", back);
  }
});
