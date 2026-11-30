import type { PrismaClient } from "@ranza/db";

/**
 * What the host must provide (ADR 0006).
 *
 * Nothing here is read from the environment, so this module cannot open its own
 * connection and cannot choose its own database role.
 */
export interface GuestsDeps {
  /**
   * Client for tenant-owned tables. Must be `ranza_app`: not an owner, no
   * BYPASSRLS. The policies and the commands' own gate checks are the whole of
   * what bounds a read or a write, and a privileged role is not subject to the
   * policies.
   */
  db: PrismaClient;
}
