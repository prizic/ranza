"use server";

import { revalidatePath } from "next/cache";
import { getComposition } from "./composition";
import { runDesk } from "./desk-command";
import type { DeskOutcome } from "./desk-outcome";

/**
 * A Resident's request for nights away, answered. Approving writes the leave in
 * the same transaction (RANZ-97), so the roll call changes with it; the
 * reason the Resident gave and the note written back are never logged.
 */
export async function decideLeaveRequest(input: {
  locale: string;
  requestId: string;
  decision: "approved" | "declined";
  note: string;
}): Promise<DeskOutcome> {
  if (input.decision !== "approved" && input.decision !== "declined") {
    return { status: "invalid" };
  }
  const { decision } = input;
  return runDesk(
    "leave_request.decide",
    { locale: input.locale, ids: [input.requestId] },
    async (userId) => {
      await getComposition().attendance.decideLeaveRequest(
        userId,
        input.requestId,
        decision,
        input.note.trim() === "" ? null : input.note,
      );
    },
    () => revalidatePath(`/${input.locale}/roll-call`),
  );
}
