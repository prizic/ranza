import type { PrismaClient } from "@ranza/db";

/**
 * What the host must provide (ADR 0006): the RLS-subject client and nothing
 * else. This module reads no environment and cannot choose its database role;
 * a privileged one would make the policies it relies on inert.
 */
export interface ResourcesDeps {
  readonly db: PrismaClient;
}
