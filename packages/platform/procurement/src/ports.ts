import type { PrismaClient, TenantClient } from "@ranza/db";

/**
 * What the host must provide (ADR 0006).
 *
 * `db` must be the RLS-subject runtime role. The module has no privileged
 * path: every command is a database function that asks the caller's gates, and
 * every read is bounded by a policy, so a client connected as an owner would
 * bypass both and the module could not tell.
 */
export interface ProcurementDeps {
  db: PrismaClient;
}

/** A transaction with the acting user published to it, for a caller that owns one. */
export interface ProcurementClient extends TenantClient {
  $queryRawUnsafe<T>(query: string, ...values: unknown[]): Promise<T>;
}
