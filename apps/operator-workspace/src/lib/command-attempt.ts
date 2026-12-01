import type { CommandOutcome } from "../server/feature-command";

/**
 * Runs a server action and turns a call that never arrived into the outcome
 * a person is told about, after logging what happened. A server action throws
 * only when the request itself failed (network, a deploy under it), and that
 * must end in a visible message rather than a silent button.
 */
export async function attempt<T extends { status: string }>(
  command: () => Promise<T>,
  event: string,
): Promise<T | CommandOutcome> {
  try {
    return await command();
  } catch (error: unknown) {
    console.error(event, error);
    return { status: "error" };
  }
}
