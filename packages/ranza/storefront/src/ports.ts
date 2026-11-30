import type { PrismaClient } from "@ranza/db";
import type { TurnstileVerifier } from "./turnstile";

/**
 * What the host must provide (ADR 0006). Nothing here is read from the
 * environment, so this module cannot choose its own database role.
 */
export interface StorefrontDeps {
  /**
   * Client for tenant-owned tables. Must be `ranza_app`: the public reads and
   * writes are definers it is granted, and a privileged role would make the
   * policies that stop a stranger reading a Guest inert.
   */
  db: PrismaClient;
  /**
   * Checks the anti-bot token a public form carries. Absent means the host
   * configured none, and every form is then limited by the database's own
   * buckets alone.
   */
  antiBot?: TurnstileVerifier;
  /** Mixed into the hash of a caller's address, so the stored key cannot be reversed. */
  callerSalt?: string;
}
