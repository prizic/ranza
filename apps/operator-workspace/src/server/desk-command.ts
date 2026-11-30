import "server-only";
import { isSupportedLocale } from "@ranza/i18n";
import { deskOutcomeOf, type DeskOutcome } from "./desk-outcome";
import { currentViewer } from "./viewer";

/** The work order a command raised, when it says so. */
function numberOf(result: unknown): { number?: number } {
  return typeof result === "object" &&
    result !== null &&
    "number" in result &&
    typeof result.number === "number"
    ? { number: result.number }
    : {};
}

export const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Runs one command as the signed-in viewer, once the locale and the ids it
 * carries have been checked: a malformed form is `invalid`, never a cast error
 * surfacing as a crash, and no viewer is `refused`, the answer a viewer with no
 * reach gets anyway.
 *
 * What a command returns is read for the number of the work order it raised and
 * nothing else. A failure goes through `deskOutcomeOf`, which words the
 * refusals a module raises on purpose and records everything else.
 */
export async function runDesk(
  operation: string,
  input: { locale: string; ids: readonly string[] },
  command: (userId: string) => Promise<unknown>,
  revalidate: () => void,
): Promise<DeskOutcome> {
  if (!isSupportedLocale(input.locale)) return { status: "invalid" };
  if (!input.ids.every((id) => UUID.test(id))) return { status: "invalid" };
  const viewer = await currentViewer();
  if (!viewer) return { status: "refused" };
  try {
    const result = await command(viewer.userId);
    revalidate();
    return { status: "done", ...numberOf(result) };
  } catch (error: unknown) {
    // A refusal usually means the page is older than the truth, so the next
    // read must show what is true now.
    revalidate();
    return deskOutcomeOf(error, operation);
  }
}
