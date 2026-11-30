import "server-only";
import { mayDo, type OperatorRole } from "@ranza/control-plane";

/**
 * What a role may do, as the screens ask it. The database enforces the same
 * matrix on every call; this decides what to OFFER, so a role is never shown a
 * button that will be refused. A control a role may not use is absent, not
 * disabled — and where the reason is worth saying it is said in words instead.
 */
export function mayDoAction(
  role: OperatorRole,
  action: Parameters<typeof mayDo>[1],
): boolean {
  return mayDo(role, action);
}
