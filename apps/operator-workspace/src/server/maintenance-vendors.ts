"use server";

import { revalidatePath } from "next/cache";
import type { PartUsed, VendorInput } from "@ranza/maintenance";
import { getComposition } from "./composition";
import { runDesk, UUID } from "./desk-command";
import { deskOutcomeOf, type DeskOutcome } from "./desk-outcome";
import { currentViewer } from "./viewer";

/**
 * The vendors a Property calls out, the one picked for a work order, and the
 * spare parts fitted (MT-DEF-12). Vendors are never deleted: past work orders
 * name them, so a vendor is retired and may be reinstated.
 */

function revalidateMaintenance(locale: string): void {
  revalidatePath(`/${locale}/maintenance`);
}

/** Adds a vendor, or changes one when `vendorId` is sent. */
export async function saveVendor(input: {
  locale: string;
  propertyId: string;
  vendorId: string | null;
  fields: VendorInput;
}): Promise<DeskOutcome> {
  return runDesk(
    "vendor.save",
    {
      locale: input.locale,
      ids: [input.propertyId, ...(input.vendorId ? [input.vendorId] : [])],
    },
    async (userId) => {
      const maintenance = getComposition().maintenance;
      if (input.vendorId) {
        await maintenance.changeVendor(userId, input.vendorId, input.fields);
      } else {
        await maintenance.addVendor(userId, input.propertyId, input.fields);
      }
    },
    () => revalidateMaintenance(input.locale),
  );
}

export async function setVendorRetired(input: {
  locale: string;
  vendorId: string;
  retired: boolean;
}): Promise<DeskOutcome> {
  return runDesk(
    input.retired ? "vendor.retire" : "vendor.reinstate",
    { locale: input.locale, ids: [input.vendorId] },
    async (userId) => {
      const maintenance = getComposition().maintenance;
      if (input.retired) await maintenance.retireVendor(userId, input.vendorId);
      else await maintenance.reinstateVendor(userId, input.vendorId);
    },
    () => revalidateMaintenance(input.locale),
  );
}

/** Sends a work order to a vendor from the list, or takes it back (null). */
export async function assignVendorToRequest(input: {
  locale: string;
  requestId: string;
  vendorId: string | null;
}): Promise<DeskOutcome> {
  return runDesk(
    "request.assign_vendor",
    {
      locale: input.locale,
      ids: [input.requestId, ...(input.vendorId ? [input.vendorId] : [])],
    },
    async (userId) => {
      await getComposition().maintenance.assignVendor(
        userId,
        input.requestId,
        input.vendorId,
      );
    },
    () => revalidateMaintenance(input.locale),
  );
}

/**
 * The parts fitted on one work order, read when its sheet opens and not for
 * every card on the board. Null when the read failed, so the panel says so
 * instead of showing a list that is only empty because it could not be read.
 */
export async function loadParts(requestId: string): Promise<PartUsed[] | null> {
  const viewer = await currentViewer();
  if (!viewer || !UUID.test(requestId)) return null;
  try {
    return await getComposition().maintenance.listParts(
      viewer.userId,
      requestId,
    );
  } catch (error: unknown) {
    deskOutcomeOf(error, "parts.load");
    return null;
  }
}

/** Records a part fitted. Append-only: a wrong line is answered by another. */
export async function addPart(input: {
  locale: string;
  requestId: string;
  name: string;
  quantity: string;
  note: string;
}): Promise<DeskOutcome> {
  const quantity = /^\d{1,5}$/.test(input.quantity.trim())
    ? Number(input.quantity.trim())
    : null;
  if (quantity === null) return { status: "invalid", field: "quantity" };
  return runDesk(
    "part.record",
    { locale: input.locale, ids: [input.requestId] },
    async (userId) => {
      await getComposition().maintenance.recordPart(userId, input.requestId, {
        name: input.name,
        quantity,
        note: input.note.trim() === "" ? null : input.note,
      });
    },
    () => revalidateMaintenance(input.locale),
  );
}
