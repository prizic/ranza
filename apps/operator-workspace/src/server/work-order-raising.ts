"use server";

import { revalidatePath } from "next/cache";
import type { Priority } from "@ranza/maintenance";
import { getComposition } from "./composition";
import { runDesk } from "./desk-command";
import type { DeskOutcome } from "./desk-outcome";

/**
 * Raising a work order from a guest's service request. The database allows it,
 * under the gates of both screens (MT-DEF-12, ADR 0073); nothing here checks a
 * permission.
 */

const PRIORITIES: readonly Priority[] = ["urgent", "this_week", "can_wait"];

function isPriority(value: string): value is Priority {
  return (PRIORITIES as readonly string[]).includes(value);
}

/**
 * Raises a service request to a work order, once. `unitId` is sent only when
 * the request has no room of its own: the module refuses `needsRoom` without
 * one.
 */
export async function escalateServiceRequest(input: {
  locale: string;
  serviceRequestId: string;
  priority: string;
  unitId: string | null;
}): Promise<DeskOutcome> {
  if (!isPriority(input.priority)) return { status: "invalid" };
  const priority = input.priority;
  return runDesk(
    "service_request.escalate",
    {
      locale: input.locale,
      ids: [input.serviceRequestId, ...(input.unitId ? [input.unitId] : [])],
    },
    async (userId) => {
      const raised = await getComposition().maintenance.escalateServiceRequest(
        userId,
        input.serviceRequestId,
        { priority, unitId: input.unitId },
      );
      return { number: raised.number };
    },
    () => {
      revalidatePath(`/${input.locale}/guest-experience`);
      revalidatePath(`/${input.locale}/maintenance`);
    },
  );
}
