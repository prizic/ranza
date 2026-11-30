"use server";

import { revalidatePath } from "next/cache";
import { withOrganizationContext } from "@ranza/db";
import { isSupportedLocale } from "@ranza/i18n";
import {
  isSavedViewScreen,
  type SavedViewScreen,
} from "../lib/saved-view-screens";
import { getComposition } from "./composition";
import { currentViewer } from "./viewer";

/**
 * Saved views (blueprint 4.6): a person's named filter on a list screen, kept
 * for themselves or shared with colleagues who reach the Property.
 *
 * A view stores the QUESTION, never the rows, so a shared view shows a
 * colleague what they may read and nothing more. The policies bound who reads
 * and who changes (author only); the checks below are the same rules the table
 * holds as constraints, so a person is told what was wrong before the insert.
 */

export type SavedViewFilters = Record<string, string | number | boolean>;

export interface SavedView {
  id: string;
  name: string;
  filters: SavedViewFilters;
  shared: boolean;
  /** Whether the viewer wrote it, and so may change or archive it. */
  mine: boolean;
}

export type SavedViewOutcome =
  | { status: "idle" }
  | { status: "saved" }
  | { status: "archived" }
  | { status: "invalid" }
  | { status: "duplicate" }
  | { status: "refused" }
  | { status: "signedOut" }
  | { status: "error" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UNIQUE_VIOLATION = "23505";
const NAME_MAX = 60;
const FILTER_KEY = /^[a-zA-Z][a-zA-Z0-9_]{0,39}$/;

function raised(error: unknown, code: string): boolean {
  if (typeof error !== "object" || error === null) return false;
  const { meta, message } = error as {
    meta?: { driverAdapterError?: { cause?: { code?: unknown } } };
    message?: unknown;
  };
  return (
    meta?.driverAdapterError?.cause?.code === code ||
    (typeof message === "string" && message.includes(code))
  );
}

/** Flat, short and plain, as the table requires; anything else is not saved. */
function cleanFilters(raw: unknown): SavedViewFilters | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return null;
  }
  const entries = Object.entries(raw);
  if (entries.length > 20) return null;
  const out: SavedViewFilters = {};
  for (const [key, value] of entries) {
    if (!FILTER_KEY.test(key)) return null;
    if (typeof value === "string") {
      if ([...value].length > 200 || /\p{Cc}/u.test(value)) return null;
    } else if (typeof value !== "number" && typeof value !== "boolean") {
      return null;
    }
    out[key] = value;
  }
  return out;
}

/** The views the viewer may apply on one screen at one Property, theirs first. */
export async function savedViews(
  propertyId: string,
  screen: SavedViewScreen,
): Promise<readonly SavedView[]> {
  const viewer = await currentViewer();
  if (!viewer || !UUID.test(propertyId)) return [];
  return withOrganizationContext(
    getComposition().db,
    { userId: viewer.userId },
    async (tx) => {
      const rows = await tx.$queryRaw<
        {
          id: string;
          name: string;
          filters: SavedViewFilters;
          shared: boolean;
          mine: boolean;
        }[]
      >`
        select view.id::text as id, view.name, view.filters_json as filters,
               view.is_shared as shared,
               view.user_id = app.current_user_id() as mine
          from public.workspace_saved_views as view
         where view.property_id = ${propertyId}::uuid
           and view.screen_segment = ${screen}
           and view.archived_at is null
         order by (view.user_id = app.current_user_id()) desc, view.name
      `;
      return rows;
    },
  );
}

export async function saveView(
  _previous: SavedViewOutcome,
  form: FormData,
): Promise<SavedViewOutcome> {
  const viewer = await currentViewer();
  if (!viewer) return { status: "signedOut" };

  const locale = String(form.get("locale") ?? "");
  const propertyId = String(form.get("propertyId") ?? "");
  const screen = String(form.get("screen") ?? "");
  const name = String(form.get("name") ?? "").trim();
  let filters: SavedViewFilters | null = null;
  try {
    filters = cleanFilters(JSON.parse(String(form.get("filters") ?? "{}")));
  } catch {
    filters = null;
  }
  if (
    !isSupportedLocale(locale) ||
    !UUID.test(propertyId) ||
    !isSavedViewScreen(screen) ||
    filters === null ||
    [...name].length < 1 ||
    [...name].length > NAME_MAX ||
    /[\p{Cc}<>]/u.test(name)
  ) {
    return { status: "invalid" };
  }
  const shared = String(form.get("shared") ?? "") === "true";

  try {
    const inserted = await withOrganizationContext(
      getComposition().db,
      { userId: viewer.userId },
      (tx) =>
        tx.$executeRaw`
          insert into public.workspace_saved_views
            (organization_id, property_id, user_id, screen_segment, name,
             filters_json, is_shared)
          select property.organization_id, property.id,
                 app.current_user_id(), ${screen}, ${name},
                 ${JSON.stringify(filters)}::jsonb, ${shared}
            from public.properties as property
           where property.id = ${propertyId}::uuid
        `,
    );
    if (inserted === 0) return { status: "refused" };
    revalidatePath(`/${locale}/${screen}`);
    return { status: "saved" };
  } catch (error: unknown) {
    if (raised(error, UNIQUE_VIOLATION)) return { status: "duplicate" };
    if (raised(error, "42501")) return { status: "refused" };
    console.error("saved_view.save_failed", { propertyId, screen }, error);
    return { status: "error" };
  }
}

/** Nothing is deleted: archiving takes the view out of every list. */
export async function archiveView(
  _previous: SavedViewOutcome,
  form: FormData,
): Promise<SavedViewOutcome> {
  const viewer = await currentViewer();
  if (!viewer) return { status: "signedOut" };
  const locale = String(form.get("locale") ?? "");
  const viewId = String(form.get("viewId") ?? "");
  const screen = String(form.get("screen") ?? "");
  if (
    !isSupportedLocale(locale) ||
    !UUID.test(viewId) ||
    !isSavedViewScreen(screen)
  ) {
    return { status: "invalid" };
  }
  try {
    const changed = await withOrganizationContext(
      getComposition().db,
      { userId: viewer.userId },
      (tx) =>
        tx.$executeRaw`
          update public.workspace_saved_views
             set archived_at = now(), updated_at = now()
           where id = ${viewId}::uuid and archived_at is null
        `,
    );
    // The policy lets only the author update, so a colleague's shared view
    // matches no row: the same answer as a view that is already gone.
    if (changed === 0) return { status: "refused" };
    revalidatePath(`/${locale}/${screen}`);
    return { status: "archived" };
  } catch (error: unknown) {
    console.error("saved_view.archive_failed", { viewId, screen }, error);
    return { status: "error" };
  }
}
