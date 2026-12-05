import type { MessageSummary } from "@ranza/platform-notifications";
import { getComposition } from "./composition";
import { currentViewer } from "./viewer";

/**
 * The messages the mail queue gave up on, for the Integrations screen
 * (NT-DEF-06). Read as the viewer: the queue's policy lets through only the
 * Organizations where they hold `integrations.view`, so a viewer without it sees
 * an empty list and not an error. No body is read; no grant names that column.
 */
export type { MessageSummary };

export async function undeliveredMessages(
  organizationId: string,
): Promise<MessageSummary[]> {
  const viewer = await currentViewer();
  return viewer
    ? getComposition().notificationQueue.deadLetters(
        viewer.userId,
        organizationId,
      )
    : [];
}
