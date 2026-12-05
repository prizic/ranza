"use server";

import { revalidatePath } from "next/cache";
import {
  REFUSED,
  commandActor,
  isUuid,
  outcomeOf,
  type CommandOutcome,
} from "./feature-command";
import { getComposition } from "./composition";

/**
 * Putting an undelivered message back in the queue (NT-DEF-06, ADR 0087).
 *
 * Whether the viewer may, and whether the message can be sent at all any more,
 * is the database's answer (`notifications.retry_dead_letter()`), which says one
 * word and never a body. Anything but `requeued` is a refusal the screen words.
 * The retry is recorded in the audit trail under the person who pressed it.
 */
export async function retryNotificationAction(
  locale: string,
  propertyId: string,
  messageId: string,
): Promise<CommandOutcome> {
  const actor = await commandActor(
    locale,
    "integrations.manage",
    propertyId,
    messageId,
  );
  if (!actor || !isUuid(messageId)) return REFUSED;
  try {
    const outcome = await getComposition().notificationQueue.retry(
      actor.userId,
      actor.organizationId,
      messageId,
    );
    revalidatePath(`/${locale}/integrations`);
    return outcome === "requeued"
      ? { status: "done" }
      : { status: "refused", reason: outcome };
  } catch (error) {
    return outcomeOf("notifications.retry", { propertyId }, error);
  }
}
